import { applyFrameFont } from './common.js';

// 로그를 sandbox iframe 에 넣고 내용 높이에 맞춰 iframe 높이를 계속 맞춘다(잘림 방지).
export function mountLogFrame(container, docHtml) {
  container.innerHTML = '';
  const frame = document.createElement('iframe');
  frame.className = 'log-frame';
  frame.setAttribute('sandbox', 'allow-same-origin allow-popups allow-popups-to-escape-sandbox'); // 스크립트 실행 안 됨, 링크는 새 탭
  frame.setAttribute('title', '세션 로그');
  frame.srcdoc = docHtml;

  const fit = () => {
    const doc = frame.contentDocument;
    if (!doc || !doc.documentElement) return;
    const h = Math.max(doc.documentElement.scrollHeight, doc.body ? doc.body.scrollHeight : 0);
    frame.style.height = `${h}px`;
  };

  frame.addEventListener('load', () => {
    const doc = frame.contentDocument;
    applyFrameFont(doc);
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
