// Self-host MediaPipe's wasm and the hand model so the app needs no CDN.
import { cp, mkdir, stat, writeFile } from 'node:fs/promises';
const root = new URL('../', import.meta.url);
await mkdir(new URL('public/mediapipe/', root), { recursive: true });
await cp(new URL('node_modules/@mediapipe/tasks-vision/wasm/', root), new URL('public/mediapipe/wasm/', root), { recursive: true });
const model = new URL('public/models/hand_landmarker.task', root);
try { await stat(model); } catch {
  await mkdir(new URL('public/models/', root), { recursive: true });
  try {
    const r = await fetch('https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task');
    if (!r.ok) throw new Error(r.status);
    await writeFile(model, Buffer.from(await r.arrayBuffer()));
    console.log('hand model downloaded');
  } catch (e) { console.warn('hand model not downloaded, app will fetch it at runtime:', e.message); }
}
