import { CONFIG } from './config.js';
import { applySiteChrome, loadPublicPosts, esc } from './common.js';
import { sortPosts, filterPosts, paginate, listCategories, listSystems, dateRange } from './posts.js';

applySiteChrome();

const params = new URLSearchParams(location.search);
const state = {
  q: params.get('q') || '',
  cat: params.get('cat') || '',
  sys: params.get('sys') || '',
  page: Number(params.get('page')) || 1,
};

const link = (over) => {
  const s = { ...state, ...over };
  const p = new URLSearchParams();
  if (s.q) p.set('q', s.q);
  if (s.cat) p.set('cat', s.cat);
  if (s.sys) p.set('sys', s.sys);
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

function card(p, number) {
  const visual = p.thumb
    ? `<img class="cover" src="${esc(p.thumb)}" alt="" loading="lazy">`
    : `<div class="placeholder"><span>${esc(p.title)}</span><img src="assets/img/dice.svg" alt=""></div>`;
  return `
    <a class="card" href="post.html?id=${encodeURIComponent(p.id)}">
      <div class="visual">${visual}</div>
      <div class="info">
        ${p.locked ? '<span class="lock" aria-label="비밀번호 글">🔒</span>' : ''}
        <span class="no">NO. ${String(number).padStart(3, '0')}</span>
        ${p.subtitle ? `<span class="subtitle">${esc(p.subtitle)}</span>` : ''}
        <h3>${esc(p.title)}</h3>
        ${p.system ? `<span class="pill">${esc(p.system)}</span>` : ''}
        <div class="meta">
          <span class="date">${esc(dateRange(p))}</span>
          ${p.members ? `<span>${esc(p.members)}</span>` : ''}
          ${p.category ? `<span>${esc(p.category)}</span>` : ''}
        </div>
      </div>
    </a>`;
}

function render(all) {
  const sorted = sortPosts(all);
  const numberOf = new Map(sorted.map((p, i) => [p.id, sorted.length - i]));

  const systems = listSystems(sorted);
  document.getElementById('filters').innerHTML = [
    `<a class="chip ${state.sys ? '' : 'on'}" href="${link({ sys: '', page: 1 })}">ALL</a>`,
    ...systems.map((s) => `<a class="chip ${state.sys === s ? 'on' : ''}" href="${link({ sys: s, page: 1 })}">${esc(s)}</a>`),
    '<span class="count" id="count"></span>',
  ].join('');

  const cat = document.getElementById('cat');
  const cats = listCategories(sorted);
  cat.innerHTML = `<option value="">분류 전체</option>${cats.map((c) =>
    `<option value="${esc(c)}" ${state.cat === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}`;
  cat.hidden = cats.length === 0;
  cat.addEventListener('change', () => { location.href = link({ cat: cat.value, page: 1 }); });

  const list = filterPosts(sorted, { query: state.q, category: state.cat, system: state.sys });
  const { items, page, totalPages } = paginate(list, state.page, CONFIG.perPage);
  document.getElementById('count').textContent = `${list.length} LOGS`;

  document.getElementById('list').innerHTML = items.length
    ? items.map((p) => card(p, numberOf.get(p.id))).join('')
    : `<p class="empty">${state.q ? `'${esc(state.q)}' 검색 결과가 없습니다.` : '아직 백업한 로그가 없습니다.'}</p>`;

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
  document.getElementById('list').innerHTML = `<p class="empty">${esc(e.message)}</p>`;
});
