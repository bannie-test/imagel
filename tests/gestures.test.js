import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeHand, GestureRecognizer, Dwell, toScreen } from '../src/gestures.js';
import { hand } from './hands.js';

test('poses are classified', () => {
  for (const pose of ['open', 'point', 'pinch', 'fist']) assert.equal(analyzeHand(hand(pose)).pose, pose, pose);
  assert.equal(analyzeHand(null), null);
});

const run = (frames, rec = new GestureRecognizer()) => {
  const out = [];
  frames.forEach(([pose, x, ms, y]) => out.push(...rec.update(pose ? analyzeHand(hand(pose, x, y)) : null, ms)));
  return out;
};

test('open hand moving right then left gives swipes', () => {
  const frames = [];
  for (let i = 0; i <= 10; i++) frames.push(['open', 0.3 + i * 0.03, i * 33]);
  for (let i = 0; i <= 10; i++) frames.push(['open', 0.6 - i * 0.03, 1000 + i * 33]);
  assert.deepEqual(run(frames).map((e) => e.dir), ['right', 'left']);
  assert.ok(run(frames).every((e) => e.type === 'swipe' && e.speed > 0));
});

test('slow drift is not a swipe', () => {
  const frames = [];
  for (let i = 0; i <= 60; i++) frames.push(['open', 0.3 + i * 0.004, i * 33]);
  assert.deepEqual(run(frames), []);
});

test('pointing finger movement never swipes', () => {
  const frames = [];
  for (let i = 0; i <= 10; i++) frames.push(['point', 0.3 + i * 0.04, i * 33]);
  assert.deepEqual(run(frames), []);
});

test('pinch then open = zoom in, no swipe', () => {
  const ev = run([['open', 0.5, 0], ['pinch', 0.5, 100], ['pinch', 0.5, 250], ['open', 0.5, 450], ['open', 0.5, 500]]);
  assert.deepEqual(ev, [{ type: 'zoom', dir: 'in' }]);
});

test('pinch held too long before opening does not zoom', () => {
  assert.deepEqual(run([['pinch', 0.5, 0], ['pinch', 0.5, 100], [null, 0, 1500], ['open', 0.5, 1600]]), []);
});

test('fist held fires back once', () => {
  const frames = [];
  for (let i = 0; i <= 40; i++) frames.push(['fist', 0.5, i * 33]);
  assert.deepEqual(run(frames), [{ type: 'back' }]);
});

test('dwell fires after resting on target', () => {
  const d = new Dwell(1000, 0.04);
  assert.equal(d.update('a', { x: 0.5, y: 0.5 }, 0).fired, false);
  assert.equal(d.update('a', { x: 0.51, y: 0.5 }, 600).progress.toFixed(1), '0.6');
  assert.equal(d.update('a', { x: 0.5, y: 0.51 }, 1000).fired, true);
  assert.equal(d.update('a', { x: 0.5, y: 0.51 }, 1100).fired, false, 'fires once');
  d.update('b', { x: 0.5, y: 0.5 }, 1200);
  assert.equal(d.update('b', { x: 0.7, y: 0.5 }, 2300).fired, false, 'moving restarts');
});

test('toScreen clamps the comfortable zone', () => {
  assert.deepEqual(toScreen({ x: 0.5, y: 0.18 }), { x: 0.5, y: 0 });
  assert.deepEqual(toScreen({ x: 0, y: 1 }), { x: 0, y: 1 });
});

test('vertical swipes up and down', () => {
  const frames = [];
  for (let i = 0; i <= 8; i++) frames.push(['open', 0.5, i * 33, 0.7 - i * 0.03]);
  for (let i = 0; i <= 8; i++) frames.push(['open', 0.5, 1000 + i * 33, 0.45 + i * 0.03]);
  assert.deepEqual(run(frames).map((e) => e.dir), ['up', 'down']);
});

test('a faster flick reports a higher speed', () => {
  const flick = (step) => run(Array.from({ length: 12 }, (_, i) => ['open', 0.3 + i * step, i * 33]))[0].speed;
  const slow = flick(0.025), fast = flick(0.07);
  assert.ok(fast > slow * 1.8, `${slow} vs ${fast}`);
});
