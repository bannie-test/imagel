// Browser test of online sources + PIN, with every remote API mocked.
// Build first with a fake key: VITE_GOOGLE_API_KEY=test-key npx vite build
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { deflateSync } from 'node:zlib';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');

const out = process.env.OUT || 'tests/e2e-out';
const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function png(w, h, [r, g, b]) {
  const chunk = (type, data) => { const t = Buffer.from(type); const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w }, () => [r, g, b]).flat())]);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(Array(h).fill(row)))), chunk('IEND', Buffer.alloc(0))]);
}
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization' };
const json = (route, body, status = 200) => route.fulfill({ status, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(body) });
const image = (route, rgb) => route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'image/png' }, body: png(64, 48, rgb) });

const FOLDER = '1PublicFolderAbcdefghijklmnop12345';
const PRIVATE = '1PrivateFolderAbcdefghijklmnop1234';
const FB_TOKEN = 'EAA-test-token-123', IG_TOKEN = 'IGAA-test-token-456';
const calls = [];

const srv = spawn('node_modules/.bin/vite', ['preview', '--port', '4318', '--strictPort'], { stdio: 'pipe' });
await new Promise((r) => srv.stdout.on('data', (d) => /4318/.test(d) && r()));
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
await ctx.route('https://www.googleapis.com/**', (route) => {
  const u = new URL(route.request().url()); calls.push(u.href);
  if (u.pathname.endsWith(`/files/${PRIVATE}`)) return json(route, { error: { code: 404, message: 'File not found' } }, 404);
  if (u.pathname.endsWith(`/files/${FOLDER}`)) return json(route, { id: FOLDER, name: 'Đà Lạt 2019', mimeType: 'application/vnd.google-apps.folder' });
  if (u.pathname.endsWith('/files')) return json(route, { files: [0, 1, 2].map((i) => ({ id: 'img' + i, name: `DL_${i}.png`, mimeType: 'image/png', modifiedTime: '2019-06-0' + (i + 1) + 'T08:00:00Z' })) });
  if (u.searchParams.get('alt') === 'media') return image(route, [40 + 60 * +u.pathname.slice(-1), 120, 90]);
  return json(route, { error: { message: 'unexpected ' + u.pathname } }, 400);
});
await ctx.route('https://graph.facebook.com/**', (route) => {
  const u = new URL(route.request().url()); calls.push(u.href);
  if (u.searchParams.get('access_token') !== FB_TOKEN) return json(route, { error: { message: 'Invalid OAuth access token', type: 'OAuthException', code: 190 } }, 400);
  if (u.pathname.endsWith('/me')) return json(route, { id: '42', name: 'Lan' });
  if (u.pathname.endsWith('/me/albums')) return json(route, { data: [{ id: 'A1', name: 'Gia đình', count: 2 }, { id: 'A2', name: 'Du lịch', count: 9 }] });
  if (u.pathname.endsWith('/A1/photos')) return json(route, { data: [1, 2].map((i) => ({ id: 'p' + i, name: 'Tết ' + i, created_time: '2021-02-1' + i + 'T00:00:00+0000', images: [{ width: 1200, height: 900, source: `https://cdn.fb.test/p${i}.png` }] })) });
  return json(route, { error: { message: 'unexpected' } }, 400);
});
await ctx.route('https://cdn.fb.test/**', (route) => image(route, [200, 70, 60]));
await ctx.route('https://graph.instagram.com/**', (route) => {
  const u = new URL(route.request().url()); calls.push(u.href);
  if (u.searchParams.get('access_token') !== IG_TOKEN) return json(route, { error: { message: 'Invalid token', code: 190 } }, 400);
  if (u.pathname.endsWith('/me')) return json(route, { user_id: '77', username: 'lan.studio' });
  if (u.pathname.endsWith('/me/media')) return json(route, { data: [{ id: 'm1', media_type: 'IMAGE', media_url: 'https://cdn.ig.test/m1.png', caption: 'Hoàng hôn', timestamp: '2023-05-05T00:00:00+0000' }, { id: 'm2', media_type: 'VIDEO', media_url: 'https://cdn.ig.test/v.mp4' }] });
  return json(route, {}, 400);
});
await ctx.route('https://cdn.ig.test/**', (route) => image(route, [230, 150, 40]));
await ctx.route('https://img.example.test/ok.png', (route) => image(route, [60, 90, 220]));
await ctx.route('https://blocked.example.test/**', (route) => route.abort('failed'));

const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const wait = (ms) => page.waitForTimeout(ms);
const count = () => page.evaluate(() => __imagel.state.list.length);
const toastText = () => page.textContent('#toast');
const step = async (name, fn) => { await fn(); console.log('✓', name); };
const openTab = async (tab) => {
  if (!(await page.isVisible('#sources'))) await page.click('#btn-sources');
  await page.click(`#sources [data-tab="${tab}"][role=tab]`);
};

try {
  await page.goto('http://localhost:4318/');
  await page.waitForFunction(() => window.__imagel?.state.list.length === 12);

  await step('public Google Drive folder via link (API key, ≤20)', async () => {
    await openTab('drive');
    await page.fill('#drive-url', `https://drive.google.com/drive/folders/${FOLDER}?usp=sharing`);
    await page.click('#drive-go');
    await page.waitForFunction(() => __imagel.state.list.length === 3);
    assert.match(await toastText(), /Đã thêm 3 ảnh từ Google Drive · Đà Lạt 2019/);
    assert.ok(calls.some((c) => /pageSize=20/.test(c) && /key=test-key/.test(c)));
    assert.match(await page.textContent('#conn-list'), /Đà Lạt 2019 · 3 ảnh/);
  });

  await step('private Drive folder without sign-in explains what to do', async () => {
    await page.fill('#drive-url', `https://drive.google.com/drive/folders/${PRIVATE}`);
    await page.click('#drive-go');
    await page.waitForFunction(() => /chưa chia sẻ công khai/.test(document.getElementById('toast').textContent));
    assert.equal(await count(), 3);
  });

  await step('Facebook: wrong token refused, right token lists albums, album adds photos', async () => {
    await openTab('facebook');
    await page.click('#sources details summary');
    await page.fill('#fb-token', 'wrong');
    await page.click('#fb-token-go');
    await page.waitForFunction(() => /Invalid OAuth/.test(document.getElementById('toast').textContent));
    await page.fill('#fb-token', FB_TOKEN);
    await page.click('#fb-token-go');
    await page.waitForSelector('#fb-albums button');
    assert.match(await page.textContent('#fb-status'), /Lan/);
    await page.click('#fb-albums button:has-text("Gia đình")');
    await page.waitForFunction(() => __imagel.state.list.length === 5);
    await page.screenshot({ path: `${out}/o1-sources-panel.png` });
  });

  await step('Instagram token adds images, skips video', async () => {
    await openTab('instagram');
    await page.fill('#ig-token', IG_TOKEN);
    await page.click('#ig-go');
    await page.waitForFunction(() => __imagel.state.list.length === 6);
    assert.match(await page.textContent('#conn-list'), /@lan.studio · 1 ảnh/);
  });

  await step('direct links: CORS-blocked link is reported, good one added', async () => {
    await openTab('links');
    await page.fill('#links-text', 'https://img.example.test/ok.png\nhttps://blocked.example.test/x.png');
    await page.click('#links-go');
    await page.waitForFunction(() => __imagel.state.list.length === 7);
    assert.match(await toastText(), /1 ảnh không đọc được \(.*CORS/);
    assert.ok(await page.evaluate(() => !!document.querySelector('#sources #toast')), 'message shown inside the open panel');
    await page.screenshot({ path: `${out}/o1b-links-toast.png` });
  });

  await step('detail shows the online origin and a colour backdrop', async () => {
    await page.click('#sources .panel-head button');
    await page.evaluate(() => __imagel.openDetail('fb-p1'));
    await wait(1200);
    assert.equal(await page.textContent('#d-src'), 'Facebook · Gia đình');
    await page.screenshot({ path: `${out}/o2-facebook-detail.png` });
    await page.evaluate(() => __imagel.closeDetail(true));
  });

  await step('set a PIN: tokens are sealed at rest', async () => {
    await openTab('pin');
    await page.fill('#pin-new', '2468'); await page.fill('#pin-new2', '2468');
    await page.click('#pin-set-btn');
    await page.waitForFunction(() => /Đã đặt PIN/.test(document.getElementById('toast').textContent));
    assert.equal(await page.isVisible('#btn-lock'), true);
    const raw = await page.evaluate(() => new Promise((res) => {
      const r = indexedDB.open('imagel'); r.onsuccess = () => { const g = r.result.transaction('meta').objectStore('meta').get('secrets'); g.onsuccess = () => res(JSON.stringify(g.result)); };
    }));
    assert.ok(raw.includes('sealed') && !raw.includes(FB_TOKEN) && !raw.includes(IG_TOKEN) && !raw.includes('Gia đình'), 'secrets sealed');
    await page.click('#sources .panel-head button');
  });

  await step('reload is locked; wrong PIN refused; right PIN restores every source', async () => {
    await page.reload();
    await page.waitForSelector('#lock:not([hidden])');
    assert.equal(await count(), 0, 'nothing shown while locked');
    await wait(600);
    await page.screenshot({ path: `${out}/o3-locked.png` });
    await page.fill('#lock-pin', '1111'); await page.click('#lock-form button');
    await page.waitForFunction(() => /PIN không đúng/.test(document.getElementById('lock-msg').textContent));
    await page.fill('#lock-pin', '2468'); await page.click('#lock-form button');
    await page.waitForFunction(() => __imagel.state.list.length === 7, null, { timeout: 15000 });
    assert.equal(await page.isVisible('#lock'), false);
  });

  await step('lock button hides everything again', async () => {
    await page.click('#btn-lock');
    assert.equal(await page.isVisible('#lock'), true);
    assert.equal(await count(), 0);
    await page.fill('#lock-pin', '2468'); await page.click('#lock-form button');
    await page.waitForFunction(() => __imagel.state.list.length === 7, null, { timeout: 15000 });
  });

  await step('remove a source', async () => {
    await page.click('#btn-sources');
    await page.click('#conn-list li:has-text("Instagram") button:has-text("Gỡ")');
    await page.waitForFunction(() => __imagel.state.list.length === 6);
    await page.screenshot({ path: `${out}/o4-after-remove.png` });
  });

  await step('remove PIN needs the current PIN', async () => {
    await openTab('pin');
    await page.click('#pin-remove');
    await page.waitForFunction(() => /PIN hiện tại/.test(document.getElementById('toast').textContent));
    await page.fill('#pin-old', '2468'); await page.click('#pin-remove');
    await page.waitForFunction(() => /Đã bỏ PIN/.test(document.getElementById('toast').textContent));
    await page.reload();
    await page.waitForFunction(() => __imagel?.state.list.length === 6, null, { timeout: 15000 });
    assert.equal(await page.isVisible('#lock'), false);
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('#btn-sources'); await page.click('#sources [data-tab="facebook"][role=tab]');
  await wait(300);
  await page.screenshot({ path: `${out}/o5-phone-panel.png` });

  assert.deepEqual(errors, [], 'no page errors');
  console.log('ALL PASSED');
} catch (e) {
  console.error('FAIL', e.message, '\nerrors:', errors.slice(0, 5), '\ntoast:', await page.textContent('#toast').catch(() => ''));
  await page.screenshot({ path: `${out}/fail.png` }).catch(() => {});
  process.exitCode = 1;
} finally { srv.kill(); await browser.close(); process.exit(process.exitCode ?? 0); }
