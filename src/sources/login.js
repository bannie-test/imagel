// Browser sign-in. Google: Identity Services token client (read-only Drive scope, token kept in memory).
// Facebook: JS SDK login asking for user_photos.
import { config } from '../config.js';

const scripts = new Map();
function loadScript(src) {
  if (!scripts.has(src)) scripts.set(src, new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = src; s.async = true;
    s.onload = res; s.onerror = () => { scripts.delete(src); rej(new Error('Không tải được ' + new URL(src).hostname)); };
    document.head.appendChild(s);
  }));
  return scripts.get(src);
}

let gToken = null, gExpires = 0;
export const googleConfigured = () => !!config.googleClientId;
export const googleToken = () => (Date.now() < gExpires ? gToken : null);
export async function googleSignIn() {
  await loadScript('https://accounts.google.com/gsi/client');
  return new Promise((res, rej) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: config.googleClientId,
      scope: 'https://www.googleapis.com/auth/drive.readonly',
      callback: (r) => {
        if (r.error) return rej(new Error(r.error_description || r.error));
        gToken = r.access_token; gExpires = Date.now() + (r.expires_in - 60) * 1000; res(gToken);
      },
      error_callback: (e) => rej(new Error(e.type === 'popup_closed' ? 'Bạn đã đóng cửa sổ đăng nhập Google.' : e.message || e.type)),
    });
    client.requestAccessToken();
  });
}
export function googleSignOut() {
  if (gToken) try { window.google?.accounts.oauth2.revoke(gToken); } catch {}
  gToken = null; gExpires = 0;
}

export const facebookConfigured = () => !!config.facebookAppId;
export async function facebookLogin() {
  await loadScript('https://connect.facebook.net/en_US/sdk.js');
  window.FB.init({ appId: config.facebookAppId, version: config.graphVersion, cookie: false, xfbml: false });
  return new Promise((res, rej) => window.FB.login((r) => (r.authResponse ? res(r.authResponse.accessToken) : rej(new Error('Bạn đã huỷ đăng nhập Facebook.'))), { scope: 'user_photos' }));
}
