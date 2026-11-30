// 글 하나의 파일 묶음(로그들 + 본문/핸드아웃)을 만들고 읽는다.
// contentKey 가 있으면 모든 파일을 그 키로 암호화(.enc), 없으면 그대로(.html / extra.json).
import { encryptWithKey, decryptWithKey } from './crypto.js';
import { logPath } from './posts.js';

const EMPTY_EXTRA = { text: '', images: [] };

export function extraPath(id, locked) {
  return `data/logs/${id}/extra.${locked ? 'enc' : 'json'}`;
}

function hasExtra(extra) {
  return Boolean(extra && ((extra.text || '').trim() || (extra.images || []).length || extra.bgm || extra.sheetCss));
}

export async function buildPostFiles({ id, logs, extra, contentKey }) {
  const locked = Boolean(contentKey);
  const seal = (text) => (locked ? encryptWithKey(text, contentKey) : text);
  const files = [];
  const metaLogs = [];
  for (let i = 0; i < logs.length; i++) {
    const path = logPath(id, i, locked);
    files.push({ path, text: await seal(logs[i].html) });
    metaLogs.push({ name: logs[i].name, file: path });
  }
  let extraFile = null;
  if (hasExtra(extra)) {
    extraFile = extraPath(id, locked);
    const body = { text: extra.text || '', images: extra.images || [] };
    if (extra.bgm) body.bgm = extra.bgm;
    if (extra.html) body.html = extra.html;
    if (extra.sheetCss) body.sheetCss = extra.sheetCss;
    files.push({ path: extraFile, text: await seal(JSON.stringify(body)) });
  }
  return { files, meta: { logs: metaLogs, extra: extraFile } };
}

export async function readPostContent({ post, getText, contentKey }) {
  const open = async (path) => {
    const raw = await getText(path);
    if (raw === null) throw new Error(`파일을 찾지 못했습니다: ${path}`);
    return contentKey ? decryptWithKey(raw, contentKey) : raw;
  };
  const logs = [];
  for (const l of post.logs) logs.push({ name: l.name, html: await open(l.file) });
  const extra = post.extra ? JSON.parse(await open(post.extra)) : { ...EMPTY_EXTRA };
  return { logs, extra };
}

export function staleFiles(oldMeta, newMeta) {
  const keep = new Set([...newMeta.logs.map((l) => l.file), newMeta.extra].filter(Boolean));
  return [...oldMeta.logs.map((l) => l.file), oldMeta.extra]
    .filter((p) => p && !keep.has(p));
}
