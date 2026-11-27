import test from 'node:test';
import assert from 'node:assert/strict';
import { takeBatch, isImageFile, UPLOAD_LIMIT, filesFromDirectoryInput } from '../src/library.js';

const f = (name, type = '') => ({ name, type, lastModified: 1, size: 1 });

test('upload limit is 10 per batch', () => {
  const files = Array.from({ length: 14 }, (_, i) => f(`p${i}.jpg`, 'image/jpeg'));
  const { accepted, overflow, skipped } = takeBatch(files);
  assert.equal(UPLOAD_LIMIT, 10);
  assert.equal(accepted.length, 10);
  assert.equal(overflow.length, 4);
  assert.equal(skipped, 0);
  assert.equal(accepted[0].name, 'p0.jpg');
});

test('non-images are skipped before counting', () => {
  const { accepted, skipped } = takeBatch([f('a.txt', 'text/plain'), f('b.PNG'), f('c.heic'), f('d.webp')]);
  assert.deepEqual(accepted.map((x) => x.name), ['b.PNG', 'd.webp']);
  assert.equal(skipped, 2);
  assert.equal(isImageFile(f('x', 'image/avif')), true);
});

test('directory input fallback keeps folder name and order by date', () => {
  const list = [
    { ...f('b.jpg'), webkitRelativePath: 'Trip/b.jpg', lastModified: 5 },
    { ...f('a.jpg'), webkitRelativePath: 'Trip/a.jpg', lastModified: 2 },
    { ...f('n.md'), webkitRelativePath: 'Trip/n.md' },
  ];
  const out = filesFromDirectoryInput(list);
  assert.deepEqual(out.map((x) => x.name), ['Trip/a.jpg', 'Trip/b.jpg']);
  assert.equal(out[0].folder, 'Trip');
});
