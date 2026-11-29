// Photo sources: uploads (kept in IndexedDB) and a connected folder
// (File System Access handle kept in IndexedDB; files are read live).

export const UPLOAD_LIMIT = 10;
export const FOLDER_LIMIT = 150;
const EXT = /\.(jpe?g|png|webp|gif|avif|bmp)$/i;

export const isImageFile = (f) => !!f && (EXT.test(f.name || '') || /^image\/(jpeg|png|webp|gif|avif|bmp)$/.test(f.type || ''));

// Split a selection into what one upload may take and what is left out.
export function takeBatch(files, limit = UPLOAD_LIMIT) {
  const images = [...files].filter(isImageFile);
  return { accepted: images.slice(0, limit), overflow: images.slice(limit), skipped: files.length - images.length };
}

// ---- IndexedDB -----------------------------------------------------------
let dbp;
function db() {
  dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open('imagel', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('photos', { keyPath: 'id' });
      r.result.createObjectStore('meta');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function tx(store, mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const out = fn(t.objectStore(store));
    t.oncomplete = () => res(out instanceof IDBRequest ? out.result : out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}

export async function loadUploads() {
  try {
    const rows = await tx('photos', 'readonly', (s) => s.getAll());
    return rows.sort((a, b) => a.addedAt - b.addedAt).map((r) => ({
      id: r.id, name: r.name, lastModified: r.lastModified, size: r.blob.size, source: 'upload', getBlob: async () => r.blob,
    }));
  } catch { return []; }
}

export async function saveUploads(files) {
  const now = Date.now();
  const rows = files.map((f, i) => ({
    id: 'u-' + now.toString(36) + '-' + i + '-' + Math.random().toString(36).slice(2, 7),
    name: f.name, lastModified: f.lastModified || now, addedAt: now + i, blob: f,
  }));
  await tx('photos', 'readwrite', (s) => rows.forEach((r) => s.put(r)));
  return rows.map((r) => ({ id: r.id, name: r.name, lastModified: r.lastModified, size: r.blob.size, source: 'upload', getBlob: async () => r.blob }));
}

export const deleteUpload = (id) => tx('photos', 'readwrite', (s) => s.delete(id));

// ---- Folder ----------------------------------------------------------------
export const canPickFolder = () => typeof window !== 'undefined' && 'showDirectoryPicker' in window;

async function collect(dir, out, depth = 0, path = '') {
  for await (const entry of dir.values()) {
    if (out.length >= FOLDER_LIMIT) return;
    if (entry.kind === 'file' && isImageFile(entry)) out.push({ entry, path: path + entry.name });
    else if (entry.kind === 'directory' && depth < 2 && !entry.name.startsWith('.')) await collect(entry, out, depth + 1, path + entry.name + '/');
  }
}

export async function readFolder(handle) {
  const found = [];
  await collect(handle, found);
  const items = await Promise.all(found.map(async ({ entry, path }) => {
    const file = await entry.getFile();
    return { id: 'f-' + path, name: path, lastModified: file.lastModified, size: file.size, source: 'folder', folder: handle.name, getBlob: () => entry.getFile() };
  }));
  return items.sort((a, b) => a.lastModified - b.lastModified);
}

export async function pickFolder() {
  const handle = await window.showDirectoryPicker({ id: 'imagel', mode: 'read' });
  try { await tx('meta', 'readwrite', (s) => s.put(handle, 'folder')); } catch {}
  return handle;
}

export async function savedFolder() {
  try { return (await tx('meta', 'readonly', (s) => s.get('folder'))) || null; } catch { return null; }
}
export const forgetFolder = () => tx('meta', 'readwrite', (s) => s.delete('folder')).catch(() => {});

// Fallback for browsers without the picker: <input webkitdirectory>. Not persisted.
export function filesFromDirectoryInput(fileList) {
  const imgs = [...fileList].filter(isImageFile).slice(0, FOLDER_LIMIT);
  const folder = imgs[0]?.webkitRelativePath?.split('/')[0] || 'folder';
  return imgs.map((f) => ({ id: 'f-' + (f.webkitRelativePath || f.name), name: f.webkitRelativePath || f.name, lastModified: f.lastModified, size: f.size, source: 'folder', folder, getBlob: async () => f }))
    .sort((a, b) => a.lastModified - b.lastModified);
}

// ---- small key/value store for app settings ----------------------------------
export const metaGet = (k) => tx('meta', 'readonly', (s) => s.get(k)).catch(() => undefined);
export const metaPut = (k, v) => tx('meta', 'readwrite', (s) => s.put(v, k));
export const metaDel = (k) => tx('meta', 'readwrite', (s) => s.delete(k));
