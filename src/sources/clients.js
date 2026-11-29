// Online sources. Each loader returns { label, entries } where entries carry a URL to fetch.
import { getJSON, SourceError } from './net.js';
import { hashId, nameFromUrl, pickImage, flattenInstagram, readManifest, parseLinks, parseDriveLink } from './parse.js';

const DRIVE = 'https://www.googleapis.com/drive/v3';
const exifDate = (s) => (s ? Date.parse(s.replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3').replace(' ', 'T')) || null : null);

// Google Drive. With a token any folder the user can see; with only an API key, folders shared "anyone with the link".
export async function loadDrive(conn, { token, apiKey, limit, fetch: f = fetch }) {
  if (!token && !apiKey) throw new SourceError('config', 'Chưa cấu hình Google API key, hãy đăng nhập Google.');
  const init = token ? { headers: { Authorization: `Bearer ${token}` } } : {};
  const k = token ? '' : `&key=${encodeURIComponent(apiKey)}`;
  const common = '&supportsAllDrives=true';
  const fields = 'id,name,mimeType,size,modifiedTime,imageMediaMetadata(time)';
  let files, label;
  try {
    const meta = await getJSON(`${DRIVE}/files/${conn.id}?fields=id,name,mimeType${common}${k}`, init, f);
    if (meta.mimeType === 'application/vnd.google-apps.folder') {
      label = meta.name;
      const q = encodeURIComponent(`'${conn.id}' in parents and mimeType contains 'image/' and trashed = false`);
      const list = await getJSON(`${DRIVE}/files?q=${q}&pageSize=${limit}&orderBy=createdTime&fields=files(${fields})&includeItemsFromAllDrives=true${common}${k}`, init, f);
      files = list.files || [];
    } else if (/^image\//.test(meta.mimeType)) {
      label = meta.name;
      files = [await getJSON(`${DRIVE}/files/${conn.id}?fields=${fields}${common}${k}`, init, f)];
    } else throw new SourceError('type', 'Link này không phải folder hay ảnh.');
  } catch (e) {
    if (!token && (e.kind === 'notfound' || e.kind === 'auth')) throw new SourceError('needs-login', 'Folder chưa chia sẻ công khai. Hãy đăng nhập Google để mở folder riêng tư.');
    if (token && e.kind === 'auth') throw new SourceError('auth', 'Phiên Google hết hạn hoặc thiếu quyền. Hãy đăng nhập lại.');
    if (e.kind === 'notfound') throw new SourceError('notfound', 'Không tìm thấy folder này trên Google Drive.');
    throw e;
  }
  return {
    label: `Google Drive · ${label}`,
    entries: files.slice(0, limit).map((x) => ({
      id: 'd-' + x.id, name: x.name, source: 'drive', origin: `Google Drive · ${label}`,
      lastModified: exifDate(x.imageMediaMetadata?.time) || Date.parse(x.modifiedTime) || Date.now(),
      url: `${DRIVE}/files/${x.id}?alt=media${k}`, init,
    })),
  };
}

const fb = (v) => `https://graph.facebook.com/${v}`;
export async function facebookMe(token, { version, fetch: f = fetch }) {
  return getJSON(`${fb(version)}/me?fields=id,name&access_token=${encodeURIComponent(token)}`, {}, f);
}
export async function facebookAlbums(token, { version, fetch: f = fetch }) {
  const r = await getJSON(`${fb(version)}/me/albums?fields=id,name,count,created_time&limit=50&access_token=${encodeURIComponent(token)}`, {}, f);
  return r.data || [];
}
export async function loadFacebook(conn, { token, version, limit, fetch: f = fetch }) {
  if (!token) throw new SourceError('needs-login', 'Cần đăng nhập Facebook.');
  const r = await getJSON(`${fb(version)}/${conn.id}/photos?fields=id,name,created_time,images&limit=${limit}&access_token=${encodeURIComponent(token)}`, {}, f);
  return {
    label: `Facebook · ${conn.name}`,
    entries: (r.data || []).slice(0, limit).map((p) => ({
      id: 'fb-' + p.id, name: (p.name || '').split('\n')[0].slice(0, 80) || `Facebook ${p.id}`, caption: p.name || '',
      source: 'facebook', origin: `Facebook · ${conn.name}`, lastModified: Date.parse(p.created_time) || Date.now(), url: pickImage(p.images),
    })).filter((e) => e.url),
  };
}

const ig = (v) => `https://graph.instagram.com/${v}`;
export async function instagramMe(token, { version, fetch: f = fetch }) {
  return getJSON(`${ig(version)}/me?fields=user_id,username&access_token=${encodeURIComponent(token)}`, {}, f);
}
export async function loadInstagram(conn, { token, version, limit, fetch: f = fetch }) {
  if (!token) throw new SourceError('needs-login', 'Cần access token Instagram.');
  const fields = 'id,caption,media_type,media_url,timestamp,children{id,media_type,media_url}';
  const r = await getJSON(`${ig(version)}/me/media?fields=${encodeURIComponent(fields)}&limit=50&access_token=${encodeURIComponent(token)}`, {}, f);
  return {
    label: `Instagram · @${conn.name}`,
    entries: flattenInstagram(r.data, limit).map((m) => ({
      id: 'ig-' + m.id, name: m.caption.split('\n')[0].slice(0, 80) || `Instagram ${m.id}`, caption: m.caption,
      source: 'instagram', origin: `Instagram · @${conn.name}`, lastModified: Date.parse(m.timestamp) || Date.now(), url: m.url,
    })),
  };
}

// Direct links: image URLs, or one .json manifest listing them.
export async function loadLinks(conn, { limit, fetch: f = fetch }) {
  let list = conn.urls.map((url) => ({ url, name: nameFromUrl(url), date: null }));
  if (conn.urls.length === 1 && /\.json(\?|$)/i.test(conn.urls[0])) list = readManifest(await getJSON(conn.urls[0], {}, f));
  return {
    label: conn.name || 'Link ảnh',
    entries: list.slice(0, limit).map((x) => ({ id: 'l-' + hashId(x.url), name: x.name, source: 'link', origin: new URL(x.url).hostname, lastModified: x.date || Date.now(), url: x.url })),
  };
}

// Sort pasted text into connections: Drive links become Drive connections, the rest a link list.
export function classifyInput(text) {
  const urls = parseLinks(text);
  const drive = [], links = [];
  for (const u of urls) { const d = parseDriveLink(u); (d ? drive : links).push(d ? { ...d, url: u } : u); }
  return { drive, links };
}
