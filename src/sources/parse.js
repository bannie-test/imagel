// Pure helpers for online sources (tested in Node).

// Google Drive links → { kind: 'folder' | 'file', id } or null.
export function parseDriveLink(input) {
  const s = String(input || '').trim();
  let m = s.match(/drive\.google\.com\/(?:drive\/(?:u\/\d+\/)?(?:mobile\/)?folders|embeddedfolderview\?id=)\/?([\w-]{10,})/);
  if (m) return { kind: 'folder', id: m[1] };
  m = s.match(/drive\.google\.com\/file\/d\/([\w-]{10,})/) || s.match(/docs\.google\.com\/\w+\/d\/([\w-]{10,})/);
  if (m) return { kind: 'file', id: m[1] };
  m = s.match(/drive\.google\.com\/(?:open|uc)\?(?:.*&)?id=([\w-]{10,})/);
  if (m) return { kind: 'unknown', id: m[1] };
  if (/^[\w-]{25,}$/.test(s)) return { kind: 'folder', id: s };
  return null;
}

// Free text → unique http(s) URLs, in order.
export function parseLinks(text) {
  const found = String(text || '').match(/https?:\/\/[^\s,;"'<>]+/g) || [];
  return [...new Set(found.map((u) => u.replace(/[).\]]+$/, '')))];
}

// A JSON manifest may be ["url", ...] or [{ url, name?, date? }, ...] or { photos: [...] }.
export function readManifest(json) {
  const arr = Array.isArray(json) ? json : Array.isArray(json?.photos) ? json.photos : [];
  return arr.map((x) => (typeof x === 'string' ? { url: x } : x))
    .filter((x) => x && /^https?:\/\//.test(x.url))
    .map((x) => ({ url: x.url, name: x.name || nameFromUrl(x.url), date: x.date ? Date.parse(x.date) || null : null }));
}

export function nameFromUrl(u) {
  try { const p = decodeURIComponent(new URL(u).pathname.split('/').filter(Boolean).pop() || ''); return p || new URL(u).hostname; }
  catch { return u; }
}

// Short stable id for a URL.
export function hashId(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}

// Facebook photo: pick the largest rendition not wider than `max`.
export function pickImage(images, max = 2048) {
  if (!images?.length) return null;
  const sorted = [...images].sort((a, b) => b.width - a.width);
  return (sorted.find((i) => Math.max(i.width, i.height) <= max) || sorted[sorted.length - 1]).source;
}

// Instagram media list → image entries, carousels expanded, videos skipped.
export function flattenInstagram(media, limit) {
  const out = [];
  for (const m of media || []) {
    const parts = m.media_type === 'CAROUSEL_ALBUM' ? (m.children?.data || []).map((c, i) => ({ ...c, id: c.id || `${m.id}-${i}`, caption: m.caption, timestamp: m.timestamp })) : [m];
    for (const p of parts) {
      if (p.media_type !== 'IMAGE' || !p.media_url) continue;
      out.push({ id: p.id, url: p.media_url, caption: p.caption || '', timestamp: p.timestamp });
      if (out.length >= limit) return out;
    }
  }
  return out;
}
