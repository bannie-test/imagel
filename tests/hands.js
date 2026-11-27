// Synthetic hands in image space (y down), centred at (cx, cy).
const base = {
  0: [0, 0], 1: [-0.35, -0.2], 2: [-0.6, -0.4], 3: [-0.8, -0.6], 4: [-0.95, -0.8],
  5: [-0.3, -1], 6: [-0.33, -1.4], 7: [-0.35, -1.65], 8: [-0.37, -1.9],
  9: [0, -1.05], 10: [0, -1.5], 11: [0, -1.75], 12: [0, -2.0],
  13: [0.25, -1], 14: [0.28, -1.4], 15: [0.29, -1.62], 16: [0.3, -1.85],
  17: [0.48, -0.9], 18: [0.53, -1.2], 19: [0.57, -1.38], 20: [0.6, -1.55],
};
const curl = (p, mcp, pip, dip, tip) => {
  const [mx, my] = p[mcp];
  p[pip] = [mx, my - 0.3]; p[dip] = [mx, my - 0.15]; p[tip] = [mx, my + 0.1];
};
export function hand(pose = 'open', cx = 0.5, cy = 0.6, s = 0.12) {
  const p = structuredClone(base);
  if (pose === 'point' || pose === 'fist') {
    curl(p, 9, 10, 11, 12); curl(p, 13, 14, 15, 16); curl(p, 17, 18, 19, 20);
    p[4] = [-0.2, -0.9];
    if (pose === 'fist') curl(p, 5, 6, 7, 8);
  }
  if (pose === 'pinch') { // all five fingertips bunched together
    const c = [-0.05, -1.62];
    [4, 8, 12, 16, 20].forEach((i, k) => { p[i] = [c[0] + Math.cos(k) * 0.08, c[1] + Math.sin(k) * 0.08]; });
  }
  return Array.from({ length: 21 }, (_, i) => ({ x: cx + p[i][0] * s, y: cy + p[i][1] * s, z: 0 }));
}
