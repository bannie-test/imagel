import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

const LOCAL_MODEL = './models/hand_landmarker.task';
const REMOTE_MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

async function modelPath() {
  try { const r = await fetch(LOCAL_MODEL, { method: 'HEAD' }); if (r.ok) return LOCAL_MODEL; } catch {}
  return REMOTE_MODEL;
}

// Start the webcam and stream mirrored landmarks (or null) to onHand.
export async function startHands(video, onHand) {
  const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: 'user' }, audio: false });
  video.srcObject = stream;
  await video.play();
  const files = await FilesetResolver.forVisionTasks(new URL('./mediapipe/wasm', location.href).href);
  const path = await modelPath();
  let lm;
  for (const delegate of ['GPU', 'CPU']) {
    try { lm = await HandLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: path, delegate }, runningMode: 'VIDEO', numHands: 1 }); break; }
    catch (e) { if (delegate === 'CPU') throw e; }
  }
  let last = -1, running = true;
  const loop = () => {
    if (!running) return;
    if (video.readyState >= 2 && video.currentTime !== last) {
      last = video.currentTime;
      const res = lm.detectForVideo(video, performance.now());
      const raw = res.landmarks?.[0];
      onHand(raw ? raw.map((p) => ({ x: 1 - p.x, y: p.y, z: p.z })) : null);
    }
    requestAnimationFrame(loop);
  };
  loop();
  return () => { running = false; stream.getTracks().forEach((t) => t.stop()); lm.close(); };
}
