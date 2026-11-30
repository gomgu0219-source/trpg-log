// 글 목록 데이터 처리.
// Post: {id, title, category, platform:'ccfolia'|'roll20', date:'YYYY-MM-DD', locked, thumb, logs:[{name, file}]}

export function sortPosts(posts) {
  return [...posts].sort((a, b) =>
    (b.date || '').localeCompare(a.date || '') || b.id.localeCompare(a.id));
}

export function filterPosts(posts, { query = '', category = '', system = '' } = {}) {
  const q = query.trim().toLowerCase();
  return posts.filter((p) => {
    if (category && p.category !== category) return false;
    if (system && p.system !== system) return false;
    if (!q) return true;
    return [p.title, p.category, p.subtitle, p.members]
      .some((v) => (v || '').toLowerCase().includes(q));
  });
}

export function dateRange(p) {
  const fmt = (d) => (d || '').replace(/-/g, '.');
  if (!p.date) return '';
  return p.dateEnd && p.dateEnd !== p.date ? `${fmt(p.date)} ~ ${fmt(p.dateEnd)}` : fmt(p.date);
}

export function groupByYear(posts) {
  const groups = [];
  for (const p of posts) {
    const year = (p.date || '').slice(0, 4);
    const last = groups[groups.length - 1];
    if (last && last.year === year) last.posts.push(p);
    else groups.push({ year, posts: [p] });
  }
  return groups;
}

export function listSystems(posts) {
  return [...new Set(posts.map((p) => p.system).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'ko'));
}

export function paginate(list, page, perPage) {
  const totalPages = Math.max(1, Math.ceil(list.length / perPage));
  const p = Math.min(Math.max(1, Number(page) || 1), totalPages);
  return { items: list.slice((p - 1) * perPage, p * perPage), page: p, totalPages };
}

export function listCategories(posts) {
  return [...new Set(posts.map((p) => p.category).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'ko'));
}

export function newPostId(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const rnd = crypto.getRandomValues(new Uint8Array(6));
  return `${ymd}-${[...rnd].map((n) => chars[n % chars.length]).join('')}`;
}

export function logPath(id, index, locked) {
  return `data/logs/${id}/${index}.${locked ? 'enc' : 'html'}`;
}
