// Dominant colours of an image from its RGBA pixels (a small downscale is plenty).
// Returns two distinct colours as [r, g, b], most characteristic first.
export function dominantColors(data) {
  const buckets = new Map();
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    if (data[i + 3] < 128) continue;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const sat = max ? (max - min) / max : 0;
    let w = 1 + sat * 3;
    if (max < 28 || min > 235) w *= 0.25; // near black / white say little about mood
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const o = buckets.get(key) || { w: 0, r: 0, g: 0, b: 0 };
    o.w += w; o.r += r * w; o.g += g * w; o.b += b * w;
    buckets.set(key, o);
  }
  const list = [...buckets.values()].sort((a, b) => b.w - a.w).map((o) => [o.r / o.w, o.g / o.w, o.b / o.w].map(Math.round));
  if (!list.length) return [[40, 40, 48], [10, 10, 14]];
  const a = list[0];
  const b = list.find((c) => Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]) > 70) || a.map((v) => Math.round(v * 0.35));
  return [a, b];
}
