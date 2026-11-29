// Turns a saved connection into photos, using tokens from the vault / Google session.
import { config, ONLINE_LIMIT } from '../config.js';
import * as vault from '../vault.js';
import { googleToken } from './login.js';
import { loadDrive, loadFacebook, loadInstagram, loadLinks } from './clients.js';
import { prefetch, SourceError } from './net.js';

export const connKey = (c) => `${c.type}:${c.id || c.urls?.join('|')}`;

export async function loadConnection(conn, f = fetch) {
  const opts = { limit: ONLINE_LIMIT, version: config.graphVersion, fetch: f };
  let res;
  if (conn.type === 'drive') {
    const token = googleToken();
    if (conn.auth === 'google' && !token) throw new SourceError('needs-login', 'Cần đăng nhập Google để mở lại folder riêng tư này.');
    res = await loadDrive(conn, { ...opts, token, apiKey: config.googleApiKey });
  } else if (conn.type === 'facebook') res = await loadFacebook(conn, { ...opts, token: vault.get('facebookToken') });
  else if (conn.type === 'instagram') res = await loadInstagram(conn, { ...opts, token: vault.get('instagramToken') });
  else if (conn.type === 'links') res = await loadLinks(conn, opts);
  else throw new SourceError('type', 'Nguồn không hỗ trợ');
  const { items, errors } = await prefetch(res.entries, f);
  return { label: res.label, items, errors };
}

export const connections = () => vault.get('connections') || [];
export async function saveConnection(conn) {
  const list = connections().filter((c) => connKey(c) !== connKey(conn));
  await vault.set('connections', [...list, conn]);
}
export async function dropConnection(key) { await vault.set('connections', connections().filter((c) => connKey(c) !== key)); }
