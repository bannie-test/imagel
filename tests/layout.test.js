import test from 'node:test';
import assert from 'node:assert/strict';
import { layout, MIN_NODES } from '../src/scene.js';

test('small albums are padded with echoes, big ones are not', () => {
  const a = layout(10);
  assert.equal(a.length, MIN_NODES);
  assert.equal(a.filter((x) => !x.echo).length, 10);
  assert.equal(layout(300).length, 300);
  assert.equal(layout(0).length, 0);
});

test('real photos are spread over the whole sphere, not a band', () => {
  const real = layout(40).filter((x) => !x.echo);
  const up = real.filter((x) => x.lat > 0.25).length, down = real.filter((x) => x.lat < -0.25).length;
  assert.ok(up >= 8 && down >= 8, `up ${up} down ${down}`);
  const quadrants = new Set(real.map((x) => Math.floor((((x.lon % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) / (Math.PI / 2))));
  assert.equal(quadrants.size, 4);
});
