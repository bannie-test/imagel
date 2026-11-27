// Browser smoke test: node tests/e2e.mjs (needs `npm run build` first)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright'); // pre-installed globally; NODE_PATH points at it
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { hand } from './hands.js';

const out = process.env.OUT || 'tests/e2e-out';
const srv = spawn('node_modules/.bin/vite', ['preview', '--port', '4317', '--strictPort'], { stdio: 'pipe' });
await new Promise((r) => srv.stdout.on('data', (d) => /4317/.test(d) && r()));
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const step = async (name, fn) => { await fn(); console.log('✓', name); };
const wait = (ms) => page.waitForTimeout(ms);

try {
  await page.goto('http://localhost:4317/');
  await page.waitForFunction(() => window.__imagel?.state.list.length === 12);
  await wait(1500);
  await page.screenshot({ path: `${out}/1-samples.png` });

  await step('samples shown with intro', async () => {
    assert.equal(await page.isVisible('#intro'), true);
    assert.equal(await page.textContent('#count'), 'ảnh mẫu');
    assert.equal(await page.isVisible('#reconnect'), false, 'no stale folder note');
  });

  await step('arrow keys rotate the space one column', async () => {
    const y0 = await page.evaluate(() => __imagel.ocean.yawTarget);
    await page.keyboard.press('ArrowRight');
    const y1 = await page.evaluate(() => __imagel.ocean.yawTarget);
    const st = await page.evaluate(() => __imagel.ocean.step);
    assert.ok(Math.abs(y1 - y0 - st) < 1e-6, 'right arrow turns space left');
  });

  await step('upload 12 images keeps 10', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'imagel-'));
    const pngs = await page.evaluate(async () => {
      const out = [];
      for (let i = 0; i < 12; i++) {
        const c = document.createElement('canvas'); c.width = 400 + (i % 3) * 120; c.height = 300 + (i % 2) * 200;
        const x = c.getContext('2d'); x.fillStyle = `hsl(${i * 30} 40% 45%)`; x.fillRect(0, 0, c.width, c.height);
        x.fillStyle = '#fff'; x.font = '60px sans-serif'; x.fillText('#' + (i + 1), 40, 120);
        out.push(c.toDataURL('image/png').split(',')[1]);
      }
      return out;
    });
    const paths = [];
    for (let i = 0; i < pngs.length; i++) { const p = join(dir, `memory-${String(i + 1).padStart(2, '0')}.png`); await writeFile(p, Buffer.from(pngs[i], 'base64')); paths.push(p); }
    await page.setInputFiles('#file-upload', paths);
    await page.waitForFunction(() => __imagel.state.list.length === 10);
    assert.match(await page.textContent('#toast'), /tối đa 10 ảnh, bỏ qua 2/);
    assert.equal(await page.isVisible('#intro'), false);
    await wait(1800);
    await page.screenshot({ path: `${out}/2-uploaded.png` });
  });

  await step('uploads survive reload (IndexedDB)', async () => {
    await page.reload();
    await page.waitForFunction(() => __imagel?.state.list.length === 10);
    assert.equal(await page.textContent('#count'), '10 ký ức');
    await wait(1500);
  });

  await step('click a photo opens detail, Esc closes', async () => {
    const id = await page.evaluate(() => __imagel.ocean.centered());
    await page.evaluate((id) => __imagel.openDetail(id), id);
    await wait(1200);
    assert.equal(await page.isVisible('#detail'), true);
    assert.match(await page.textContent('#d-name'), /memory-/);
    await page.screenshot({ path: `${out}/3-detail.png` });
    await page.keyboard.press('Escape');
    await wait(800);
    assert.equal(await page.isVisible('#detail'), false);
    // real click in the middle of the screen
    await page.mouse.move(640, 400); await wait(300);
    const hov = await page.evaluate(() => __imagel.ocean.hovered);
    if (hov) { await page.mouse.click(640, 400); await wait(400); assert.equal(await page.isVisible('#detail'), true, 'mouse click opens'); await page.keyboard.press('Escape'); await wait(700); }
    console.log('  (mouse hover at centre:', hov ? 'yes' : 'no photo there', ')');
  });

  // synthetic hand frames at ~30fps
  const feed = async (frames) => { for (const lm of frames) { await page.evaluate((lm) => __imagel.onHand(lm), lm); await wait(33); } };
  const still = (pose, x, n, y) => Array.from({ length: n }, () => hand(pose, x, y));

  await step('hand swipe left turns space left', async () => {
    const y0 = await page.evaluate(() => __imagel.ocean.yawTarget);
    await feed(Array.from({ length: 9 }, (_, i) => hand('open', 0.7 - i * 0.04)));
    const y1 = await page.evaluate(() => __imagel.ocean.yawTarget);
    assert.ok(y1 > y0, `yaw ${y0} -> ${y1}`);
    await feed([null]); await wait(700);
    await feed(Array.from({ length: 9 }, (_, i) => hand('open', 0.3 + i * 0.04)));
    assert.ok(Math.abs((await page.evaluate(() => __imagel.ocean.yawTarget)) - y0) < 1e-6, 'swipe right comes back');
    await feed([null]);
  });

  await step('pinch then open zooms in, fist zooms out', async () => {
    const z0 = await page.evaluate(() => __imagel.ocean.zoomTarget);
    await feed([...still('pinch', 0.5, 5), ...still('open', 0.5, 3)]);
    const z1 = await page.evaluate(() => __imagel.ocean.zoomTarget);
    assert.ok(z1 > z0, `zoom ${z0} -> ${z1}`);
    await feed(still('fist', 0.5, 22));
    assert.ok((await page.evaluate(() => __imagel.ocean.zoomTarget)) < z1);
    await feed([null]);
  });

  await step('point and hold on a photo opens it', async () => {
    // find a photo's screen position, then aim the fingertip there
    const target = await page.evaluate(() => {
      const o = __imagel.ocean; const id = o.centered(); const it = o.byId.get(id);
      const v = it.mesh.getWorldPosition(new o.camera.position.constructor()).project(o.camera);
      return { id, x: (v.x + 1) / 2, y: (1 - v.y) / 2 };
    });
    // invert toScreen(margin .18) to get the camera-space fingertip, then move the hand so tip lands there
    const inv = (s) => 0.18 + s * 0.64;
    const tip = hand('point', 0.5, 0.6)[8];
    const cx = 0.5 + inv(target.x) - tip.x, cy = 0.6 + inv(target.y) - tip.y;
    await feed(still('point', cx, 10, cy));
    assert.equal(await page.isVisible('#cursor'), true);
    await page.screenshot({ path: `${out}/4-pointing.png` });
    await feed(still('point', cx, 30, cy));
    await wait(900);
    assert.equal(await page.isVisible('#detail'), true, 'dwell opened detail');
    await page.screenshot({ path: `${out}/5-hand-open.png` });
    await feed([null, ...still('fist', 0.5, 22), null]);
    await wait(800);
    assert.equal(await page.isVisible('#detail'), false, 'fist closes');
  });

  await step('camera button starts real hand tracking on fake camera', async () => {
    await page.click('#btn-cam');
    await page.waitForFunction(() => /không thấy tay|đang nhận diện|tay|ngón|chụm|nắm/.test(document.getElementById('cam-pose').textContent) && !/đang tải/.test(document.getElementById('cam-pose').textContent), null, { timeout: 60000 });
    console.log('  status:', await page.textContent('#cam-pose'));
    await page.screenshot({ path: `${out}/6-camera.png` });
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await wait(800);
  await page.screenshot({ path: `${out}/7-phone.png` });

  const real = errors.filter((e) => !/GL_|WebGL|swiftshader|GPU stall|Created TensorFlow/i.test(e));
  assert.deepEqual(real, [], 'no page errors');
  console.log('ALL PASSED');
} catch (e) {
  console.error('FAIL', e.message, '\nerrors:', errors.slice(0, 8));
  await page.screenshot({ path: `${out}/fail.png` }).catch(() => {});
  process.exitCode = 1;
} finally { srv.kill(); await browser.close(); process.exit(process.exitCode ?? 0); }
