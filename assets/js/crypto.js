// 비밀번호 잠금용 암호화 (PBKDF2-SHA256 → AES-GCM) 와 base64 도우미.
const ITERATIONS = 250000;
const CHUNK = 8192;

export class WrongPasswordError extends Error {
  constructor() {
    super('비밀번호가 맞지 않습니다.');
    this.name = 'WrongPasswordError';
  }
}

export function bytesToBase64(u8) {
  let bin = '';
  for (let i = 0; i < u8.length; i += CHUNK) {
    bin += String.fromCharCode.apply(null, u8.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

export function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function utf8ToBase64(s) {
  return bytesToBase64(new TextEncoder().encode(s));
}

async function deriveKey(password, salt) {
  const base = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  );
}

export async function encryptText(text, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv }, key, new TextEncoder().encode(text),
  );
  return JSON.stringify({
    v: 1,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    data: bytesToBase64(new Uint8Array(data)),
  });
}

// 내용 키(무작위 32바이트, base64)로 바로 암호화. 비밀번호 유도 없이 빠름.
export async function generateKey() {
  return bytesToBase64(crypto.getRandomValues(new Uint8Array(32)));
}

async function importRawKey(keyB64) {
  return crypto.subtle.importKey('raw', base64ToBytes(keyB64), 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function encryptWithKey(text, keyB64) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv }, await importRawKey(keyB64), new TextEncoder().encode(text),
  );
  return JSON.stringify({ v: 2, iv: bytesToBase64(iv), data: bytesToBase64(new Uint8Array(data)) });
}

export async function decryptWithKey(payload, keyB64) {
  const p = JSON.parse(payload);
  let plain;
  try {
    plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: base64ToBytes(p.iv) }, await importRawKey(keyB64), base64ToBytes(p.data),
    );
  } catch {
    throw new WrongPasswordError();
  }
  return new TextDecoder().decode(plain);
}

export async function decryptText(payload, password) {
  const p = JSON.parse(payload);
  const key = await deriveKey(password, base64ToBytes(p.salt));
  let plain;
  try {
    plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: base64ToBytes(p.iv) }, key, base64ToBytes(p.data),
    );
  } catch {
    throw new WrongPasswordError();
  }
  return new TextDecoder().decode(plain);
}
