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
const SIZE_MIN = 0.7;
const SIZE_MAX = 2;
const SIZE_STEP = 0.1;

export function readerSize() {
  const v = parseFloat(get(SIZE_KEY));
  return Number.isFinite(v) ? Math.min(SIZE_MAX, Math.max(SIZE_MIN, v)) : 1;
}

// 로그 안 글씨 크기: 화면을 키우지 않고 글자만 키워서 줄바꿈되게 함
function scaleFrameText(doc, scale) {
  const win = doc.defaultView;
  if (!doc.body || !win) return;
  const els = [doc.body, ...doc.body.querySelectorAll('*')];
  if (scale === 1 && !doc.body.dataset.fs0) return; // 한 번도 안 바꿨으면 원래 그대로
  for (const el of els) {
    if (el.dataset.fs0 !== undefined) continue;
    const cs = win.getComputedStyle(el);
    el.dataset.fs0 = parseFloat(cs.fontSize) || '';
    el.dataset.lh0 = cs.lineHeight.endsWith('px') ? parseFloat(cs.lineHeight) : '';
  }
  for (const el of els) {
    if (el.dataset.fs0) el.style.setProperty('font-size', `${el.dataset.fs0 * scale}px`, 'important');
    if (el.dataset.lh0) el.style.setProperty('line-height', `${el.dataset.lh0 * scale}px`, 'important');
  }
}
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

function applyFrameAll(doc) {
  applyFrameFont(doc);
  if (doc && doc.body) scaleFrameText(doc, readerSize());
}
export { applyFrameAll };

function applyReader() {
  const root = document.documentElement;
  const font = readerFont();
  if (font) root.style.setProperty('--site-font', font);
  else root.style.removeProperty('--site-font');
  root.style.setProperty('--fs', String(readerSize()));
  document.querySelectorAll('iframe.log-frame').forEach((f) => applyFrameAll(f.contentDocument));
  const panel = document.querySelector('.reader-panel');
  if (panel) {
    const out = panel.querySelector('.size-step output');
    if (out) out.textContent = `${Math.round(readerSize() * 100)}%`;
    const cur = { font, lines: get(LINE_KEY), avatar: get(AVATAR_KEY) };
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
  panel.innerHTML = row('글꼴', READER_FONTS, 'font')
    + `<div class="reader-row"><span>크기</span><div class="size-step">
        <button type="button" class="btn ghost" data-step="-1" aria-label="글씨 작게">−</button>
        <output></output>
        <button type="button" class="btn ghost" data-step="1" aria-label="글씨 크게">+</button>
      </div></div>`
    + row('가름선', READER_LINES, 'lines') + row('인장', READER_AVATARS, 'avatar');
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    panel.hidden = !panel.hidden;
  });
  panel.addEventListener('click', (e) => {
    e.stopPropagation();
    const step = e.target.closest('[data-step]');
    if (step) {
      const next = Math.round((readerSize() + Number(step.dataset.step) * SIZE_STEP) * 10) / 10;
      store((s) => s.setItem(SIZE_KEY, String(Math.min(SIZE_MAX, Math.max(SIZE_MIN, next)))));
      applyReader();
    }
    const keys = { font: FONT_KEY, lines: LINE_KEY, avatar: AVATAR_KEY };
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
  initGomgu();
  initScrollButtons();
}

// 화면 맨 위로 / 맨 아래로
function initScrollButtons() {
  const box = document.createElement('div');
  box.className = 'scroll-btns';
  box.innerHTML = '<button type="button" data-go="top" aria-label="맨 위로">▲</button>'
    + '<button type="button" data-go="bottom" aria-label="맨 아래로">▼</button>';
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-go]');
    if (!b) return;
    const top = b.dataset.go === 'top' ? 0 : document.documentElement.scrollHeight;
    window.scrollTo({ top, behavior: 'smooth' });
  });
  document.body.appendChild(box);
}

// 장식용 곰구: 누르면 소리 없이 통통 뜀
function initGomgu() {
  const g = document.createElement('button');
  g.type = 'button';
  g.className = 'gomgu';
  g.setAttribute('aria-label', '곰구');
  g.innerHTML = '<img src="assets/img/gomgu.png" alt="">';
  g.addEventListener('click', () => {
    g.classList.remove('boing');
    void g.offsetWidth; // 연타해도 처음부터 다시 뛰게
    g.classList.add('boing');
  });
  g.addEventListener('animationend', () => g.classList.remove('boing'));
  document.body.appendChild(g);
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
