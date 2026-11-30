// 코코포리아 출력 HTML 의 <title> 에서 탭 이름 추출. 예: "방이름 [메인]" → "메인"
export function ccfoliaTabName(html, fallback) {
  const t = /<title>([\s\S]*?)<\/title>/i.exec(html);
  if (!t) return fallback;
  const all = [...t[1].matchAll(/\[([^\]]+)\]/g)];
  return all.length ? all[all.length - 1][1].trim() : fallback;
}
