// 이미 올린 글의 비밀번호를 걸기·바꾸기·풀기. 로그를 다시 올리지 않아도 됨.
import { encryptText, decryptText } from './crypto.js';
import { logPath } from './posts.js';

export async function rekeyLogs({ id, logs, locked, oldPassword, newPassword, getText }) {
  const nextLocked = Boolean(newPassword);
  const files = [];
  const deletions = [];
  const nextLogs = [];
  for (let i = 0; i < logs.length; i++) {
    const raw = await getText(logs[i].file);
    if (raw === null) throw new Error(`로그 파일을 찾지 못했습니다: ${logs[i].file}`);
    const html = locked ? await decryptText(raw, oldPassword) : raw;
    const path = logPath(id, i, nextLocked);
    files.push({ path, text: nextLocked ? await encryptText(html, newPassword) : html });
    if (path !== logs[i].file) deletions.push(logs[i].file);
    nextLogs.push({ name: logs[i].name, file: path });
  }
  return { files, deletions, logs: nextLogs, locked: nextLocked };
}
