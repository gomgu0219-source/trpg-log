import { CONFIG } from './config.js';
import { applySiteChrome, loadPublicPosts, esc } from './common.js';
import { sortPosts, filterPosts, paginate, listCategories } from './posts.js';

applySiteChrome();

const params = new URLSearchParams(location.search);
const state = {
  q: params.get('q') || '',
  cat: params.get('cat') || '',
  page: Number(params.get('page')) || 1,
};

const link = (over) => {
  const s = { ...state, ...over };
  const p = new URLSearchParams();
  if (s.q) p.set('q', s.q);
  if (s.cat) p.set('cat', s.cat);
  if (s.page > 1) p.set('page', s.page);
  const qs = p.toString();
  return qs ? `?${qs}` : './';
};

const form = document.getElementById('search');
form.q.value = state.q;
form.addEventListener('submit', (e) => {
  e.preventDefault();
  location.href = link({ q: form.q.value.trim(), page: 1 });
});

function render(all) {
  const sorted = sortPosts(all);
  const cats = listCategories(sorted);
  document.getElementById('cats').innerHTML = [
    `<a href="${link({ cat: '', page: 1 })}" class="${state.cat ? '' : 'on'}">분류 전체보기 (${all.length})</a>`,
    ...cats.map((c) => {
      const n = all.filter((p) => p.category === c).length;
      return `<a href="${link({ cat: c, page: 1 })}" class="${state.cat === c ? 'on' : ''}">${esc(c)} (${n})</a>`;
    }),
  ].join('');

  const list = filterPosts(sorted, { query: state.q, category: state.cat });
  const { items, page, totalPages } = paginate(list, state.page, CONFIG.perPage);
  const label = state.q ? `'${state.q}' 검색 결과` : (state.cat || '전체 글');
  document.getElementById('heading').textContent = `${label} (${list.length})`;

  document.getElementById('grid').innerHTML = items.length ? items.map((p) => `
    <a class="card" href="post.html?id=${encodeURIComponent(p.id)}">
      <div class="thumb">${p.thumb
        ? `<img class="cover" src="${esc(p.thumb)}" alt="">`
        : '<img class="dice" src="assets/img/dice.svg" alt="">'}</div>
      <p class="title">${p.locked ? '<span class="lock" aria-label="잠금">🔒</span>' : ''}${esc(p.title)}</p>
      <div class="cat">${esc(p.category)}</div>
    </a>`).join('') : '<p class="empty">글이 없습니다.</p>';
  if (!items.length) document.getElementById('grid').style.display = 'block';

  const pager = document.getElementById('pager');
  if (totalPages <= 1) { pager.innerHTML = ''; return; }
  const nums = [];
  for (let i = 1; i <= totalPages; i++) {
    nums.push(`<a href="${link({ page: i })}" class="${i === page ? 'on' : ''}">${i}</a>`);
  }
  pager.innerHTML = (page > 1 ? `<a href="${link({ page: page - 1 })}" aria-label="이전">‹</a>` : '')
    + nums.join('')
    + (page < totalPages ? `<a href="${link({ page: page + 1 })}" aria-label="다음">›</a>` : '');
}

loadPublicPosts().then(render).catch((e) => {
  document.getElementById('grid').innerHTML = `<p class="empty">${esc(e.message)}</p>`;
});
