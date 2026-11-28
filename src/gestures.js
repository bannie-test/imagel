// Pure gesture logic. Input: 21 MediaPipe hand landmarks in normalized image
// coordinates, already mirrored so that x grows toward the user's right.

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const FINGERS = [ [8, 6], [12, 10], [16, 14], [20, 18] ]; // [tip, pip]
const TIPS = [4, 8, 12, 16, 20];

export const T = {
  thumbIndexPinch: 0.3,   // thumb tip ↔ index tip, in hand-scale units
  bunchSpread: 0.3,       // mean tip distance from tip centroid
  openSpread: 0.42,
  zoomWindowMs: 900,      // pinch must reopen within this time
  minPinchMs: 60,
  swipeWindowMs: 420,
  swipeDistance: 0.16,    // fraction of frame width
  swipeCooldownMs: 450,
  fistHoldMs: 550,
};

export function analyzeHand(lm) {
  if (!lm || lm.length < 21) return null;
  const wrist = lm[0];
  const scale = dist(wrist, lm[9]) || 1e-6;
  let curled = 0;
  for (const [tip, pip] of FINGERS) if (dist(lm[tip], wrist) < dist(lm[pip], wrist)) curled++;
  const cx = TIPS.reduce((s, i) => s + lm[i].x, 0) / 5;
  const cy = TIPS.reduce((s, i) => s + lm[i].y, 0) / 5;
  const spread = TIPS.reduce((s, i) => s + Math.hypot(lm[i].x - cx, lm[i].y - cy), 0) / 5 / scale;
  const thumbIndex = dist(lm[4], lm[8]) / scale;
  const indexOut = dist(lm[8], wrist) > dist(lm[6], wrist) * 1.08;
  const othersCurled = FINGERS.slice(1).every(([tip, pip]) => dist(lm[tip], wrist) < dist(lm[pip], wrist));

  let pose = 'other';
  if (curled === 4) pose = 'fist';
  else if (thumbIndex < T.thumbIndexPinch || spread < T.bunchSpread) pose = 'pinch';
  else if (indexOut && othersCurled) pose = 'point';
  else if (curled === 0 && spread > T.openSpread) pose = 'open';

  return { pose, spread, thumbIndex, scale, palm: { x: lm[9].x, y: lm[9].y }, tip: { x: lm[8].x, y: lm[8].y } };
}

// Turns a stream of analyzed frames into discrete events:
//   { type: 'swipe', dir: 'left' | 'right' | 'up' | 'down', speed }
//   { type: 'zoom', dir: 'in' }          (pinch, then open the hand)
//   { type: 'back' }                     (hold a fist)
export class GestureRecognizer {
  constructor(opts = {}) {
    this.t = { ...T, ...opts };
    this.reset();
  }
  reset() {
    this.trail = [];
    this.pinchStart = null;
    this.pinchEnd = null;
    this.fistStart = null;
    this.fistFired = false;
    this.lastSwipe = -Infinity;
    this.lastZoom = -Infinity;
    this.pose = 'none';
  }
  update(hand, now) {
    const ev = [];
    const t = this.t;
    if (!hand) { this.trail = []; this.fistStart = null; this.pose = 'none'; return ev; }
    const { pose } = hand;
    this.pose = pose;

    // pinch → open = zoom in
    if (pose === 'pinch') {
      if (this.pinchStart == null) this.pinchStart = now;
      this.pinchEnd = now;
    } else if (this.pinchStart != null) {
      const held = this.pinchEnd - this.pinchStart;
      if (pose === 'open' && now - this.pinchEnd < t.zoomWindowMs && held >= t.minPinchMs) {
        ev.push({ type: 'zoom', dir: 'in' });
        this.lastZoom = now;
        this.pinchStart = null;
      } else if (now - this.pinchEnd > t.zoomWindowMs) {
        this.pinchStart = null;
      }
    }

    // fist held = back / zoom out
    if (pose === 'fist') {
      if (this.fistStart == null) this.fistStart = now;
      if (!this.fistFired && now - this.fistStart >= t.fistHoldMs) { ev.push({ type: 'back' }); this.fistFired = true; }
    } else { this.fistStart = null; this.fistFired = false; }

    // swipe: fast travel of the open palm, horizontal or vertical.
    // speed is in frame-widths per second so a faster flick flows further.
    if (pose === 'open' || pose === 'other') {
      this.trail.push({ x: hand.palm.x, y: hand.palm.y, t: now });
      while (this.trail.length && now - this.trail[0].t > t.swipeWindowMs) this.trail.shift();
      const first = this.trail[0];
      const dx = hand.palm.x - first.x, dy = hand.palm.y - first.y, ax = Math.abs(dx), ay = Math.abs(dy);
      const ready = now - this.lastSwipe > t.swipeCooldownMs && now - this.lastZoom > 400 && now > first.t;
      const speed = (Math.max(ax, ay) / (now - first.t)) * 1000;
      if (ready && ax > t.swipeDistance && ay < ax * 0.7) {
        ev.push({ type: 'swipe', dir: dx > 0 ? 'right' : 'left', speed });
        this.lastSwipe = now; this.trail = [];
      } else if (ready && ay > t.swipeDistance * 0.85 && ax < ay * 0.7) {
        ev.push({ type: 'swipe', dir: dy > 0 ? 'down' : 'up', speed });
        this.lastSwipe = now; this.trail = [];
      }
    } else this.trail = [];
    return ev;
  }
}

// Fires once a pointer has rested on the same target for `ms`.
export class Dwell {
  constructor(ms = 1000, radius = 0.04) { this.ms = ms; this.radius = radius; this.clear(); }
  clear() { this.target = null; this.anchor = null; this.since = 0; this.fired = false; }
  update(target, pos, now) {
    if (target == null || !pos) { this.clear(); return { progress: 0, fired: false }; }
    const moved = this.anchor && Math.hypot(pos.x - this.anchor.x, pos.y - this.anchor.y) > this.radius;
    if (target !== this.target || moved || !this.anchor) {
      this.target = target; this.anchor = { ...pos }; this.since = now; this.fired = false;
    }
    const progress = Math.min(1, (now - this.since) / this.ms);
    if (progress >= 1 && !this.fired) { this.fired = true; return { progress, fired: true }; }
    return { progress: this.fired ? 0 : progress, fired: false };
  }
}

// Map the comfortable central part of the camera frame to the full screen.
export function toScreen(p, margin = 0.18) {
  const k = (v) => Math.min(1, Math.max(0, (v - margin) / (1 - 2 * margin)));
  return { x: k(p.x), y: k(p.y) };
}
