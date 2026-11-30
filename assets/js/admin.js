import { CONFIG } from './config.js';
import { applySiteChrome, esc, store } from './common.js';
import { GitHubClient } from './github.js';
import { bytesToBase64, generateKey } from './crypto.js';
import { embedImages, fetchAsDataUri } from './roll20.js';
import { ccfoliaTabName } from './ccfolia.js';
import { sortPosts, listCategories, listSystems, newPostId } from './posts.js';
import { makeLock, keyFromAdmin } from './lock.js';
import { buildPostFiles, readPostContent, staleFiles } from './postfiles.js';
import { parseBgmLink } from './bgm.js';
import { sanitizeRich, textToHtml } from './richtext.js';

applySiteChrome();

const TOKEN_KEY = 'trpglog.token';
const ADMIN_KEY = 'trpglog.adminKey';
const POSTS_PATH = 'data/posts.json';
const $ = (s) => document.getElementById(s);
let gh = null;
let posts = [];
let editing = null; // 수정 중인 글
let editingContent = null; // 수정 중인 글의 현재 내용 {logs, extra} (못 읽으면 null)
let editingKey = null; // 수정 중인 잠긴 글의 내용 키
let images = []; // 편집 중인 핸드아웃 이미지(data URI)
let bgm = null; // 편집 중인 BGM {type:'youtube',id} | {type:'audio',src,name?}
const BGM_MAX = 25 * 1024 * 1024;
let saveNote = '';
let busy = false;

class LoginError extends Error {
  constructor(message, kind) { super(message); this.kind = kind; }
}

function adminKey() {
  return store((s) => s.getItem(ADMIN_KEY));
}

async function ensureAdminKey() {
  if (!adminKey()) {
    const k = await generateKey();
    store((s) => s.setItem(ADMIN_KEY, k));
  }
  $('admin-key').textContent = adminKey() || '(이 브라우저는 저장소를 쓸 수 없습니다)';
}

async function login(token) {
  const client = new GitHubClient({ ...CONFIG, token });
  const access = await client.checkAccess();
  if (access === 'denied') {
    throw new LoginError('토큰이 맞지 않거나 저장소 쓰기 권한이 없습니다.', 'denied');
  }
  if (access === 'offline') {
    throw new LoginError('GitHub에 연결하지 못했습니다. 잠시 뒤 새로고침해 주세요. (로그인 정보는 그대로 남아 있습니다)', 'offline');
  }
  gh = client;
  store((s) => s.setItem(TOKEN_KEY, token));
  await ensureAdminKey();
  $('login').hidden = true;
  $('manage').hidden = false;
  $('logout').hidden = false;
  await refresh();
  await handleLinkAction();
}

// 글 화면의 수정·삭제 버튼으로 들어왔을 때 바로 처리
async function handleLinkAction() {
  const params = new URLSearchParams(location.search);
  const editId = params.get('edit');
  const delId = params.get('delete');
  if (!editId && !delId) return;
  history.replaceState(null, '', location.pathname);
  if (editId) {
    const post = posts.find((p) => p.id === editId);
    if (post) await openEditor(post);
  } else {
    const btn = document.querySelector(`[data-del="${CSS.escape(delId)}"]`) || { disabled: false };
    await remove(delId, btn).catch((err) => alert(`삭제 실패: ${err.message}`));
  }
}

async function fetchPosts() {
  const text = await gh.getText(POSTS_PATH);
  return text ? (JSON.parse(text).posts || []) : [];
}

async function refresh() {
  posts = sortPosts(await fetchPosts());
  $('admin-list').innerHTML = posts.length ? posts.map((p) => `
    <li>
      <span>${p.locked ? '🔒 ' : ''}${esc(p.title)} <span class="post-meta">${esc(p.date)} · ${esc(p.category)} · ${p.platform === 'roll20' ? '롤20' : '코코포'}</span></span>
      <span class="actions">
        <a class="btn ghost" href="post.html?id=${encodeURIComponent(p.id)}" target="_blank">보기</a>
        <button class="btn ghost" data-edit="${esc(p.id)}">수정</button>
        <button class="btn danger" data-del="${esc(p.id)}">삭제</button>
      </span>
    </li>`).join('') : '<li>아직 글이 없습니다.</li>';
  $('cat-list').innerHTML = listCategories(posts).map((c) => `<option value="${esc(c)}">`).join('');
  $('sys-list').innerHTML = listSystems(posts).map((c) => `<option value="${esc(c)}">`).join('');
  renderPicks();
}

// 쓰던 룰·분류를 버튼으로 띄워서 눌러서 고르기
const PICKS = [['sys-pick', 'f-system', listSystems], ['cat-pick', 'f-category', listCategories]];

function renderPicks() {
  for (const [box, input, list] of PICKS) {
    const cur = $(input).value.trim();
    $(box).innerHTML = list(posts).map((v) =>
      `<button type="button" data-val="${esc(v)}" class="${v === cur ? 'on' : ''}">${esc(v)}</button>`).join('');
  }
}

for (const [box, input] of PICKS) {
  $(box).addEventListener('click', (e) => {
    const b = e.target.closest('[data-val]');
    if (!b) return;
    $(input).value = $(input).value.trim() === b.dataset.val ? '' : b.dataset.val;
    renderPicks();
  });
  $(input).addEventListener('input', renderPicks);
}

function bgmLinkOf(b) {
  if (!b) return '';
  if (b.type === 'youtube') return `https://youtu.be/${b.id}`;
  return b.src.startsWith('data:') ? '' : b.src;
}

function renderBgm() {
  const fromFile = bgm && bgm.type === 'audio' && bgm.src.startsWith('data:');
  $('bgm-state').textContent = fromFile ? `올린 파일: ${bgm.name || '오디오 파일'}` : '';
  $('bgm-clear').hidden = !bgm && !$('f-bgm-link').value.trim();
}

function platform() {
  return document.querySelector('input[name="platform"]:checked').value;
}

function syncPlatform() {
  const r20 = platform() === 'roll20';
  $('ccf-block').hidden = r20;
  $('r20-block').hidden = !r20;
}

function today() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function status(msg) {
  $('status').textContent = msg;
}

function renderImages() {
  $('img-list').innerHTML = images.map((src, i) => `
    <figure><img src="${esc(src)}" alt=""><button type="button" data-rm="${i}" aria-label="이미지 빼기">✕</button></figure>`).join('');
}

function syncPassword() {
  if (!editing) {
    $('pw-new-row').hidden = false;
    $('pw-new-label').textContent = '비밀번호 (선택)';
    return;
  }
  $('pw-state').textContent = editing.locked ? '지금은 잠긴 글입니다.' : '지금은 공개 글입니다.';
  $('pw-new-row').hidden = $('f-pw-mode').value !== 'set';
  $('pw-new-label').textContent = '새 비밀번호';
}

async function openEditor(post) {
  editing = post || null;
  editingContent = null;
  editingKey = null;
  images = [];
  bgm = null;
  $('post-form').reset();
  $('f-rich').innerHTML = '';
  $('f-password').type = 'password';
  document.querySelectorAll('[data-peek]').forEach((b) => { b.textContent = '보기'; });
  $('tab-names').innerHTML = '';
  status('');
  $('editor-title').textContent = post ? '글 수정' : '새 글';
  $('f-title').value = post ? post.title : '';
  $('f-category').value = post ? post.category : '';
  $('f-date').value = post ? post.date : today();
  $('f-date-end').value = post ? (post.dateEnd || '') : '';
  $('f-subtitle').value = post ? (post.subtitle || '') : '';
  $('f-system').value = post ? (post.system || '') : '';
  $('f-members').value = post ? (post.members || '') : '';
  document.querySelector(`input[name="platform"][value="${post ? post.platform : 'ccfolia'}"]`).checked = true;
  $('thumb-clear-wrap').style.display = post && post.thumb ? 'inline' : 'none';
  $('pw-mode-row').hidden = !post;
  $('f-pw-mode').value = 'keep';
  syncPassword();
  syncPlatform();
  renderImages();
  renderPicks();
  renderBgm();
  $('editor').hidden = false;
  $('editor').scrollIntoView({ behavior: 'smooth' });

  if (post) {
    status('글 내용을 불러오는 중…');
    try {
      if (post.locked) editingKey = await keyFromAdmin(post.lock, adminKey());
      editingContent = await readPostContent({
        post, getText: (p) => gh.getText(p), contentKey: editingKey,
      });
      const ex = editingContent.extra;
      $('f-rich').innerHTML = sanitizeRich(ex.html || textToHtml(ex.text));
      $('f-sheet-css').value = ex.sheetCss || '';
      images = [...(editingContent.extra.images || [])];
      bgm = editingContent.extra.bgm || null;
      $('f-bgm-link').value = bgmLinkOf(bgm);
      renderImages();
      renderBgm();
      status('');
    } catch {
      status('이 글은 다른 관리자 키로 잠겨 있어 내용을 불러오지 못했습니다. 제목 등은 바꿀 수 있고, 로그를 새로 올리면 내용을 바꿀 수 있습니다.');
    }
  }
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

$('f-images').addEventListener('change', async (e) => {
  for (const f of e.target.files) images.push(await readAsDataUrl(f));
  e.target.value = '';
  renderImages();
});

$('f-bgm-file').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  if (f.size > BGM_MAX) {
    status('오디오 파일이 너무 큽니다. 25MB 이하로 올려 주세요.');
    return;
  }
  bgm = { type: 'audio', src: await readAsDataUrl(f), name: f.name };
  $('f-bgm-link').value = '';
  status('');
  renderBgm();
});

$('f-bgm-link').addEventListener('input', renderBgm);

// 본문 서식 도구
let savedRange = null;
const rich = $('f-rich');
function keepSelection() {
  const sel = window.getSelection();
  if (sel.rangeCount && rich.contains(sel.anchorNode)) savedRange = sel.getRangeAt(0).cloneRange();
}
function format(cmd, value = null) {
  rich.focus();
  if (savedRange) {
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(savedRange);
  }
  document.execCommand('styleWithCSS', false, true);
  document.execCommand(cmd, false, value);
  keepSelection();
}
['keyup', 'mouseup', 'input', 'focus'].forEach((ev) => rich.addEventListener(ev, keepSelection));
document.addEventListener('selectionchange', keepSelection);
$('rte-bar').addEventListener('mousedown', (e) => {
  if (e.target.closest('button')) e.preventDefault(); // 본문 선택이 풀리지 않게
});
$('rte-bar').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-cmd]');
  if (b) format(b.dataset.cmd);
});
$('rte-bar').querySelectorAll('select[data-cmd]').forEach((sel) => sel.addEventListener('change', () => {
  if (sel.value) format(sel.dataset.cmd, sel.value);
  sel.value = '';
}));
$('rte-bar').querySelector('input[type="color"]').addEventListener('input', (e) => format('foreColor', e.target.value));

$('bgm-clear').addEventListener('click', () => {
  bgm = null;
  $('f-bgm-link').value = '';
  renderBgm();
});

$('img-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-rm]');
  if (!b) return;
  images.splice(Number(b.dataset.rm), 1);
  renderImages();
});

$('f-files').addEventListener('change', async (e) => {
  const files = [...e.target.files];
  const names = await Promise.all(files.map(async (f) =>
    ccfoliaTabName(await f.text(), f.name.replace(/\.html?$/i, ''))));
  $('tab-names').innerHTML = files.length > 1 ? files.map((f, i) => `
    <input type="text" data-tab="${i}" value="${esc(names[i])}" aria-label="${esc(f.name)} 탭 이름">`).join('')
    + '<div class="hint">탭 이름 (위에서부터 탭 순서)</div>' : '';
});

async function collectLogs() {
  if (platform() === 'ccfolia') {
    const files = [...$('f-files').files];
    if (!files.length) return null;
    return Promise.all(files.map(async (f, i) => {
      const input = document.querySelector(`[data-tab="${i}"]`);
      const html = await f.text();
      return { name: input ? input.value.trim() : ccfoliaTabName(html, f.name), html };
    }));
  }
  const raw = $('f-roll20').value.trim();
  if (!raw) return null;
  status('롤20 아바타 이미지를 받는 중…');
  const { html, failed } = await embedImages(raw, fetchAsDataUri);
  saveNote = failed.length ? `\n아바타 ${failed.length}개는 받지 못해 원래 링크로 남겨 두었습니다.` : '';
  return [{ name: '메인', html }];
}

async function save(e) {
  e.preventDefault();
  if (busy) return;
  busy = true;
  $('save').disabled = true;
  saveNote = '';
  try {
    const newLogs = await collectLogs();
    if (!editing && !newLogs) throw new Error('로그 파일을 올리거나 붙여넣어 주세요.');

    const id = editing ? editing.id : newPostId();
    const post = editing ? { ...editing } : { id, logs: [], extra: null, thumb: null };
    post.title = $('f-title').value.trim();
    post.category = $('f-category').value.trim();
    post.date = $('f-date').value;
    post.dateEnd = $('f-date-end').value;
    post.subtitle = $('f-subtitle').value.trim();
    post.system = $('f-system').value.trim();
    post.members = $('f-members').value.trim();
    if (newLogs) post.platform = platform();

    const link = $('f-bgm-link').value.trim();
    if (link) {
      bgm = parseBgmLink(link);
      if (!bgm) throw new Error('BGM 링크를 알아보지 못했습니다. 유튜브 링크나 mp3 같은 오디오 주소를 넣어 주세요.');
    } else if (bgm && !bgm.src?.startsWith('data:')) {
      bgm = null; // 링크 칸을 비우면 BGM 없음
    }
    const text = $('f-rich').innerText.trim() ? $('f-rich').innerText : '';
    const html = text ? sanitizeRich($('f-rich').innerHTML) : '';
    const sheetCss = (newLogs ? platform() : post.platform) === 'roll20' ? $('f-sheet-css').value.trim() : '';
    const extra = { text, html, images, bgm, sheetCss };
    const mode = editing ? $('f-pw-mode').value : ($('f-password').value ? 'set' : 'remove');
    const newPassword = $('f-password').value;
    if (mode === 'set' && !newPassword) throw new Error('새 비밀번호를 입력해 주세요.');

    const norm = (x) => JSON.stringify({ html: x.html || '', images: x.images || [], bgm: x.bgm || null, sheetCss: x.sheetCss || '' });
    if (editingContent && !editingContent.extra.html && editingContent.extra.text) {
      editingContent.extra.html = sanitizeRich(textToHtml(editingContent.extra.text)); // 예전 글: 비교용
    }
    const extraChanged = !editing || !editingContent || norm(extra) !== norm(editingContent.extra);
    const contentChanged = !editing || newLogs || extraChanged || mode !== 'keep';

    const files = [];
    const deletions = [];
    if (contentChanged) {
      const logs = newLogs || (editingContent && editingContent.logs);
      if (!logs) throw new Error('이 글은 내용을 불러오지 못해서, 비밀번호나 본문을 바꾸려면 로그를 새로 올려야 합니다.');
      const locked = mode === 'set' || (mode === 'keep' && editing && editing.locked);
      let contentKey = null;
      if (locked) {
        contentKey = editingKey || await generateKey();
        if (mode === 'set') {
          post.lock = await makeLock(contentKey, newPassword, adminKey());
        } else if (!editingKey) {
          throw new Error('이 잠긴 글은 내용을 불러오지 못해서 그대로 둘 수 없습니다. 비밀번호를 새로 걸거나 풀어 주세요.');
        }
      } else {
        delete post.lock;
      }
      status('로그 준비 중…');
      const built = await buildPostFiles({ id, logs, extra, contentKey });
      files.push(...built.files);
      deletions.push(...(editing ? staleFiles(editing, built.meta) : []));
      post.logs = built.meta.logs;
      post.extra = built.meta.extra;
      post.locked = locked;
    }

    const thumbFile = $('f-thumb').files[0];
    if (thumbFile) {
      const ext = (thumbFile.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
      const path = `data/thumbs/${id}.${ext}`;
      files.push({ path, base64: bytesToBase64(new Uint8Array(await thumbFile.arrayBuffer())) });
      if (post.thumb && post.thumb !== path) deletions.push(post.thumb);
      post.thumb = path;
    } else if (editing && $('f-thumb-clear').checked && post.thumb) {
      deletions.push(post.thumb);
      post.thumb = null;
    }

    status('GitHub에 저장하는 중…');
    const latest = await fetchPosts(); // 최신 목록에 합쳐서 덮어쓰기 사고 방지
    const next = latest.filter((p) => p.id !== id).concat(post);
    files.push({ path: POSTS_PATH, text: `${JSON.stringify({ posts: sortPosts(next) }, null, 2)}\n` });
    await gh.commit({ files, deletions, message: `${editing ? '수정' : '추가'}: ${post.title}` });
    status(`저장했습니다. 사이트에는 약 1~2분 뒤에 반영됩니다.${saveNote}`);
    await refresh();
    await openEditor(posts.find((p) => p.id === id) || post);
    status(`저장했습니다. 사이트에는 약 1~2분 뒤에 반영됩니다.${saveNote}`);
  } catch (err) {
    status(`저장 실패: ${err.message}`);
  } finally {
    busy = false;
    $('save').disabled = false;
  }
}

async function remove(id, btn) {
  if (busy) return;
  const post = posts.find((p) => p.id === id);
  if (!post || !confirm(`"${post.title}" 글을 삭제할까요? 되돌릴 수 없습니다.`)) return;
  busy = true;
  btn.disabled = true;
  try {
    const latest = await fetchPosts();
    const current = latest.find((p) => p.id === id);
    if (!current) {
      await refresh();
      return; // 이미 삭제됨
    }
    const deletions = staleFiles(current, { logs: [], extra: null });
    if (current.thumb) deletions.push(current.thumb);
    const next = latest.filter((p) => p.id !== id);
    await gh.commit({
      files: [{ path: POSTS_PATH, text: `${JSON.stringify({ posts: sortPosts(next) }, null, 2)}\n` }],
      deletions,
      message: `삭제: ${post.title}`,
    });
    if (editing && editing.id === id) $('editor').hidden = true;
    await refresh();
  } finally {
    busy = false;
    btn.disabled = false;
  }
}

$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('login-error').textContent = '';
  try {
    await login($('token').value.trim());
  } catch (err) {
    $('login-error').textContent = err.message;
  }
});

$('logout').addEventListener('click', () => {
  store((s) => s.removeItem(TOKEN_KEY));
  location.reload();
});

$('admin-key-copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(adminKey());
    $('admin-key-copy').textContent = '복사됨';
  } catch {
    $('admin-key-copy').textContent = '직접 선택해서 복사해 주세요';
  }
});

$('admin-key-set').addEventListener('click', () => {
  const k = $('admin-key-input').value.trim();
  if (!k) return;
  if (!confirm('이 기기의 관리자 키를 바꿀까요? 이 기기에서만 잠근 글이 있다면 그 글은 이전 키로만 관리할 수 있습니다.')) return;
  store((s) => s.setItem(ADMIN_KEY, k));
  $('admin-key').textContent = k;
  $('admin-key-input').value = '';
});

$('new-post').addEventListener('click', () => openEditor(null));
$('cancel').addEventListener('click', () => { $('editor').hidden = true; });
document.querySelectorAll('input[name="platform"]').forEach((r) => r.addEventListener('change', syncPlatform));
$('f-pw-mode').addEventListener('change', syncPassword);
$('post-form').addEventListener('submit', save);
$('admin-list').addEventListener('click', (e) => {
  const ed = e.target.closest('[data-edit]');
  const del = e.target.closest('[data-del]');
  if (ed) openEditor(posts.find((p) => p.id === ed.dataset.edit));
  if (del) remove(del.dataset.del, del).catch((err) => alert(`삭제 실패: ${err.message}`));
});

// 저장된 로그인은 로그아웃을 누르거나 토큰이 무효가 될 때만 지움(연결 문제로는 지우지 않음)
const saved = store((s) => s.getItem(TOKEN_KEY));
if (saved) {
  login(saved).catch((err) => {
    if (err.kind === 'denied') store((s) => s.removeItem(TOKEN_KEY));
    $('login-error').textContent = err.message;
  });
}
