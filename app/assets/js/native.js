// Phone-only features for the Safe Anchor iPhone and Android apps (Capacitor).
// On the website none of this runs, and the app uses the browser's own features instead.

const C = typeof window !== 'undefined' ? window.Capacitor : null;
export const isNative = !!(C && typeof C.isNativePlatform === 'function' && C.isNativePlatform());

// Links sent to parents must open the website, never the app's internal address.
export const LINK_BASE = isNative ? 'https://safeanchor.app' : (typeof location !== 'undefined' ? location.origin : '');

const cache = {};
function plugin(name) {
  if (!isNative) return null;
  if (cache[name]) return cache[name];
  try {
    cache[name] = typeof C.registerPlugin === 'function' ? C.registerPlugin(name) : (C.Plugins && C.Plugins[name]) || null;
  } catch { cache[name] = null; }
  return cache[name];
}

// Location through the phone's own permission prompt. Returns undefined on the website so the caller uses the browser.
export async function nativeLocate(timeout = 9000) {
  const G = plugin('Geolocation');
  if (!G) return undefined;
  try {
    let perm = await G.checkPermissions();
    if (perm.location !== 'granted') perm = await G.requestPermissions({ permissions: ['location'] });
    if (perm.location !== 'granted') return null;
    const p = await G.getCurrentPosition({ enableHighAccuracy: true, timeout, maximumAge: 30000 });
    return { lat: p.coords.latitude, lon: p.coords.longitude, acc: Math.round(p.coords.accuracy || 0), ts: Date.now() };
  } catch { return null; }
}

// A tap the person can feel. Returns false on the website.
export function haptic(kind = 'medium') {
  const H = plugin('Haptics');
  if (!H) return false;
  try {
    if (kind === 'success') H.notification({ type: 'SUCCESS' });
    else H.impact({ style: kind === 'heavy' ? 'HEAVY' : 'MEDIUM' });
  } catch { /* not supported */ }
  return true;
}

// Check-in timer: the phone shows a notification when time is up, even if the app is closed.
const TIMER_ID = 4101;
let listening = false;
export async function scheduleTimerNotice(endTs, title, body) {
  const N = plugin('LocalNotifications');
  if (!N) return false;
  try {
    let perm = await N.checkPermissions();
    if (perm.display !== 'granted') perm = await N.requestPermissions();
    if (perm.display !== 'granted') return false;
    try { await N.cancel({ notifications: [{ id: TIMER_ID }] }); } catch { /* nothing scheduled */ }
    await N.schedule({ notifications: [{ id: TIMER_ID, title, body, schedule: { at: new Date(endTs), allowWhileIdle: true }, extra: { route: '#/timer' } }] });
    if (!listening) {
      listening = true;
      N.addListener('localNotificationActionPerformed', () => { location.hash = '#/timer'; });
    }
    return true;
  } catch { return false; }
}
export async function cancelTimerNotice() {
  const N = plugin('LocalNotifications');
  if (!N) return;
  try { await N.cancel({ notifications: [{ id: TIMER_ID }] }); } catch { /* nothing scheduled */ }
}

// Long-press shortcuts on the app icon open safeanchor://alert (or come, out, timer).
const SHORTCUT_ROUTES = new Set(['alert', 'come', 'out', 'timer']);
export function listenForShortcuts(go) {
  const A = plugin('App');
  if (!A) return;
  const handle = (url) => {
    const m = /^safeanchor:\/\/([a-z]+)/.exec(String(url || ''));
    if (m && SHORTCUT_ROUTES.has(m[1])) go('#/' + m[1]);
  };
  try {
    A.addListener('appUrlOpen', (e) => handle(e && e.url));
    A.getLaunchUrl().then((r) => r && handle(r.url)).catch(() => {});
  } catch { /* not supported */ }
}
