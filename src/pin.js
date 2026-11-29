// Local PIN lock. The PIN is never stored: only a salted PBKDF2 hash.
// When a PIN is set, a second PBKDF2 derivation gives an AES-GCM key that seals
// the stored access tokens, so they are unreadable without the PIN.
const te = new TextEncoder(), td = new TextDecoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const subtle = () => globalThis.crypto.subtle;

export const validPin = (pin) => /^\d{4,8}$/.test(String(pin));

async function baseKey(pin) { return subtle().importKey('raw', te.encode(String(pin)), 'PBKDF2', false, ['deriveBits', 'deriveKey']); }

export async function makePinRecord(pin, iterations = 210000) {
  if (!validPin(pin)) throw new Error('PIN phải gồm 4 đến 8 chữ số');
  const salt = crypto.getRandomValues(new Uint8Array(16)), keySalt = crypto.getRandomValues(new Uint8Array(16));
  const bits = await subtle().deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, await baseKey(pin), 256);
  return { v: 1, iterations, salt: b64(salt), keySalt: b64(keySalt), hash: b64(bits) };
}

export async function verifyPin(pin, rec) {
  if (!rec || !validPin(pin)) return false;
  const bits = new Uint8Array(await subtle().deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(rec.salt), iterations: rec.iterations }, await baseKey(pin), 256));
  const want = unb64(rec.hash);
  let diff = bits.length ^ want.length;
  for (let i = 0; i < want.length; i++) diff |= bits[i] ^ want[i];
  return diff === 0;
}

export async function pinKey(pin, rec) {
  return subtle().deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(rec.keySalt), iterations: rec.iterations }, await baseKey(pin), { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function seal(key, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await subtle().encrypt({ name: 'AES-GCM', iv }, key, te.encode(JSON.stringify(obj)));
  return { iv: b64(iv), data: b64(data) };
}
export async function unseal(key, sealed) {
  const plain = await subtle().decrypt({ name: 'AES-GCM', iv: unb64(sealed.iv) }, key, unb64(sealed.data));
  return JSON.parse(td.decode(plain));
}

// Slow down guessing: after 5 misses, wait 30 s, doubling each further miss (max 15 min).
export function lockoutMs(failures) { return failures < 5 ? 0 : Math.min(15 * 60e3, 30e3 * 2 ** (failures - 5)); }
