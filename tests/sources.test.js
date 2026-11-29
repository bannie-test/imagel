import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDriveLink, parseLinks, readManifest, pickImage, flattenInstagram, nameFromUrl } from '../src/sources/parse.js';

const ID = '1AbCdEfGhIjKlMnOpQrStUvWxYz012345';
test('drive links', () => {
  assert.deepEqual(parseDriveLink(`https://drive.google.com/drive/folders/${ID}?usp=sharing`), { kind: 'folder', id: ID });
  assert.deepEqual(parseDriveLink(`https://drive.google.com/drive/u/1/folders/${ID}`), { kind: 'folder', id: ID });
  assert.deepEqual(parseDriveLink(`https://drive.google.com/file/d/${ID}/view`), { kind: 'file', id: ID });
  assert.deepEqual(parseDriveLink(`https://drive.google.com/open?id=${ID}`), { kind: 'unknown', id: ID });
  assert.deepEqual(parseDriveLink(ID), { kind: 'folder', id: ID });
  assert.equal(parseDriveLink('https://example.com/a.jpg'), null);
});

test('link lists', () => {
  assert.deepEqual(parseLinks('a https://x.io/1.jpg, https://x.io/2.png\nhttps://x.io/1.jpg (https://y.io/3.webp).'),
    ['https://x.io/1.jpg', 'https://x.io/2.png', 'https://y.io/3.webp']);
  assert.deepEqual(parseLinks('ftp://no javascript:alert(1)'), []);
});

test('manifest shapes', () => {
  assert.deepEqual(readManifest(['https://a.io/p/m%C3%A8o.jpg', 'nope']), [{ url: 'https://a.io/p/m%C3%A8o.jpg', name: 'mèo.jpg', date: null }]);
  const [x] = readManifest({ photos: [{ url: 'https://a.io/1.jpg', name: 'Hội An', date: '2020-05-01' }] });
  assert.equal(x.name, 'Hội An'); assert.equal(x.date, Date.UTC(2020, 4, 1));
  assert.equal(nameFromUrl('https://a.io/'), 'a.io');
});

test('facebook picks the largest rendition within the cap', () => {
  const imgs = [{ width: 4000, height: 3000, source: 'xl' }, { width: 1440, height: 1080, source: 'l' }, { width: 320, height: 240, source: 's' }];
  assert.equal(pickImage(imgs), 'l');
  assert.equal(pickImage([{ width: 5000, height: 10, source: 'only' }]), 'only');
});

test('instagram carousels expand, videos skipped, limit applied', () => {
  const media = [
    { id: '1', media_type: 'IMAGE', media_url: 'u1', timestamp: 't1' },
    { id: '2', media_type: 'VIDEO', media_url: 'v' },
    { id: '3', media_type: 'CAROUSEL_ALBUM', caption: 'trip', timestamp: 't3', children: { data: [{ id: '3a', media_type: 'IMAGE', media_url: 'u3a' }, { id: '3b', media_type: 'VIDEO', media_url: 'v' }, { id: '3c', media_type: 'IMAGE', media_url: 'u3c' }] } },
  ];
  assert.deepEqual(flattenInstagram(media, 20).map((x) => x.id), ['1', '3a', '3c']);
  assert.equal(flattenInstagram(media, 2).length, 2);
  assert.equal(flattenInstagram(media, 20)[1].caption, 'trip');
});
