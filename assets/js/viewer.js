import { applyFrameAll } from './common.js';

// 로그를 sandbox iframe 에 넣고 내용 높이에 맞춰 iframe 높이를 계속 맞춘다(잘림 방지).
export function mountLogFrame(container, docHtml) {
  container.innerHTML = '';
  const frame = document.createElement('iframe');
  frame.className = 'log-frame';
  frame.setAttribute('sandbox', 'allow-same-origin allow-popups allow-popups-to-escape-sandbox'); // 스크립트 실행 안 됨, 링크는 새 탭
  frame.setAttribute('title', '세션 로그');
  frame.srcdoc = docHtml;

  // 내용의 실제 끝까지만 높이를 맞춤. scrollHeight 는 iframe 높이보다 작아지지 않아서
  // 한 번 커지면(글씨 크기 변경 등) 아래에 빈 공간이 남으므로 쓰지 않는다.
  const fit = () => {
    const doc = frame.contentDocument;
    const win = doc && doc.defaultView;
    if (!doc || !doc.body || !win) return;
    const px = (el, prop) => parseFloat(win.getComputedStyle(el)[prop]) || 0;
    let bottom = 0;
    for (const el of doc.body.children) {
      const r = el.getBoundingClientRect();
      if (r.height || r.width) bottom = Math.max(bottom, r.bottom + px(el, 'marginBottom'));
    }
    const h = bottom
      ? Math.ceil(bottom + px(doc.body, 'paddingBottom') + px(doc.body, 'marginBottom') + px(doc.documentElement, 'paddingBottom'))
      : doc.documentElement.scrollHeight;
    if (frame.style.height !== `${h}px`) frame.style.height = `${h}px`;
  };

  frame.addEventListener('load', () => {
    const doc = frame.contentDocument;
    applyFrameAll(doc);
    fit();
    if (!doc) return;
    // 링크는 새 탭으로
    doc.querySelectorAll('a[href]').forEach((a) => { a.target = '_blank'; a.rel = 'noopener'; });
    doc.querySelectorAll('img').forEach((img) => img.addEventListener('load', fit));
    if ('ResizeObserver' in window && doc.body) {
      new ResizeObserver(fit).observe(doc.body);
    }
  });
  window.addEventListener('resize', fit);
  container.appendChild(frame);
  return frame;
}
