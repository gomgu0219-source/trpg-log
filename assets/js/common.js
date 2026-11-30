// 공통: 설정 적용, 낮/밤 모드, posts.json 불러오기, HTML 이스케이프, 브라우저 저장소.
import { CONFIG } from './config.js';

const THEME_KEY = 'trpglog.theme';
const FONT_KEY = 'trpglog.font';
const SIZE_KEY = 'trpglog.size';
const LINE_KEY = 'trpglog.lines';
const AVATAR_KEY = 'trpglog.avatar';
const FONTS_CSS = 'https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;700&family=Nanum+Myeongjo:wght@400;700&family=Gowun+Dodum&family=Nanum+Pen+Script&display=swap';

// 보는 사람마다 고르는 글꼴·글씨 크기 (이 브라우저에 기억)
export const READER_FONTS = [
  ['', '기본'],
  ["'Noto Sans KR', sans-serif", '고딕'],
  ["'Nanum Myeongjo', serif", '명조'],
  ["'Gowun Dodum', sans-serif", '둥근'],
  ["'Nanum Pen Script', cursive", '손글씨'],
];
export const READER_SIZES = [['0.9', '작게'], ['1', '보통'], ['1.12', '크게'], ['1.25', '아주 크게']];
const READER_LINES = [['', '보이기'], ['off', '없애기']];
const READER_AVATARS = [['', '원래대로'], ['round', '원형'], ['square', '네모']];
const get = (k) => store((s) => s.getItem(k)) || '';

// 로그 안 메시지 사이 가름선 · 인장 모양
const AVATAR_CSS = {
  round: `.avatar { border-radius: 50% !important; overflow: hidden !important; background-size: cover !important; background-position: center !important; }
    .avatar img { width: 30px !important; height: 30px !important; object-fit: cover !important; border-radius: 50% !important; }`,
  square: `.avatar { border-radius: 0 !important; background-size: cover !important; background-position: center !important; }
    .avatar img { width: 30px !important; height: 30px !important; object-fit: cover !important; border-radius: 0 !important; }`,
};

export function readerFont() {
  return store((s) => s.getItem(FONT_KEY)) || '';
}

// 로그(iframe) 안에도 글꼴·가름선·인장 설정을 적용. '기본/원래대로'면 로그 원래 모습 그대로.
export function applyFrameFont(doc) {
  if (!doc || !doc.head) return;
  let el = doc.getElementById('reader-style');
  const font = readerFont();
  const css = [
    font ? `body, body * { font-family: ${font} !important; }` : '',
    get(LINE_KEY) === 'off' ? '.message { border-top: 0 !important; border-bottom: 0 !important; }' : '',
    AVATAR_CSS[get(AVATAR_KEY)] || '',
  ].join('\n').trim();
  if (!css) { if (el) el.remove(); return; }
  if (!el) {
    el = doc.createElement('style');
    el.id = 'reader-style';
    doc.head.appendChild(el);
  }
  el.textContent = css;
}

function applyReader() {
  const root = document.documentElement;
  const font = readerFont();
  if (font) root.style.setProperty('--site-font', font);
  else root.style.removeProperty('--site-font');
  root.style.setProperty('--reader-zoom', store((s) => s.getItem(SIZE_KEY)) || '1');
  document.querySelectorAll('iframe.log-frame').forEach((f) => applyFrameFont(f.contentDocument));
  const panel = document.querySelector('.reader-panel');
  if (panel) {
    const cur = { font, size: get(SIZE_KEY) || '1', lines: get(LINE_KEY), avatar: get(AVATAR_KEY) };
    for (const k of Object.keys(cur)) {
      panel.querySelectorAll(`[data-${k}]`).forEach((b) => b.classList.toggle('on', b.dataset[k] === cur[k]));
    }
  }
}

function initReader() {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'reader-toggle';
  btn.textContent = '가';
  btn.setAttribute('aria-label', '보기 설정');
  const panel = document.createElement('div');
  panel.className = 'reader-panel glass';
  panel.hidden = true;
  const row = (label, items, attr) => `<div class="reader-row"><span>${label}</span><div class="pick">${
    items.map(([v, n]) => `<button type="button" data-${attr}="${esc(v)}">${n}</button>`).join('')}</div></div>`;
  panel.innerHTML = row('글꼴', READER_FONTS, 'font') + row('크기', READER_SIZES, 'size')
    + row('가름선', READER_LINES, 'lines') + row('인장', READER_AVATARS, 'avatar');
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    panel.hidden = !panel.hidden;
  });
  panel.addEventListener('click', (e) => {
    e.stopPropagation();
    const keys = { font: FONT_KEY, size: SIZE_KEY, lines: LINE_KEY, avatar: AVATAR_KEY };
    for (const [k, storeKey] of Object.entries(keys)) {
      const b = e.target.closest(`[data-${k}]`);
      if (b) {
        store((s) => s.setItem(storeKey, b.dataset[k]));
        applyReader();
      }
    }
  });
  document.addEventListener('click', () => { panel.hidden = true; });
  document.body.append(btn, panel);
  applyReader();
}

export function store(fn) {
  try { return fn(localStorage); } catch { return null; }
}

export function isDark() {
  return document.documentElement.dataset.theme === 'dark';
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const btn = document.querySelector('.theme-toggle');
  if (btn) {
    btn.textContent = theme === 'dark' ? '☀' : '☾';
    btn.setAttribute('aria-label', theme === 'dark' ? '낮 모드로' : '밤 모드로');
  }
}

function initTheme() {
  const saved = store((s) => s.getItem(THEME_KEY));
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'theme-toggle';
  btn.addEventListener('click', () => {
    const next = isDark() ? 'light' : 'dark';
    store((s) => s.setItem(THEME_KEY, next));
    applyTheme(next);
    window.dispatchEvent(new CustomEvent('themechange'));
  });
  document.body.appendChild(btn);
  applyTheme(saved || 'light');
}

export function applySiteChrome() {
  document.querySelectorAll('[data-site-title]').forEach((el) => {
    el.textContent = CONFIG.siteTitle;
  });
  if (CONFIG.favicon) {
    const icon = document.createElement('link');
    icon.rel = 'icon';
    icon.href = CONFIG.favicon;
    document.head.appendChild(icon);
  }
  if (CONFIG.background) {
    document.body.classList.add('has-bg');
    document.body.style.setProperty('--bg-image', `url("${CONFIG.background}")`);
  }
  const fonts = document.createElement('link');
  fonts.rel = 'stylesheet';
  fonts.href = FONTS_CSS;
  document.head.appendChild(fonts);
  initTheme();
  initReader();
  initPeek();
}

// 비밀번호 칸 옆 "보기" 버튼: 누르면 입력한 글자를 보여 주고, 다시 누르면 가림
function initPeek() {
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-peek]');
    if (!btn) return;
    const input = document.getElementById(btn.dataset.peek);
    if (!input) return;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    btn.textContent = show ? '숨기기' : '보기';
  });
}

export async function loadPublicPosts() {
  const res = await fetch(`data/posts.json?t=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error('글 목록을 불러오지 못했습니다.');
  return (await res.json()).posts || [];
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}
