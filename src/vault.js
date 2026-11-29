// Holds access tokens and the list of online connections.
// Without a PIN they are stored as-is; with a PIN they are sealed with a key derived from it
// and only exist in memory while the album is unlocked.
import * as pin from './pin.js';
import { metaGet, metaPut, metaDel } from './library.js';

let rec = null, key = null, data = {}, open = false;

export async function init() {
  rec = (await metaGet('pin')) || null;
  if (!rec) { data = (await metaGet('secrets'))?.plain || {}; open = true; }
  return { hasPin: !!rec };
}
export const hasPin = () => !!rec;
export const isOpen = () => open;

const FAILS = 'imagel.pinFails', UNTIL = 'imagel.pinUntil';
const ls = { get: (k) => { try { return +localStorage.getItem(k) || 0; } catch { return 0; } }, set: (k, v) => { try { localStorage.setItem(k, String(v)); } catch {} } };
export const lockedUntil = () => ls.get(UNTIL);

export async function unlock(p) {
  if (Date.now() < ls.get(UNTIL)) return { ok: false, wait: ls.get(UNTIL) - Date.now() };
  if (!(await pin.verifyPin(p, rec))) {
    const f = ls.get(FAILS) + 1; ls.set(FAILS, f);
    const ms = pin.lockoutMs(f); if (ms) ls.set(UNTIL, Date.now() + ms);
    return { ok: false, wait: ms, failures: f };
  }
  ls.set(FAILS, 0); ls.set(UNTIL, 0);
  key = await pin.pinKey(p, rec);
  const s = await metaGet('secrets');
  data = s?.sealed ? await pin.unseal(key, s.sealed) : s?.plain || {};
  open = true;
  await persist();
  return { ok: true };
}

export function lock() { if (rec) { key = null; data = {}; open = false; } }

export async function setPin(newPin, oldPin) {
  if (rec && !(await pin.verifyPin(oldPin, rec))) throw new Error('PIN hiện tại không đúng');
  rec = await pin.makePinRecord(newPin);
  key = await pin.pinKey(newPin, rec);
  await metaPut('pin', rec);
  await persist();
}
export async function removePin(oldPin) {
  if (!rec) return;
  if (!(await pin.verifyPin(oldPin, rec))) throw new Error('PIN không đúng');
  rec = null; key = null;
  await metaDel('pin');
  await persist();
}

export const get = (k) => data[k];
export async function set(k, v) { if (v == null) delete data[k]; else data[k] = v; await persist(); }
async function persist() {
  if (!open) return;
  await metaPut('secrets', key ? { sealed: await pin.seal(key, data) } : { plain: data });
}
