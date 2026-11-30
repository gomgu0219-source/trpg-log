// 잠긴 글의 자물쇠: 글 내용 키를 "글 비밀번호"와 "관리자 키"로 각각 잠가 둔다.
// 방문자는 비밀번호로, 관리자는 관리자 키로 같은 내용 키를 꺼낼 수 있다.
import { encryptText, decryptText } from './crypto.js';

export async function makeLock(contentKey, password, adminKey) {
  return {
    v: 2,
    pw: await encryptText(contentKey, password),
    admin: await encryptText(contentKey, adminKey),
  };
}

export function keyFromPassword(lock, password) {
  return decryptText(lock.pw, password);
}

export function keyFromAdmin(lock, adminKey) {
  return decryptText(lock.admin, adminKey);
}
