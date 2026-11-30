import { applySiteChrome, loadPublicPosts, esc, store, isDark } from './common.js';
import { WrongPasswordError } from './crypto.js';
import { buildRoll20Document } from './roll20.js';
import { mountLogFrame } from './viewer.js';
import { dateRange } from './posts.js';
import { keyFromPassword } from './lock.js';
import { readPostContent } from './postfiles.js';
import { youtubeEmbedUrl } from './bgm.js';
import { sanitizeRich } from './richtext.js';

applySiteChrome();

const id = new URLSearchParams(location.search).get('id');
const $ = (s) => document.getElementById(s);
const KEY_PREFIX = 'trpglog.key.';

async function fetchText(path) {
  const res = await fetch(`${path}?t=${Date.now()}`, { cache: 'no-store' });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error('파일을 불러오지 못했습니다. 올린 직후라면 1~2분 뒤 다시 열어 주세요.');
  return res.text();
}

let roll20Css = null;
let current = null; // { post, content, tab }

async function toDocument(post, html) {
  if (post.platform !== 'roll20') return html;
  if (roll20Css === null) roll20Css = (await fetchText('assets/css/roll20.css')) || '';
  return buildRoll20Document(html, roll20Css, { dark: isDark(), sheetCss: current && current.content.extra.sheetCss });
}

function renderExtra(extra) {
  const box = $('extra');
  const parts = [];
  if (extra.html) parts.push(`<div class="note rich">${sanitizeRich(extra.html)}</div>`);
  else if ((extra.text || '').trim()) parts.push(`<p class="note">${esc(extra.text)}</p>`);
  if ((extra.images || []).length) {
    parts.push(`<div class="handouts">${extra.images.map((src, i) =>
      `<a href="#" data-img="${i}"><img src="${esc(src)}" alt="핸드아웃 ${i + 1}" loading="lazy"></a>`).join('')}</div>`);
  }
  box.innerHTML = parts.join('');
  box.onclick = (e) => {
    const a = e.target.closest('[data-img]');
    if (!a) return;
    e.preventDefault();
    const w = window.open('', '_blank');
    if (w) w.document.write(`<title>핸드아웃</title><body style="margin:0;background:#111"><img src="${esc(extra.images[Number(a.dataset.img)])}" style="max-width:100%;display:block;margin:auto"></body>`);
  };
}

// BGM: 브라우저가 자동 재생을 막으므로 ▶ 를 눌렀을 때 반복 재생
function renderBgm(bgm) {
  const box = $('bgm');
  const btn = $('bgm-play');
  const vol = $('bgm-vol');
  if (!bgm) { box.hidden = true; return; }
  box.hidden = false;
  let playing = false;
  let audio = null;
  let frame = null;
  const yt = (func, args = []) => frame && frame.contentWindow
    && frame.contentWindow.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
  const setVol = () => {
    if (audio) audio.volume = vol.value / 100;
    yt('setVolume', [Number(vol.value)]);
  };
  const sync = () => { btn.textContent = playing ? '❚❚ BGM' : '▶ BGM'; };
  btn.onclick = () => {
    playing = !playing;
    if (bgm.type === 'youtube') {
      if (!frame) {
        frame = document.createElement('iframe');
        frame.className = 'bgm-frame';
        frame.allow = 'autoplay';
        frame.title = 'BGM';
        frame.src = youtubeEmbedUrl(bgm.id);
        frame.onload = () => setTimeout(setVol, 800);
        box.appendChild(frame);
      } else {
        yt(playing ? 'playVideo' : 'pauseVideo');
      }
    } else {
      if (!audio) {
        audio = new Audio(bgm.src);
        audio.loop = true;
        setVol();
      }
      if (playing) audio.play().catch(() => { playing = false; sync(); });
      else audio.pause();
    }
    sync();
  };
  vol.oninput = setVol;
  sync();
}

async function showTab(i) {
  current.tab = i;
  $('tabs').querySelectorAll('button').forEach((b, j) => b.classList.toggle('on', i === j));
  mountLogFrame($('log'), await toDocument(current.post, current.content.logs[i].html));
}

async function show(post, content) {
  current = { post, content, tab: 0 };
  renderExtra(content.extra);
  renderBgm(content.extra.bgm);
  const tabs = $('tabs');
  if (content.logs.length > 1) {
    tabs.hidden = false;
    tabs.innerHTML = content.logs.map((l, i) =>
      `<button type="button" data-i="${i}">${esc(l.name || `로그 ${i + 1}`)}</button>`).join('');
    tabs.onclick = (e) => {
      const b = e.target.closest('button');
      if (b) showTab(Number(b.dataset.i));
    };
  }
  await showTab(0);
}

window.addEventListener('themechange', () => {
  if (current && current.post.platform === 'roll20') showTab(current.tab);
});

async function openLocked(post, contentKey) {
  const content = await readPostContent({ post, getText: fetchText, contentKey });
  $('unlock').hidden = true;
  await show(post, content);
}

async function main() {
  const posts = await loadPublicPosts();
  const post = posts.find((p) => p.id === id);
  if (!post) {
    $('title').textContent = '글을 찾을 수 없습니다.';
    return;
  }
  document.title = post.title;
  $('title').textContent = (post.locked ? '🔒 ' : '') + post.title;
  $('subtitle').textContent = post.subtitle || '';
  if (post.system) {
    $('system').hidden = false;
    $('system').textContent = post.system;
  }
  if (post.thumb) {
    $('thumb').innerHTML = `<img class="cover" src="${esc(post.thumb)}" alt="">`;
  }
  $('date').textContent = dateRange(post);
  $('info').textContent = [post.members, post.category].filter(Boolean).join(' · ');

  // 관리자로 로그인한 브라우저에서만 수정·삭제 버튼 보이기
  if (store((s) => s.getItem('trpglog.token'))) {
    $('post-actions').hidden = false;
    $('post-edit').href = `admin.html?edit=${encodeURIComponent(post.id)}`;
    $('post-delete').href = `admin.html?delete=${encodeURIComponent(post.id)}`;
  }

  if (!post.locked) {
    await show(post, await readPostContent({ post, getText: fetchText, contentKey: null }));
    return;
  }

  // 한 번 열었던 글은 이 브라우저에서 자동으로 열기
  const remembered = store((s) => s.getItem(KEY_PREFIX + post.id));
  if (remembered) {
    try {
      await openLocked(post, remembered);
      return;
    } catch {
      store((s) => s.removeItem(KEY_PREFIX + post.id));
    }
  }

  $('unlock').hidden = false;
  $('unlock-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button[type="submit"]');
    btn.disabled = true;
    $('unlock-error').textContent = '';
    try {
      const key = await keyFromPassword(post.lock, e.target.pw.value);
      await openLocked(post, key);
      store((s) => s.setItem(KEY_PREFIX + post.id, key));
    } catch (err) {
      $('unlock-error').textContent = err instanceof WrongPasswordError ? err.message : err.message;
    } finally {
      btn.disabled = false;
    }
  });
}

main().catch((e) => {
  $('title').textContent = '오류';
  $('log').innerHTML = `<p class="error">${esc(e.message)}</p>`;
});
