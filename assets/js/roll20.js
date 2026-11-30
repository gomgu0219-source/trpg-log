// 롤20 채팅 HTML 처리: 아바타 이미지 내장, 표시용 문서 생성.
const IMG_SRC = /(<img\b[^>]*?\bsrc=")(https?:\/\/[^"]+)(")/gi;

export function extractImageUrls(html) {
  const seen = new Set();
  for (const m of html.matchAll(IMG_SRC)) seen.add(m[2]);
  return [...seen];
}

const decodeAttr = (s) => s.replace(/&amp;/g, '&');

// fetchDataUri(url) 는 data URI 문자열을 돌려줘야 함. 실패한 URL 은 원래 링크 유지.
export async function embedImages(html, fetchDataUri) {
  const map = new Map();
  const failed = [];
  for (const url of extractImageUrls(html)) {
    try {
      map.set(url, await fetchDataUri(decodeAttr(url)));
    } catch {
      failed.push(url);
    }
  }
  const out = html.replace(IMG_SRC, (all, pre, url, post) =>
    map.has(url) ? pre + map.get(url) + post : all);
  return { html: out, failed };
}

export async function fetchAsDataUri(url) {
  const res = await fetch(url, { mode: 'cors' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

// 주사위 툴팁(title)에 들어 있는 HTML 태그를 글자만 남기고 지움. 표시할 때만 적용.
function cleanTitles(html) {
  return html.replace(/title="([^"]*&lt;[^"]*)"/g, (all, t) => {
    const text = t
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
      .replace(/<[^>]*>/g, '')
      .replace(/&amp;/g, '&');
    const safe = text.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
      .replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return `title="${safe}"`;
  });
}

// sheetCss: 캐릭터 시트 CSS(굴림 템플릿 모양). 기본 CSS 뒤에 붙여서 시트 쪽이 우선.
export function buildRoll20Document(fragment, cssText, { dark = false, sheetCss = '' } = {}) {
  const css = `${cssText}\n${sheetCss || ''}`.replace(/<\/style/gi, '<\\/style');
  return '<!DOCTYPE html>\n<html lang="ko"><head><meta charset="UTF-8">'
    + '<meta name="viewport" content="width=device-width, initial-scale=1.0">'
    + `<style>\n${css}\n</style></head><body${dark ? ' class="dark"' : ''}>\n${cleanTitles(fragment)}\n</body></html>`;
}
