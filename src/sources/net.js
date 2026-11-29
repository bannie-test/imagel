export class SourceError extends Error {
  constructor(kind, message) { super(message); this.kind = kind; }
}

// JSON GET with readable errors. Graph-style { error: { message, code } } bodies are surfaced.
export async function getJSON(url, init = {}, f = fetch) {
  let r;
  try { r = await f(url, init); } catch { throw new SourceError('network', 'Không kết nối được máy chủ (mất mạng hoặc bị chặn).'); }
  let body = null;
  try { body = await r.json(); } catch {}
  if (!r.ok || body?.error) {
    const msg = body?.error?.message || `HTTP ${r.status}`;
    const auth = r.status === 401 || r.status === 403 || body?.error?.code === 190 || body?.error?.type === 'OAuthException';
    throw new SourceError(r.status === 404 ? 'notfound' : auth ? 'auth' : 'http', msg);
  }
  return body;
}

export async function getImage(url, init = {}, f = fetch) {
  let r;
  try { r = await f(url, init); } catch { throw new SourceError('cors', 'Máy chủ không cho trình duyệt đọc ảnh này (CORS) hoặc mất mạng.'); }
  if (r.status === 401 || r.status === 403) throw new SourceError('auth', 'Không có quyền đọc ảnh.');
  if (!r.ok) throw new SourceError('http', `HTTP ${r.status}`);
  const b = await r.blob();
  if (b.type && !/^image\//.test(b.type) && b.type !== 'application/octet-stream' && b.type !== 'binary/octet-stream') throw new SourceError('type', 'Không phải tệp ảnh.');
  return b;
}

// Download every entry's image up front (online tokens and links can expire), 4 at a time.
// Entries that fail are dropped and counted.
export async function prefetch(entries, f = fetch) {
  const out = new Array(entries.length), errors = [];
  let i = 0;
  const worker = async () => {
    while (i < entries.length) {
      const k = i++, e = entries[k];
      try { const blob = await getImage(e.url, e.init || {}, f); out[k] = { ...e, size: blob.size, getBlob: async () => blob }; }
      catch (err) { errors.push({ name: e.name, kind: err.kind, message: err.message }); }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return { items: out.filter(Boolean).map(({ url, init, ...rest }) => rest), errors };
}
