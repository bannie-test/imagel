import './style.css';
import { MemoryOcean } from './scene.js';
import { blobTexture, samplePhotos, sampleTexture } from './textures.js';
import { analyzeHand, GestureRecognizer, Dwell, toScreen } from './gestures.js';
import { topSVG } from './icon.js';
import * as lib from './library.js';
import * as vault from './vault.js';
import * as online from './sources/online.js';
import { googleSignIn, googleConfigured } from './sources/login.js';
import { initSourcesUI } from './sources-ui.js';

const $ = (id) => document.getElementById(id);
$('brand-top').innerHTML = topSVG();
$('cursor-top').innerHTML = topSVG();
$('lock-top').innerHTML = topSVG();

const ocean = new MemoryOcean($('stage'));
const state = { uploads: [], folder: [], folderHandle: null, folderName: '', online: new Map(), locked: false, list: [], gen: 0, hiTex: null, openId: null };

// ---------- feedback ----------
let toastT;
function toast(msg, ms = 3200) {
  const t = $('toast');
  // dialogs sit in the top layer: show the message inside the open one so it is not covered
  const host = document.querySelector('dialog[open]') || document.body; if (t.parentElement !== host) host.appendChild(t);
  t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms); }
let gestT;
function flash(label) { const g = $('gesture'); g.textContent = label; g.classList.add('on'); clearTimeout(gestT); gestT = setTimeout(() => g.classList.remove('on'), 650); }

// ---------- photos ----------
const onlineItems = () => [...state.online.values()].flatMap((o) => o.items || []);
const isSamples = () => !state.locked && !state.uploads.length && !state.folder.length && !onlineItems().length;

async function rebuild() {
  const gen = ++state.gen;
  if (state.openId) closeDetail(true);
  const seen = new Set();
  state.list = state.locked ? [] : isSamples() ? samplePhotos() : [...state.folder, ...onlineItems(), ...state.uploads].filter((p) => !seen.has(p.id) && seen.add(p.id));
  ocean.setPhotos(state.list);
  $('intro').hidden = !isSamples();
  $('count').textContent = state.locked ? '' : isSamples() ? 'ảnh mẫu' : `${state.list.length} ký ức`;
  ui?.render();
  const queue = state.list.map((p, i) => [p, i]);
  const worker = async () => {
    while (queue.length && gen === state.gen) {
      const [p, i] = queue.shift();
      try {
        const r = p.source === 'sample' ? sampleTexture(i) : await blobTexture(await p.getBlob(), 512);
        if (gen !== state.gen) { r.tex.dispose(); return; }
        p.width = r.width; p.height = r.height;
        ocean.setTexture(p.id, r.tex, r.aspect, r.colors);
      } catch (e) { console.warn('cannot decode', p.name, e); }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
}

async function addUploads(files) {
  const { accepted, overflow, skipped } = lib.takeBatch(files);
  if (!accepted.length) { toast(skipped ? 'Không có tệp ảnh nào trong lựa chọn.' : 'Chưa chọn ảnh.'); return; }
  let saved;
  try { saved = await lib.saveUploads(accepted); }
  catch { saved = accepted.map((f, i) => ({ id: 'm-' + Date.now() + i, name: f.name, lastModified: f.lastModified, size: f.size, source: 'upload', temp: true, getBlob: async () => f })); toast('Trình duyệt không cho lưu, ảnh chỉ giữ trong phiên này.'); }
  state.uploads.push(...saved);
  const parts = [`Đã thêm ${saved.length} ảnh.`];
  if (overflow.length) parts.push(`Mỗi lần tối đa ${lib.UPLOAD_LIMIT} ảnh, bỏ qua ${overflow.length}.`);
  if (skipped) parts.push(`${skipped} tệp không phải ảnh.`);
  toast(parts.join(' '), 4200);
  rebuild();
}

function setFolder(items, name, handle = null) {
  state.folder = items; state.folderHandle = handle; state.folderName = name;
  $('reconnect').hidden = true;
  rebuild();
  if (name) toast(items.length ? `Đã kết nối “${name}”: ${items.length} ảnh${items.length >= lib.FOLDER_LIMIT ? ' (giới hạn ' + lib.FOLDER_LIMIT + ')' : ''}.` : `Folder “${name}” không có ảnh.`);
}

$('btn-upload').onclick = () => $('file-upload').click();
$('file-upload').onchange = (e) => { addUploads(e.target.files); e.target.value = ''; };
async function pickFolder() {
  if (!lib.canPickFolder()) { $('dir-input').click(); return; }
  try { const h = await lib.pickFolder(); setFolder(await lib.readFolder(h), h.name, h); }
  catch (e) { if (e.name !== 'AbortError') toast('Không mở được folder: ' + e.message); }
}
$('dir-input').onchange = (e) => {
  const items = lib.filesFromDirectoryInput(e.target.files);
  setFolder(items, items[0]?.folder || 'folder');
  e.target.value = '';
};

// drag & drop upload
let dragDepth = 0;
addEventListener('dragenter', (e) => { if (e.dataTransfer?.types.includes('Files')) { dragDepth++; $('drop').hidden = false; } });
addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('drop').hidden = true; } });
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => { e.preventDefault(); dragDepth = 0; $('drop').hidden = true; if (e.dataTransfer.files.length) addUploads(e.dataTransfer.files); });

// ---------- detail ----------
const fmtDate = (ms) => new Date(ms).toLocaleDateString('vi-VN', { day: '2-digit', month: 'long', year: 'numeric' });
const fmtBytes = (b) => b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB';

async function openDetail(id) {
  const i = state.list.findIndex((p) => p.id === id); if (i < 0) return;
  const p = state.list[i];
  state.openId = id;
  ocean.open(id);
  $('detail').hidden = false;
  $('intro').hidden = true;
  $('d-index').textContent = `${String(i + 1).padStart(2, '0')} / ${String(state.list.length).padStart(2, '0')}`;
  $('d-name').textContent = p.name.replace(/\.[^.]+$/, '');
  $('d-date').textContent = fmtDate(p.lastModified);
  $('d-size').textContent = p.width ? `${p.width} × ${p.height}${p.size ? ' · ' + fmtBytes(p.size) : ''}` : '—';
  $('d-src').textContent = p.source === 'sample' ? 'Ảnh mẫu' : p.source === 'folder' ? `Folder ${p.folder}` : p.origin || 'Đã tải lên';
  $('d-delete').hidden = p.source !== 'upload';
  if (p.source !== 'sample') {
    try {
      const r = await blobTexture(await p.getBlob(), 2048);
      if (state.openId !== id) { r.tex.dispose(); return; }
      r.tex.colorSpace = 'srgb';
      state.hiTex?.dispose(); state.hiTex = r.tex;
      ocean.swapFocusTexture(id, r.tex);
    } catch {}
  }
}
function closeDetail(instant = false) {
  if (!state.openId) return;
  state.openId = null;
  ocean.close();
  $('detail').hidden = true;
  $('intro').hidden = !isSamples();
  const tex = state.hiTex; state.hiTex = null;
  setTimeout(() => tex?.dispose(), instant ? 0 : 800);
}
function stepDetail(d) {
  const i = state.list.findIndex((p) => p.id === state.openId);
  const next = state.list[(i + d + state.list.length) % state.list.length];
  if (next) openDetail(next.id);
}
$('d-close').onclick = () => closeDetail();
$('d-prev').onclick = () => stepDetail(-1);
$('d-next').onclick = () => stepDetail(1);
$('d-delete').onclick = async () => {
  const id = state.openId; const p = state.list.find((x) => x.id === id);
  if (!p || p.source !== 'upload') return;
  if (!p.temp) await lib.deleteUpload(id).catch(() => {});
  state.uploads = state.uploads.filter((x) => x.id !== id);
  closeDetail(true); rebuild(); toast('Đã xoá ảnh khỏi album.');
};

// ---------- shared actions (used by mouse, keys and hands) ----------
const act = {
  // dir: 'left' | 'right' | 'up' | 'down' = where the space flows. speed: frame-widths/second of the hand.
  flow(dir, speed = 1) {
    if (state.openId) { if (dir === 'left') stepDetail(1); else if (dir === 'right') stepDetail(-1); else if (dir === 'down') closeDetail(); return; }
    const v = Math.min(7, Math.max(1.4, speed * 1.8));
    const [dx, dy] = { left: [-v, 0], right: [v, 0], up: [0, -v * 0.6], down: [0, v * 0.6] }[dir];
    ocean.fling(dx, dy);
    flash({ left: '⟵  TRÔI TRÁI', right: 'TRÔI PHẢI  ⟶', up: '↑  TRÔI LÊN', down: 'TRÔI XUỐNG  ↓' }[dir] + (speed > 2.2 ? '  ··' : ''));
  },
  zoomIn() { ocean.zoom(1.4); flash('PHÓNG TO'); },
  back() { if (state.openId) closeDetail(); else { ocean.zoom(1 / 1.4); flash('THU NHỎ'); } },
};

// ---------- mouse / touch ----------
const stage = $('stage');
const pts = new Map();
let down = null, pinch0 = null;
const ndc = (x, y) => ({ x: (x / innerWidth) * 2 - 1, y: -(y / innerHeight) * 2 + 1 });
let handActive = false;

stage.addEventListener('pointerdown', (e) => {
  stage.setPointerCapture(e.pointerId);
  pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pts.size === 1) down = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, moved: 0 };
  if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); down = null; }
});
stage.addEventListener('pointermove', (e) => {
  if (!handActive) { ocean.pointer = ndc(e.clientX, e.clientY); ocean.look = ocean.pointer; }
  if (!pts.has(e.pointerId)) return;
  pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pts.size === 2 && pinch0) {
    const [a, b] = [...pts.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y);
    ocean.zoom(d / pinch0); pinch0 = d; return;
  }
  if (!down) return;
  const dx = e.clientX - down.lx, dy = e.clientY - down.ly;
  down.lx = e.clientX; down.ly = e.clientY; down.moved += Math.abs(dx) + Math.abs(dy);
  if (down.moved > 6) stage.classList.add('dragging');
  if (state.openId) ocean.pan(dx * 0.006, -dy * 0.006);
  else ocean.drag((dx / innerWidth) * 2.4, (dy / innerHeight) * 1.6);
});
const up = (e) => {
  pts.delete(e.pointerId);
  if (pts.size < 2) pinch0 = null;
  stage.classList.remove('dragging');
  if (down && down.moved <= 6 && e.type === 'pointerup') {
    if (state.openId) closeDetail();
    else { if (e.pointerType !== 'mouse') { ocean.pointer = ndc(e.clientX, e.clientY); ocean.frame(); } if (ocean.hovered) openDetail(ocean.hovered); }
  }
  down = null;
};
stage.addEventListener('pointerup', up);
stage.addEventListener('pointercancel', up);
stage.addEventListener('pointerleave', () => { if (!handActive && !pts.size) ocean.pointer = null; });
stage.addEventListener('wheel', (e) => { e.preventDefault(); ocean.zoom(Math.exp(-e.deltaY * 0.0015)); }, { passive: false });

addEventListener('keydown', (e) => {
  if (e.target.closest?.('input, dialog[open]')) return;
  if (e.key === 'ArrowLeft') act.flow('right');
  else if (e.key === 'ArrowRight') act.flow('left');
  else if (e.key === 'ArrowUp') act.flow('down');
  else if (e.key === 'ArrowDown') act.flow('up');
  else if (e.key === '+' || e.key === '=') act.zoomIn();
  else if (e.key === '-' || e.key === '_') ocean.zoom(1 / 1.4);
  else if (e.key === 'Escape') closeDetail();
  else if (e.key === 'Enter' && !state.openId && document.activeElement === document.body) { const id = ocean.centered(); if (id) openDetail(id); }
  else return;
  e.preventDefault();
});

$('btn-help').onclick = () => $('help').showModal();

// ---------- hands ----------
const rec = new GestureRecognizer();
const dwell = new Dwell(1000, 0.045);
const cursor = $('cursor'), ring = $('dwell'), cursorTop = cursor.querySelector('.top');
const dots = $('cam-dots'), dctx = dots.getContext('2d');
let smooth = null, stopCam = null;
const POSE_VI = { open: 'tay mở · vuốt 4 hướng', point: 'ngón trỏ · giữ yên để mở', pinch: 'chụm · mở ra để phóng to', fist: 'nắm tay · quay lại', other: 'đang nhận diện', none: 'không thấy tay' };

function onHand(lm, now = performance.now()) {
  const h = analyzeHand(lm);
  for (const ev of rec.update(h, now)) {
    if (ev.type === 'swipe') act.flow(ev.dir, ev.speed);
    else if (ev.type === 'zoom') act.zoomIn();
    else if (ev.type === 'back') act.back();
  }
  $('cam-pose').textContent = POSE_VI[h?.pose || 'none'];
  drawDots(lm);
  if (h && h.pose === 'point') {
    const s = toScreen(h.tip);
    smooth = smooth ? { x: smooth.x + (s.x - smooth.x) * 0.35, y: smooth.y + (s.y - smooth.y) * 0.35 } : s;
    handActive = true;
    cursor.hidden = false;
    cursor.style.transform = `translate(${smooth.x * innerWidth}px, ${smooth.y * innerHeight}px)`;
    ocean.pointer = { x: smooth.x * 2 - 1, y: -smooth.y * 2 + 1 };
    ocean.look = ocean.pointer;
    const d = state.openId ? { progress: 0 } : dwell.update(ocean.hovered, smooth, now);
    ring.style.strokeDashoffset = String(125.7 * (1 - d.progress));
    cursorTop.classList.toggle('fast', d.progress > 0);
    if (d.fired && ocean.hovered) openDetail(ocean.hovered);
  } else {
    if (handActive) { ocean.pointer = null; ocean.look = { x: 0, y: 0 }; }
    handActive = false; smooth = null; cursor.hidden = true; dwell.clear();
  }
}
function drawDots(lm) {
  const w = (dots.width = dots.clientWidth * 2), hgt = (dots.height = dots.clientHeight * 2);
  dctx.clearRect(0, 0, w, hgt);
  if (!lm) return;
  dctx.fillStyle = 'rgba(236,238,242,.9)';
  for (const p of lm) { dctx.beginPath(); dctx.arc(p.x * w, p.y * hgt, 2.4, 0, 7); dctx.fill(); }
}

$('btn-cam').onclick = async () => {
  const btn = $('btn-cam');
  if (stopCam) { stopCam(); stopCam = null; $('cam').hidden = true; btn.setAttribute('aria-pressed', 'false'); document.body.classList.remove('cam-on'); onHand(null); return; }
  $('cam').hidden = false; document.body.classList.add('cam-on'); btn.setAttribute('aria-pressed', 'true');
  $('cam-pose').textContent = 'đang tải mô hình tay…';
  try {
    const { startHands } = await import('./hands.js');
    stopCam = await startHands($('video'), (lm) => onHand(lm));
    toast('Camera đã bật. Giơ ngón trỏ để trỏ, vuốt bàn tay để xoay.');
  } catch (e) {
    $('cam').hidden = true; document.body.classList.remove('cam-on'); btn.setAttribute('aria-pressed', 'false');
    toast(e.name === 'NotAllowedError' ? 'Bạn chưa cho phép camera. Vẫn có thể dùng chuột, cảm ứng và phím.' : 'Không bật được camera: ' + e.message, 5000);
  }
};

// ---------- online sources ----------
const errText = (e) => (e.kind === 'needs-login' ? 'cần đăng nhập lại' : e.kind === 'auth' ? 'token hết hạn hoặc thiếu quyền' : e.message);

async function connect(conn) {
  const key = online.connKey(conn);
  toast('Đang tải ảnh…', 20000);
  const r = await online.loadConnection(conn);
  await online.saveConnection(conn);
  state.online.set(key, { conn, label: r.label, items: r.items, error: null });
  rebuild();
  const blocked = r.errors.length ? ` ${r.errors.length} ảnh không đọc được (${r.errors[0].message})` : '';
  toast(r.items.length ? `Đã thêm ${r.items.length} ảnh từ ${r.label}.${blocked}` : `Không lấy được ảnh nào từ ${r.label}.${blocked}`, 5200);
  return r;
}

async function loadSaved(conn) {
  const key = online.connKey(conn);
  try {
    const r = await online.loadConnection(conn);
    state.online.set(key, { conn, label: r.label, items: r.items, error: null });
  } catch (e) {
    state.online.set(key, { conn, label: conn.name || conn.type, items: [], error: e });
  }
}

const TYPE_VI = { drive: 'Google Drive', facebook: 'Facebook', instagram: 'Instagram', links: 'Link ảnh' };
function rows() {
  const out = [];
  if (state.folder.length || state.folderName) out.push({ label: `Folder máy · ${state.folderName}`, count: state.folder.length, remove: async () => { await lib.forgetFolder(); setFolder([], ''); } });
  for (const [key, o] of state.online) {
    const r = { label: o.error ? `${TYPE_VI[o.conn.type]} · ${o.conn.name || o.conn.id}` : o.label, count: o.items.length, error: o.error && errText(o.error),
      remove: async () => { await online.dropConnection(key); state.online.delete(key); rebuild(); } };
    if (o.error?.kind === 'needs-login' && o.conn.type === 'drive' && googleConfigured()) r.fix = { label: 'Đăng nhập Google', run: async () => { await googleSignIn(); await retry('needs-login'); } };
    else if (o.error && (o.conn.type === 'facebook' || o.conn.type === 'instagram')) r.fix = { label: 'Nhập token mới', run: async (show) => show(o.conn.type) };
    else if (o.error) r.fix = { label: 'Thử lại', run: async () => { await loadSaved(o.conn); rebuild(); } };
    out.push(r);
  }
  if (state.uploads.length) out.push({ label: 'Ảnh đã tải lên', count: state.uploads.length });
  return out;
}

async function retry(kind) {
  const todo = [...state.online.values()].filter((o) => o.error && (!kind || o.error.kind === kind));
  await Promise.all(todo.map((o) => loadSaved(o.conn)));
  if (todo.length) rebuild();
}

let ui = null;
ui = initSourcesUI({ connect, rows, retry, toast, pickFolder, lockNow: () => lockApp(), onPin: () => armAutoLock() });

// ---------- lock ----------
function lockApp() {
  if (!vault.hasPin()) return;
  closeDetail(true);
  vault.lock();
  state.locked = true;
  state.uploads = []; state.folder = []; state.online.clear(); state.folderName = '';
  rebuild();
  document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  showLock();
}
function showLock() {
  $('lock').hidden = false; $('lock-pin').value = ''; $('lock-msg').textContent = '';
  setTimeout(() => $('lock-pin').focus(), 50);
}
$('lock-form').onsubmit = async (e) => {
  e.preventDefault();
  const btn = e.target.querySelector('button'); btn.disabled = true;
  const r = await vault.unlock($('lock-pin').value);
  btn.disabled = false;
  if (!r.ok) {
    $('lock-pin').value = '';
    $('lock-msg').textContent = r.wait ? `Sai quá nhiều lần. Thử lại sau ${Math.ceil(r.wait / 1000)} giây.` : 'PIN không đúng.';
    return;
  }
  $('lock').hidden = true; state.locked = false;
  await loadAll();
};
$('btn-lock').onclick = () => lockApp();

let idleT;
function armAutoLock() {
  clearTimeout(idleT);
  const min = vault.hasPin() ? vault.get('autoLock') ?? 5 : 0;
  if (min > 0 && !state.locked) idleT = setTimeout(lockApp, min * 60e3);
}
['pointerdown', 'keydown', 'wheel'].forEach((ev) => addEventListener(ev, () => armAutoLock(), { passive: true }));

// ---------- boot ----------
async function loadAll() {
  state.uploads = await lib.loadUploads();
  const handle = await lib.savedFolder();
  if (handle) {
    let perm = 'prompt';
    try { perm = await handle.queryPermission({ mode: 'read' }); } catch {}
    if (perm === 'granted') { try { state.folder = await lib.readFolder(handle); state.folderHandle = handle; state.folderName = handle.name; } catch {} }
    else {
      $('reconnect').hidden = false;
      $('reconnect').querySelector('span').textContent = `Folder “${handle.name}” đã kết nối trước đây.`;
      $('btn-reconnect').onclick = async () => {
        try { if ((await handle.requestPermission({ mode: 'read' })) === 'granted') setFolder(await lib.readFolder(handle), handle.name, handle); }
        catch (e) { toast('Không mở lại được folder: ' + e.message); }
      };
    }
  }
  await rebuild();
  const saved = online.connections();
  if (saved.length) {
    await Promise.all(saved.map(loadSaved));
    await rebuild();
    if ([...state.online.values()].some((o) => o.error)) toast('Một số nguồn ảnh cần đăng nhập lại. Mở “Nguồn ảnh” để xem.', 5000);
  }
  ui.syncPin();
  armAutoLock();
}

(async () => {
  await vault.init();
  if (vault.hasPin()) { state.locked = true; rebuild(); showLock(); }
  else await loadAll();
})();

// test hook: feed synthetic landmarks without a camera
window.__imagel = { ocean, state, onHand, act, openDetail, closeDetail, lockApp, vault };
