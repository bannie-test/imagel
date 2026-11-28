import test from 'node:test';
import assert from 'node:assert/strict';
import { dominantColors } from '../src/colors.js';

const img = (parts) => { // parts: [[r,g,b], count]
  const out = []; for (const [c, n] of parts) for (let i = 0; i < n; i++) out.push(...c, 255);
  return new Uint8ClampedArray(out);
};

test('picks the main colour, then a clearly different one', () => {
  const [a, b] = dominantColors(img([[[200, 60, 40], 600], [[30, 70, 160], 300], [[0, 0, 0], 900]]));
  assert.deepEqual(a, [200, 60, 40]);
  assert.deepEqual(b, [30, 70, 160]);
});

test('black backgrounds do not win over a smaller vivid subject', () => {
  const [a] = dominantColors(img([[[5, 5, 5], 1000], [[240, 180, 30], 400]]));
  assert.deepEqual(a, [240, 180, 30]);
});

test('single colour image still returns two colours', () => {
  const [a, b] = dominantColors(img([[[100, 120, 140], 50]]));
  assert.deepEqual(a, [100, 120, 140]);
  assert.ok(b[2] < a[2]);
});
