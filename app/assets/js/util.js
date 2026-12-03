// Pure helpers. No DOM here, so the tests can run them in Node.

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// base64url of UTF-8 JSON, used to carry data inside a link's # part (never sent to any server).
export function encodeData(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function decodeData(str) {
  try {
    const b64 = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '==='.slice((b64.length + 3) % 4));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch { return null; }
}

// US mobile numbers only. Returns +1XXXXXXXXXX or '' if not valid.
export function normPhone(raw) {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('1')) d = d.slice(1);
  if (d.length !== 10 || /^[01]/.test(d)) return '';
  return '+1' + d;
}
export function prettyPhone(p) {
  const d = String(p || '').replace(/\D/g, '').slice(-10);
  return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : p;
}

export function isIOS(ua = (typeof navigator !== 'undefined' ? navigator.userAgent : ''), touch = (typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0)) {
  return /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && touch > 1);
}

// Opens the phone's own text app with recipients and message filled in.
export function smsUrl(numbers, body, ios = isIOS()) {
  const nums = (numbers || []).filter(Boolean);
  const b = encodeURIComponent(body || '');
  if (ios) {
    if (nums.length > 1) return `sms:/open?addresses=${nums.join(',')}&body=${b}`;
    return `sms:${nums[0] || ''}&body=${b}`;
  }
  return `sms:${nums.join(',')}?body=${b}`;
}

export const mapsLink = (lat, lon) => `https://maps.google.com/?q=${(+lat).toFixed(5)},${(+lon).toFixed(5)}`;
export function directionsLink(lat, lon, ios = isIOS()) {
  return ios ? `https://maps.apple.com/?daddr=${(+lat).toFixed(5)},${(+lon).toFixed(5)}`
    : `https://www.google.com/maps/dir/?api=1&destination=${(+lat).toFixed(5)},${(+lon).toFixed(5)}`;
}
// Uber universal link (developer.uber.com/docs/deep-linking). Opens the parent's own Uber app with pickup set.
export function uberLink(lat, lon, nickname) {
  const q = new URLSearchParams({ action: 'setPickup', 'pickup[latitude]': (+lat).toFixed(6), 'pickup[longitude]': (+lon).toFixed(6), 'pickup[nickname]': nickname || 'Pickup' });
  return `https://m.uber.com/ul/?${q.toString()}`;
}
// Lyft app link. Only works where the Lyft app is installed.
export function lyftLink(lat, lon) {
  return `lyft://ridetype?id=lyft&pickup[latitude]=${(+lat).toFixed(6)}&pickup[longitude]=${(+lon).toFixed(6)}`;
}

export function miles(a, b) {
  const R = 3958.8, rad = Math.PI / 180;
  const dLa = (b.lat - a.lat) * rad, dLo = (b.lon - a.lon) * rad;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function fmtTime(ts, lang = 'en') {
  return new Date(ts).toLocaleTimeString(lang === 'es' ? 'es-US' : 'en-US', { hour: 'numeric', minute: '2-digit' });
}
export function fmtDate(ts, lang = 'en') {
  return new Date(ts).toLocaleDateString(lang === 'es' ? 'es-US' : 'en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// Quick-tap status messages from the Going out screen.
export const STATUS_KINDS = ['uneasy', 'ride', 'using', 'unsafe'];

// Builds the text of an alert. `t` is the translate function for the current language.
export function alertMessage({ t, kind, name, ts, lang, loc, dest, spot, viewLink }) {
  const who = name || t('msg_someone');
  const time = fmtTime(ts, lang);
  const lines = [];
  if (kind === 'arrived') {
    lines.push(dest ? t('msg_arrived', { name: who, place: dest.n, time }) : t('msg_arrived_noplace', { name: who, time }));
    return lines.join('\n');
  }
  if (kind === 'come') lines.push(t('msg_come', { time }));
  else if (kind === 'update') lines.push(t('msg_update', { name: who, time }));
  else if (STATUS_KINDS.includes(kind)) lines.push(t('msg_' + kind, { name: who, time }));
  else lines.push(t('msg_alert', { name: who, time }));
  lines.push(loc ? t('msg_location', { link: mapsLink(loc.lat, loc.lon) }) : t('msg_no_location'));
  if (dest && kind !== 'come') lines.push(t('msg_heading', { place: dest.n }));
  if (spot && kind !== 'come') lines.push(t('msg_spot', { spot: spot.n + (spot.a ? `, ${spot.a}` : '') }));
  if (viewLink) lines.push(t('msg_view', { link: viewLink }));
  return lines.join('\n');
}

// Going-out plan text. Sent by text only; never saved.
export function planMessage({ t, name, where, who, how, eta, extra }) {
  const lines = [t('msg_plan', { name: name || t('msg_someone'), where: where || '?', who: who || '?', how: how || '?', eta })];
  if (extra) lines.push(t('msg_plan_extra', { extra }));
  lines.push(t('msg_plan_check', { eta }));
  return lines.join('\n');
}
// Next time today (or tomorrow if already past) for an "HH:MM" value.
export function nextTime(hhmm, now = Date.now()) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
  if (!m) return null;
  const d = new Date(now); d.setHours(+m[1], +m[2], 0, 0);
  if (d.getTime() <= now) d.setDate(d.getDate() + 1);
  return d.getTime();
}

// Short place record used inside links.
export const mini = (p) => (p ? { n: p.n, a: p.a || '', la: +Number(p.lat ?? p.la).toFixed(5), lo: +Number(p.lon ?? p.lo).toFixed(5) } : null);

export function agoText(t, ms) {
  const m = Math.max(0, Math.round(ms / 60000));
  if (m < 1) return t('ago_now');
  if (m < 60) return t('ago_min', { n: m });
  const h = Math.round(m / 60);
  if (h < 48) return t('ago_hr', { n: h });
  return t('ago_day', { n: Math.round(h / 24) });
}
