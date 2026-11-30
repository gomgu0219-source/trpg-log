import { applySiteChrome, loadPublicPosts, esc } from './common.js';
import { decryptText, WrongPasswordError } from './crypto.js';
import { buildRoll20Document } from './roll20.js';
import { mountLogFrame } from './viewer.js';
import { dateRange } from './posts.js';

applySiteChrome();

const id = new URLSearchParams(location.search).get('id');
const $ = (s) => document.getElementById(s);

async function fetchText(path) {
  const res = await fetch(`${path}?t=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error('로그 파일을 불러오지 못했습니다. 올린 직후라면 1~2분 뒤 다시 열어 주세요.');
  return res.text();
}

let roll20Css = null;
async function toDocument(post, raw) {
  if (post.platform !== 'roll20') return raw;
  if (roll20Css === null) roll20Css = await fetchText('assets/css/roll20.css');
  return buildRoll20Document(raw, roll20Css);
}

function showLogs(post, docs) {
  const tabs = $('tabs');
  const show = (i) => {
    tabs.querySelectorAll('button').forEach((b, j) => b.classList.toggle('on', i === j));
    mountLogFrame($('log'), docs[i]);
  };
  if (docs.length > 1) {
    tabs.hidden = false;
    tabs.innerHTML = post.logs.map((l, i) => `<button type="button" data-i="${i}">${esc(l.name || `로그 ${i + 1}`)}</button>`).join('');
    tabs.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b) show(Number(b.dataset.i));
    });
  }
  show(0);
}

async function loadAll(post, password) {
  const docs = [];
  for (const log of post.logs) {
    let raw = await fetchText(log.file);
    if (post.locked) raw = await decryptText(raw, password);
    docs.push(await toDocument(post, raw));
  }
  return docs;
}

async function main() {
  const posts = await loadPublicPosts();
  const post = posts.find((p) => p.id === id);
  if (!post) {
    $('title').textContent = '글을 찾을 수 없습니다.';
    return;
  }
  document.title = post.title;
  $('title').textContent = (post.locked ? '🔒 ' : '') + post.title;
  $('subtitle').textContent = post.subtitle || '';
  if (post.system) {
    $('system').hidden = false;
    $('system').textContent = post.system;
  }
  if (post.thumb) {
    $('banner').hidden = false;
    $('banner').innerHTML = `<img src="${esc(post.thumb)}" alt="">`;
  }
  $('meta').innerHTML = [
    `<span class="date">${esc(dateRange(post))}</span>`,
    post.members ? `<span>${esc(post.members)}</span>` : '',
    post.category ? `<span>${esc(post.category)}</span>` : '',
  ].join('');

  if (!post.locked) {
    showLogs(post, await loadAll(post));
    return;
  }
  $('unlock').hidden = false;
  $('unlock-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button');
    btn.disabled = true;
    $('unlock-error').textContent = '';
    try {
      const docs = await loadAll(post, e.target.pw.value);
      $('unlock').hidden = true;
      showLogs(post, docs);
    } catch (err) {
      $('unlock-error').textContent = err instanceof WrongPasswordError ? err.message : err.message;
    } finally {
      btn.disabled = false;
    }
  });
}

main().catch((e) => {
  $('title').textContent = '오류';
  $('log').innerHTML = `<p class="error">${esc(e.message)}</p>`;
});
