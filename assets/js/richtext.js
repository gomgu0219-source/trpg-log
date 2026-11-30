// 본문 서식(굵게·기울임·밑줄·글꼴·크기·색·정렬)용 HTML 정리.
// 허용한 태그와 스타일만 남기고 나머지는 지운다. 브라우저(DOMParser) 전용.
const KEEP = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'SPAN', 'DIV', 'P', 'BR', 'FONT']);
const DROP = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'LINK', 'META', 'TEMPLATE', 'SVG', 'MATH', 'NOSCRIPT']);
const STYLES = ['color', 'font-family', 'font-size', 'text-align', 'font-weight', 'font-style', 'text-decoration', 'text-decoration-line'];
const SAFE_VALUE = /^[#\w\s,.'"%()-]+$/;

// 글씨 크기 이름은 보는 사람 글씨 크기 설정을 따라가도록 em 으로 바꿈
const SIZE_WORDS = { 'xx-small': '0.6em', 'x-small': '0.75em', small: '0.875em', medium: '1em', large: '1.2em', 'x-large': '1.5em', 'xx-large': '2em', 'xxx-large': '3em' };

function cleanStyle(el) {
  const out = [];
  for (const prop of STYLES) {
    let v = el.style.getPropertyValue(prop);
    if (prop === 'font-size' && SIZE_WORDS[v]) v = SIZE_WORDS[v];
    if (v && SAFE_VALUE.test(v) && !/url\s*\(|expression/i.test(v)) out.push(`${prop}: ${v}`);
  }
  return out.join('; ');
}

function cleanNode(node, doc) {
  for (const child of [...node.childNodes]) {
    if (child.nodeType === 3) continue; // 글자
    if (child.nodeType !== 1 || DROP.has(child.tagName)) {
      child.remove();
      continue;
    }
    cleanNode(child, doc);
    if (!KEEP.has(child.tagName)) {
      child.replaceWith(...child.childNodes); // 모르는 태그는 글자만 남김
      continue;
    }
    const style = cleanStyle(child);
    const face = child.getAttribute('face');
    const size = child.getAttribute('size');
    const color = child.getAttribute('color');
    const align = child.getAttribute('align');
    for (const a of [...child.attributes]) child.removeAttribute(a.name);
    if (style) child.setAttribute('style', style);
    if (child.tagName === 'FONT') {
      if (face && SAFE_VALUE.test(face)) child.setAttribute('face', face);
      if (size && /^[1-7]$/.test(size)) child.setAttribute('size', size);
      if (color && /^#?[\w]+$/.test(color)) child.setAttribute('color', color);
    }
    if (align && /^(left|center|right|justify)$/.test(align)) child.setAttribute('align', align);
  }
}

export function sanitizeRich(html) {
  const doc = new DOMParser().parseFromString(`<body>${html || ''}</body>`, 'text/html');
  cleanNode(doc.body, doc);
  return doc.body.innerHTML;
}

// 예전 글(서식 없는 글자)을 편집기에 넣을 HTML로
export function textToHtml(text) {
  const d = document.createElement('div');
  d.textContent = text || '';
  return d.innerHTML.replace(/\n/g, '<br>');
}
