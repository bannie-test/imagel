import test from 'node:test';
import assert from 'node:assert/strict';
import { loadDrive, loadFacebook, loadInstagram, loadLinks, facebookAlbums, classifyInput } from '../src/sources/clients.js';
import { prefetch, getJSON } from '../src/sources/net.js';

// Tiny fake fetch: routes map a URL regexp to [status, body, contentType].
const fake = (routes, log = []) => async (url, init = {}) => {
  log.push({ url, init });
  for (const [re, [status, body, type = 'application/json']] of routes) if (re.test(url)) {
    if (status === 'throw') throw new TypeError('Failed to fetch');
    return new Response(typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body), { status, headers: { 'content-type': type } });
  }
  return new Response('{}', { status: 404, headers: { 'content-type': 'application/json' } });
};
const FOLDER = { id: 'F1', name: 'Đà Lạt 2019', mimeType: 'application/vnd.google-apps.folder' };
const files = Array.from({ length: 25 }, (_, i) => ({ id: 'img' + i, name: `IMG_${i}.jpg`, mimeType: 'image/jpeg', modifiedTime: '2020-01-02T00:00:00Z', imageMediaMetadata: i === 0 ? { time: '2019:05:01 10:00:00' } : undefined }));

test('drive public folder via API key, limited to 20', async () => {
  const log = [];
  const f = fake([[/files\/F1\?/, [200, FOLDER]], [/files\?q=/, [200, { files: files.slice(0, 20) }]]], log);
  const r = await loadDrive({ id: 'F1' }, { apiKey: 'K', limit: 20, fetch: f });
  assert.equal(r.label, 'Google Drive · Đà Lạt 2019');
  assert.equal(r.entries.length, 20);
  assert.match(r.entries[0].url, /files\/img0\?alt=media&key=K/);
  assert.equal(r.entries[0].lastModified, Date.parse('2019-05-01T10:00:00'));
  assert.match(log[1].url, /pageSize=20/);
  assert.ok(!log.some((l) => l.init.headers), 'no auth header with api key');
});

test('drive private folder without login asks to sign in; with token uses bearer', async () => {
  const f404 = fake([[/files\/F1\?/, [404, { error: { message: 'File not found' } }]]]);
  await assert.rejects(loadDrive({ id: 'F1' }, { apiKey: 'K', limit: 20, fetch: f404 }), (e) => e.kind === 'needs-login');
  const log = [];
  const f = fake([[/files\/F1\?/, [200, FOLDER]], [/files\?q=/, [200, { files: files.slice(0, 2) }]]], log);
  const r = await loadDrive({ id: 'F1' }, { token: 'T', limit: 20, fetch: f });
  assert.equal(log[0].init.headers.Authorization, 'Bearer T');
  assert.ok(!r.entries[0].url.includes('key='));
});

test('facebook album photos, invalid token is an auth error', async () => {
  const photos = { data: [{ id: 'p1', name: 'Sinh nhật mẹ\nvui quá', created_time: '2021-03-04T05:06:07+0000', images: [{ width: 2048, height: 1536, source: 'https://cdn/p1-big' }, { width: 320, height: 240, source: 'https://cdn/p1-s' }] }] };
  const r = await loadFacebook({ id: 'A1', name: 'Gia đình' }, { token: 'EA', version: 'v23.0', limit: 20, fetch: fake([[/A1\/photos/, [200, photos]]]) });
  assert.deepEqual([r.entries[0].name, r.entries[0].url, r.entries[0].origin], ['Sinh nhật mẹ', 'https://cdn/p1-big', 'Facebook · Gia đình']);
  const bad = fake([[/albums/, [400, { error: { message: 'Invalid OAuth access token', type: 'OAuthException', code: 190 } }]]]);
  await assert.rejects(facebookAlbums('x', { version: 'v23.0', fetch: bad }), (e) => e.kind === 'auth');
});

test('instagram media', async () => {
  const media = { data: [{ id: 'm1', media_type: 'IMAGE', media_url: 'https://ig/1.jpg', caption: 'Biển', timestamp: '2022-07-01T00:00:00+0000' }, { id: 'm2', media_type: 'VIDEO', media_url: 'https://ig/v.mp4' }] };
  const r = await loadInstagram({ name: 'me' }, { token: 'IG', version: 'v23.0', limit: 20, fetch: fake([[/me\/media/, [200, media]]]) });
  assert.deepEqual(r.entries.map((e) => e.name), ['Biển']);
});

test('links and manifests, limit 20', async () => {
  const urls = Array.from({ length: 30 }, (_, i) => `https://x.io/${i}.jpg`);
  assert.equal((await loadLinks({ urls }, { limit: 20 })).entries.length, 20);
  const f = fake([[/list\.json/, [200, [{ url: 'https://x.io/a.jpg', name: 'A' }]]]]);
  const r = await loadLinks({ urls: ['https://x.io/list.json'] }, { limit: 20, fetch: f });
  assert.deepEqual(r.entries.map((e) => e.name), ['A']);
});

test('prefetch keeps good images and reports blocked ones', async () => {
  const f = fake([[/ok/, [200, new Uint8Array([1, 2, 3]), 'image/png']], [/cors/, ['throw']], [/html/, [200, '<html>', 'text/html']]]);
  const { items, errors } = await prefetch([{ id: 'a', name: 'ok', url: 'https://h/ok' }, { id: 'b', name: 'cors', url: 'https://h/cors' }, { id: 'c', name: 'html', url: 'https://h/html' }], f);
  assert.deepEqual(items.map((i) => i.id), ['a']);
  assert.equal((await items[0].getBlob()).size, 3);
  assert.deepEqual(errors.map((e) => e.kind).sort(), ['cors', 'type']);
  assert.ok(!('url' in items[0]), 'tokens in URLs are not kept on items');
});

test('pasted text is split into drive and plain links', () => {
  const { drive, links } = classifyInput('https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWxYz012345 https://x.io/a.jpg');
  assert.equal(drive[0].id, '1AbCdEfGhIjKlMnOpQrStUvWxYz012345');
  assert.deepEqual(links, ['https://x.io/a.jpg']);
});

test('network failure is readable', async () => {
  await assert.rejects(getJSON('https://x', {}, fake([[/x/, ['throw']]])), (e) => e.kind === 'network');
});
