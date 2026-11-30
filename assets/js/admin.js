import { CONFIG } from './config.js';
import { applySiteChrome, esc } from './common.js';
import { GitHubClient } from './github.js';
import { encryptText, decryptText, bytesToBase64 } from './crypto.js';
import { rekeyLogs } from './rekey.js';
import { embedImages, fetchAsDataUri } from './roll20.js';
import { ccfoliaTabName } from './ccfolia.js';
import { sortPosts, listCategories, listSystems, newPostId, logPath } from './posts.js';

applySiteChrome();

const TOKEN_KEY = 'trpglog.token';
const POSTS_PATH = 'data/posts.json';
const $ = (s) => document.getElementById(s);
let gh = null;
let posts = [];
let editing = null; // 수정 중인 글
let saveNote = ''; // 저장 완료 메시지에 덧붙일 안내

function storage(fn) {
  try { return fn(localStorage); } catch { return null; }
}

class LoginError extends Error {
  constructor(message, kind) { super(message); this.kind = kind; }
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
  storage((s) => s.setItem(TOKEN_KEY, token));
  $('login').hidden = true;
  $('manage').hidden = false;
  $('logout').hidden = false;
  await refresh();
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

function openEditor(post) {
  editing = post || null;
  $('post-form').reset();
  $('tab-names').innerHTML = '';
  $('status').textContent = '';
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
  $('editor').hidden = false;
  $('editor').scrollIntoView({ behavior: 'smooth' });
}

function status(msg) {
  $('status').textContent = msg;
}

// 비밀번호 칸 보이기: 새 글은 새 비밀번호만, 수정은 그대로/바꾸기/풀기
function syncPassword() {
  if (!editing) {
    $('pw-old-row').hidden = true;
    $('pw-new-row').hidden = false;
    $('pw-new-label').textContent = '비밀번호 (선택)';
    $('pw-hint').textContent = '입력하면 이 글은 비밀번호를 넣어야 볼 수 있습니다.';
    return;
  }
  const mode = $('f-pw-mode').value;
  const hasNewLogs = $('f-files').files.length > 0 || $('f-roll20').value.trim() !== '';
  $('pw-old-row').hidden = !editing.locked || (mode === 'keep' && !hasNewLogs);
  $('pw-new-row').hidden = mode !== 'set';
  $('pw-new-label').textContent = '새 비밀번호';
  $('pw-hint').textContent = editing.locked ? '현재 잠긴 글입니다.' : '현재 공개 글입니다.';
}

// 수정할 때 쓸 최종 비밀번호('' 이면 잠금 없음)
function targetPassword() {
  if (!editing) return $('f-password').value;
  const mode = $('f-pw-mode').value;
  if (mode === 'remove') return '';
  if (mode === 'set') {
    if (!$('f-password').value) throw new Error('새 비밀번호를 입력해 주세요.');
    return $('f-password').value;
  }
  return editing.locked ? $('f-password-old').value : '';
}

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
  saveNote = failed.length
    ? `\n아바타 ${failed.length}개는 받지 못해 원래 링크로 남겨 두었습니다.`
    : '';
  return [{ name: '메인', html }];
}

async function save(e) {
  e.preventDefault();
  $('save').disabled = true;
  saveNote = '';
  try {
    const logs = await collectLogs();
    if (!editing && !logs) throw new Error('로그 파일을 올리거나 붙여넣어 주세요.');

    const id = editing ? editing.id : newPostId();
    const files = [];
    const deletions = [];
    const post = editing ? { ...editing } : { id, logs: [], thumb: null };
    post.title = $('f-title').value.trim();
    post.category = $('f-category').value.trim();
    post.date = $('f-date').value;
    post.dateEnd = $('f-date-end').value;
    post.subtitle = $('f-subtitle').value.trim();
    post.system = $('f-system').value.trim();
    post.members = $('f-members').value.trim();

    const password = targetPassword();
    const oldPassword = $('f-password-old').value;
    const needsOld = editing && editing.locked
      && (logs || $('f-pw-mode').value !== 'keep');
    if (needsOld) {
      if (!oldPassword) throw new Error('현재 비밀번호를 입력해 주세요.');
      status('현재 비밀번호 확인 중…');
      const first = await gh.getText(editing.logs[0].file);
      if (first === null) throw new Error(`로그 파일을 찾지 못했습니다: ${editing.logs[0].file}`);
      await decryptText(first, oldPassword); // 틀리면 WrongPasswordError
    }

    if (!logs && editing && $('f-pw-mode').value !== 'keep') {
      status('비밀번호를 바꾸는 중…');
      const r = await rekeyLogs({
        id, logs: editing.logs, locked: editing.locked,
        oldPassword, newPassword: password, getText: (p) => gh.getText(p),
      });
      files.push(...r.files);
      deletions.push(...r.deletions);
      post.logs = r.logs;
      post.locked = r.locked;
    }

    if (logs) {
      post.platform = platform();
      post.locked = Boolean(password);
      post.logs = [];
      for (let i = 0; i < logs.length; i++) {
        status(`로그 ${i + 1}/${logs.length} 준비 중…`);
        const path = logPath(id, i, post.locked);
        const text = post.locked ? await encryptText(logs[i].html, password) : logs[i].html;
        files.push({ path, text });
        post.logs.push({ name: logs[i].name, file: path });
      }
      if (editing) {
        const keep = new Set(post.logs.map((l) => l.file));
        editing.logs.forEach((l) => { if (!keep.has(l.file)) deletions.push(l.file); });
      }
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
    editing = post;
    await refresh();
  } catch (err) {
    status(`저장 실패: ${err.message}`);
  } finally {
    $('save').disabled = false;
  }
}

async function remove(id) {
  const post = posts.find((p) => p.id === id);
  if (!post || !confirm(`"${post.title}" 글을 삭제할까요? 되돌릴 수 없습니다.`)) return;
  const latest = await fetchPosts();
  const deletions = post.logs.map((l) => l.file);
  if (post.thumb) deletions.push(post.thumb);
  const next = latest.filter((p) => p.id !== id);
  await gh.commit({
    files: [{ path: POSTS_PATH, text: `${JSON.stringify({ posts: sortPosts(next) }, null, 2)}\n` }],
    deletions,
    message: `삭제: ${post.title}`,
  });
  if (editing && editing.id === id) $('editor').hidden = true;
  await refresh();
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
  storage((s) => s.removeItem(TOKEN_KEY));
  location.reload();
});

$('new-post').addEventListener('click', () => openEditor(null));
$('cancel').addEventListener('click', () => { $('editor').hidden = true; });
document.querySelectorAll('input[name="platform"]').forEach((r) => r.addEventListener('change', syncPlatform));
$('f-pw-mode').addEventListener('change', syncPassword);
$('f-files').addEventListener('change', syncPassword);
$('f-roll20').addEventListener('input', syncPassword);
$('post-form').addEventListener('submit', save);
$('admin-list').addEventListener('click', (e) => {
  const ed = e.target.closest('[data-edit]');
  const del = e.target.closest('[data-del]');
  if (ed) openEditor(posts.find((p) => p.id === ed.dataset.edit));
  if (del) remove(del.dataset.del).catch((err) => alert(`삭제 실패: ${err.message}`));
});

// 저장된 로그인은 로그아웃을 누르거나 토큰이 무효가 될 때만 지움(연결 문제로는 지우지 않음)
const saved = storage((s) => s.getItem(TOKEN_KEY));
if (saved) {
  login(saved).catch((err) => {
    if (err.kind === 'denied') storage((s) => s.removeItem(TOKEN_KEY));
    $('login-error').textContent = err.message;
  });
}
