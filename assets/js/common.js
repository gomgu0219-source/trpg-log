// 공통: 설정 적용, posts.json 불러오기, HTML 이스케이프.
import { CONFIG } from './config.js';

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
