// "Nguồn ảnh" panel: connect Drive / Facebook / Instagram / links / folder, and manage the PIN.
import * as vault from './vault.js';
import * as login from './sources/login.js';
import { facebookMe, facebookAlbums, instagramMe, classifyInput } from './sources/clients.js';
import { config } from './config.js';
import { validPin } from './pin.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

export function initSourcesUI(api) {
  const dlg = $('sources');
  $('btn-sources').onclick = () => { render(); syncPin(); dlg.showModal(); };

  // tabs
  const tabs = [...dlg.querySelectorAll('[role=tab]')];
  const show = (name) => {
    tabs.forEach((t) => t.setAttribute('aria-selected', String(t.dataset.tab === name)));
    dlg.querySelectorAll('.tab').forEach((p) => { p.hidden = p.dataset.tab !== name; });
  };
  tabs.forEach((t) => { t.onclick = () => show(t.dataset.tab); });

  // busy wrapper: disables the button, reports errors in a toast
  const busy = (btn, fn) => async (e) => {
    e?.preventDefault?.();
    if (btn.disabled) return;
    btn.disabled = true;
    try { await fn(); } catch (err) { api.toast(err.message || String(err), 5000); } finally { btn.disabled = false; }
  };

  // local
  $('btn-upload2').onclick = () => { dlg.close(); $('file-upload').click(); };
  $('btn-folder').onclick = () => { dlg.close(); api.pickFolder(); };

  // Google Drive
  const gStatus = () => {
    $('google-login').hidden = !login.googleConfigured();
    $('google-status').textContent = !login.googleConfigured() ? 'Chưa cấu hình đăng nhập Google (xem docs/KET-NOI.md).' : login.googleToken() ? 'Đã đăng nhập Google · chỉ đọc' : '';
    $('google-login').textContent = login.googleToken() ? 'Đăng xuất Google' : 'Đăng nhập Google';
  };
  gStatus();
  $('google-login').onclick = busy($('google-login'), async () => {
    if (login.googleToken()) { login.googleSignOut(); gStatus(); return; }
    await login.googleSignIn(); gStatus();
    await api.retry('needs-login');
  });
  $('drive-go').onclick = busy($('drive-go'), async () => {
    const { drive } = classifyInput($('drive-url').value);
    if (!drive.length) throw new Error('Link chưa đúng dạng Google Drive.');
    const d = drive[0];
    const conn = { type: 'drive', id: d.id, auth: login.googleToken() ? 'google' : 'key' };
    try { await api.connect(conn); $('drive-url').value = ''; }
    catch (e) {
      if (e.kind === 'needs-login' && login.googleConfigured()) throw new Error(e.message + ' Bấm “Đăng nhập Google” rồi thử lại.');
      throw e;
    }
  });

  // Facebook
  const fbAlbums = async (token) => {
    const me = await facebookMe(token, { version: config.graphVersion });
    await vault.set('facebookToken', token);
    $('fb-status').textContent = `Đã kết nối: ${me.name}`;
    const albums = await facebookAlbums(token, { version: config.graphVersion });
    const ul = $('fb-albums'); ul.replaceChildren();
    if (!albums.length) ul.append(el('li', { className: 'hint', textContent: 'Không thấy album nào. Token có quyền user_photos chưa?' }));
    for (const a of albums) {
      const b = el('button', { className: 'btn', type: 'button' }, el('span', { textContent: a.name }), el('span', { className: 'dim', textContent: a.count != null ? ` · ${a.count}` : '' }));
      b.onclick = busy(b, () => api.connect({ type: 'facebook', id: a.id, name: a.name }));
      ul.append(el('li', {}, b));
    }
  };
  $('fb-login').hidden = !login.facebookConfigured();
  if (!login.facebookConfigured()) $('fb-status').textContent = 'Chưa cấu hình App ID Facebook, hãy dùng access token.';
  $('fb-login').onclick = busy($('fb-login'), async () => fbAlbums(await login.facebookLogin()));
  $('fb-token-go').onclick = busy($('fb-token-go'), async () => {
    const t = $('fb-token').value.trim(); if (!t) throw new Error('Chưa dán token.');
    await fbAlbums(t); $('fb-token').value = '';
  });

  // Instagram
  $('ig-go').onclick = busy($('ig-go'), async () => {
    const t = $('ig-token').value.trim(); if (!t) throw new Error('Chưa dán token.');
    const me = await instagramMe(t, { version: config.graphVersion });
    await vault.set('instagramToken', t);
    $('ig-token').value = '';
    await api.connect({ type: 'instagram', id: String(me.user_id || me.id || me.username), name: me.username });
  });

  // links
  $('links-go').onclick = busy($('links-go'), async () => {
    const { drive, links } = classifyInput($('links-text').value);
    if (!drive.length && !links.length) throw new Error('Không thấy link http(s) nào.');
    for (const d of drive) await api.connect({ type: 'drive', id: d.id, auth: login.googleToken() ? 'google' : 'key' });
    if (links.length) await api.connect({ type: 'links', id: 'links-' + Date.now().toString(36), urls: links, name: links.length === 1 ? new URL(links[0]).hostname : `${links.length} link ảnh` });
    $('links-text').value = '';
  });

  // PIN
  const syncPin = () => {
    const on = vault.hasPin();
    $('pin-manage').hidden = !on;
    $('pin-old').hidden = $('pin-old-label').hidden = !on;
    $('pin-set-btn').textContent = on ? 'Đổi PIN' : 'Đặt PIN';
    $('autolock').value = String(vault.get('autoLock') ?? 5);
    $('btn-lock').hidden = !on;
  };
  syncPin();
  $('pin-set').onsubmit = busy($('pin-set-btn'), async () => {
    const a = $('pin-new').value, b = $('pin-new2').value;
    if (!validPin(a)) throw new Error('PIN phải gồm 4 đến 8 chữ số.');
    if (a !== b) throw new Error('Hai lần nhập PIN không khớp.');
    const had = vault.hasPin();
    await vault.setPin(a, $('pin-old').value);
    if (!had && vault.get('autoLock') == null) await vault.set('autoLock', 5);
    ['pin-new', 'pin-new2', 'pin-old'].forEach((id) => { $(id).value = ''; });
    syncPin(); api.onPin();
    api.toast(had ? 'Đã đổi PIN.' : 'Đã đặt PIN. Token và danh sách nguồn giờ được mã hoá.');
  });
  $('autolock').onchange = async () => { await vault.set('autoLock', +$('autolock').value); api.onPin(); };
  $('pin-lock-now').onclick = () => { dlg.close(); api.lockNow(); };
  $('pin-remove').onclick = busy($('pin-remove'), async () => {
    const old = $('pin-old').value;
    if (!old) { $('pin-old').focus(); throw new Error('Nhập PIN hiện tại vào ô “PIN hiện tại” để bỏ PIN.'); }
    await vault.removePin(old); $('pin-old').value = '';
    syncPin(); api.onPin(); api.toast('Đã bỏ PIN.');
  });

  // connected list
  function render() {
    const ul = $('conn-list'); ul.replaceChildren();
    const rows = api.rows();
    if (!rows.length) ul.append(el('li', { className: 'empty', textContent: 'Chưa có nguồn nào. Đang hiện ảnh mẫu.' }));
    for (const r of rows) {
      const info = el('span', {}, el('span', { textContent: r.label }), el('span', { className: r.error ? 'warn' : 'dim', textContent: r.error ? ` · ${r.error}` : ` · ${r.count} ảnh` }));
      const acts = el('span', { className: 'actions-inline' });
      if (r.fix) { const f = el('button', { className: 'btn', type: 'button', textContent: r.fix.label }); f.onclick = busy(f, async () => { await r.fix.run(show); render(); }); acts.append(f); }
      if (r.remove) { const x = el('button', { className: 'btn', type: 'button', textContent: 'Gỡ', ariaLabel: 'Gỡ ' + r.label }); x.onclick = busy(x, async () => { await r.remove(); render(); }); acts.append(x); }
      ul.append(el('li', {}, info, acts));
    }
    $('src-count').textContent = rows.length ? `· ${rows.length}` : '';
    gStatus();
  }
  return { render, syncPin, open: (tab) => { render(); syncPin(); if (tab) show(tab); dlg.showModal(); } };
}
