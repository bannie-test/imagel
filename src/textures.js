import * as THREE from 'three';
import { dominantColors } from './colors.js';

function paletteOf(canvas) {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(canvas, 0, 0, 32, 32);
  return dominantColors(x.getImageData(0, 0, 32, 32).data);
}

// Decode a blob into a texture no larger than `max` px on its long side.
export async function blobTexture(blob, max) {
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d').drawImage(bmp, 0, 0, w, h);
  const out = { tex: new THREE.CanvasTexture(c), aspect: bmp.width / bmp.height, width: bmp.width, height: bmp.height, colors: paletteOf(c) };
  bmp.close?.();
  return out;
}

// Sample memories so the space is never empty. Clearly marked as samples.
const SAMPLE = [
  ['Bình minh trên đèo', ['#2a2f3a', '#c9a27a'], 'hills'],
  ['Biển đêm', ['#05070c', '#2c3e57'], 'sea'],
  ['Phố cũ sau mưa', ['#1d1f24', '#6a6f7a'], 'city'],
  ['Cánh đồng tháng sáu', ['#3a3524', '#d8c99a'], 'hills'],
  ['Trăng trên hồ', ['#07080d', '#3b4256'], 'moon'],
  ['Chuyến tàu cuối', ['#111216', '#8a7a66'], 'city'],
  ['Mùa sương', ['#2b2e33', '#b9bcc2'], 'sea'],
  ['Hoàng hôn ngoài khơi', ['#1a1012', '#c47c5a'], 'moon'],
  ['Rừng thông', ['#0f1512', '#5d6b5f'], 'hills'],
  ['Sân thượng', ['#15161b', '#7b8092'], 'city'],
  ['Bãi đá', ['#1b1c1f', '#a39a8b'], 'sea'],
  ['Đêm sao', ['#020306', '#232a3d'], 'moon'],
];
export const samplePhotos = () => SAMPLE.map(([name], i) => ({
  id: 's-' + i, name, source: 'sample', lastModified: Date.UTC(2019 + (i % 6), (i * 5) % 12, 3 + i), size: 0,
}));

export function sampleTexture(i) {
  const [, [a, b], kind] = SAMPLE[i % SAMPLE.length];
  const w = 640, h = i % 3 === 1 ? 800 : 480;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, a); g.addColorStop(1, b);
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  let s = i * 99 + 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  x.fillStyle = 'rgba(255,255,255,.85)';
  if (kind === 'moon') { x.beginPath(); x.arc(w * (0.3 + rnd() * 0.4), h * 0.3, 26 + rnd() * 18, 0, 7); x.fill(); }
  x.fillStyle = 'rgba(0,0,0,.55)';
  if (kind === 'hills') for (let k = 0; k < 3; k++) {
    x.beginPath(); x.moveTo(0, h); let y = h * (0.55 + k * 0.12);
    for (let px = 0; px <= w; px += 20) { y += (rnd() - 0.5) * 22; x.lineTo(px, y); }
    x.lineTo(w, h); x.fill();
  }
  if (kind === 'city') for (let px = 0; px < w; px += 24 + rnd() * 30) {
    const bh = h * (0.2 + rnd() * 0.45), bw = 18 + rnd() * 36; x.fillRect(px, h - bh, bw, bh);
    x.fillStyle = 'rgba(255,220,160,.35)'; for (let k = 0; k < 6; k++) x.fillRect(px + 4 + rnd() * (bw - 8), h - bh + rnd() * bh, 3, 4);
    x.fillStyle = 'rgba(0,0,0,.55)';
  }
  if (kind === 'sea' || kind === 'moon') {
    x.fillRect(0, h * 0.62, w, h);
    x.strokeStyle = 'rgba(255,255,255,.18)';
    for (let k = 0; k < 14; k++) { const y = h * 0.64 + k * k * 1.6; x.beginPath(); x.moveTo(rnd() * w * 0.4, y); x.lineTo(w * 0.6 + rnd() * w * 0.4, y); x.stroke(); }
  }
  const img = x.getImageData(0, 0, w, h);
  for (let p = 0; p < img.data.length; p += 4) { const n = (rnd() - 0.5) * 22; img.data[p] += n; img.data[p + 1] += n; img.data[p + 2] += n; }
  x.putImageData(img, 0, 0);
  x.fillStyle = 'rgba(255,255,255,.7)'; x.font = '500 18px ui-monospace, monospace';
  x.fillText('ẢNH MẪU', 22, h - 22);
  const tex = new THREE.CanvasTexture(c);
  return { tex, aspect: w / h, width: w, height: h, colors: paletteOf(c) };
}
