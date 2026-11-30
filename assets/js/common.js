// 공통: 설정 적용, 낮/밤 모드, posts.json 불러오기, HTML 이스케이프, 브라우저 저장소.
import { CONFIG } from './config.js';

const THEME_KEY = 'trpglog.theme';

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
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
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
  applyTheme(saved || (prefersDark ? 'dark' : 'light'));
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
  initTheme();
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
