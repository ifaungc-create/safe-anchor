import { t, setLang, getLang, APP_NAME } from './i18n.js';
import { SCENARIOS, NEEDS, DEALS, AREAS } from './content.js';
import { esc, encodeData, decodeData, normPhone, prettyPhone, smsUrl, mapsLink, directionsLink, uberLink, lyftLink, miles, fmtTime, fmtDate, alertMessage, mini, agoText, STATUS_KINDS, planMessage, nextTime } from './util.js';
import { makeMap, setPoints, fit } from './map.js';
import { isNative, LINK_BASE, nativeLocate, haptic, scheduleTimerNotice, cancelTimerNotice, listenForShortcuts } from './native.js';

const VERSION = '0.9 pilot';
const $app = document.getElementById('app');
const SITE = 'https://c4ipeacecenter.org';
const LOVE_IS_RESPECT = 'https://www.loveisrespect.org/get-relationship-help/';
const RAINN = 'https://rainn.org/hotline';
const RAINN_ES = 'https://rainn.org/help-and-healing/hotline/linea-de-ayuda-nacional-de-abuso-sexual-de-rainn/';
const SAY_SOMETHING = 'https://www.dpi.nc.gov/districts-schools/district-operations/center-safer-schools/say-something-anonymous-reporting-system';

// ---------- saved on this phone only ----------
const store = {
  get(k, d) { try { const v = localStorage.getItem('br.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('br.' + k, JSON.stringify(v)); } catch { /* storage off: app still works for this visit */ } },
  clear() { try { Object.keys(localStorage).filter((k) => k.startsWith('br.')).forEach((k) => localStorage.removeItem(k)); } catch { /* ignore */ } },
};

// ---------- memory only (gone when the app closes) ----------
const S = {
  loc: null, area: null, dest: null, places: null, map: null, timerTick: null,
  report: { photos: [] }, work: null, cool: null, filter: 'all', pickSlot: null, pickQuery: '',
};

setLang(store.get('lang', (navigator.language || 'en').toLowerCase().startsWith('es') ? 'es' : 'en'));

const people = () => store.get('people', []);
const alertsOn = () => store.get('alertsOn', true);
const myName = () => store.get('name', '');
const codeWord = () => store.get('code', '');
const spots = () => store.get('spots', { school: null, home: null });
const numbersToAlert = () => (alertsOn() ? people().map((p) => p.phone) : []);
const firstSpot = () => { const s = spots(); return (s.school && s.school.status === 'agreed' && s.school) || (s.home && s.home.status === 'agreed' && s.home) || s.school || s.home || null; };

function toast(msg) {
  const el = document.createElement('div');
  el.className = 'toast'; el.setAttribute('role', 'status'); el.textContent = msg;
  document.body.appendChild(el); setTimeout(() => el.remove(), 2600);
}
function vibrate(p) { if (haptic(Array.isArray(p) ? 'heavy' : 'medium')) return; try { navigator.vibrate && navigator.vibrate(p); } catch { /* not supported */ } }

function locate(timeout = 9000) {
  if (isNative) return nativeLocate(timeout).then((l) => { if (l) S.loc = l; return l || (S.loc && Date.now() - S.loc.ts < 120000 ? S.loc : null); });
  return new Promise((resolve) => {
    if (!navigator.geolocation) { resolve(null); return; }
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    setTimeout(() => finish(S.loc && Date.now() - S.loc.ts < 120000 ? S.loc : null), timeout + 500);
    navigator.geolocation.getCurrentPosition(
      (p) => { S.loc = { lat: p.coords.latitude, lon: p.coords.longitude, acc: Math.round(p.coords.accuracy || 0), ts: Date.now() }; finish(S.loc); },
      () => finish(null), { enableHighAccuracy: true, timeout, maximumAge: 30000 });
  });
}

async function loadPlaces() {
  if (S.places) return S.places;
  const r = await fetch('/assets/data/places-v1.json');
  S.places = await r.json();
  return S.places;
}

function center() { return S.loc || S.area || AREAS[0]; }
// Opens the phone's text app. The event lets the automated tests see the link; it changes nothing for users.
function openApp(url) {
  document.dispatchEvent(new CustomEvent('br:open', { detail: url }));
  try { location.href = url; } catch { /* the on-screen button still works */ }
}

// ---------- layout pieces ----------
function top({ back = true, boxed = false, title = '', light = false } = {}) {
  const lang = `<button class="lang ${boxed ? 'solid' : ''}" data-act="lang" aria-label="${esc(t('lang_switch_label'))}">${t('lang_switch')}</button>`;
  if (!back) return `<header class="top"><a class="brand" href="#/"><img src="/assets/img/mark.svg" alt="">${APP_NAME}</a>${lang}</header>`;
  return `<header class="top" ${light ? 'style="color:#fff"' : ''}><button class="back ${boxed ? 'boxed' : ''}" data-act="back">← ${esc(title || t('back'))}</button>${lang}</header>`;
}
function offlineBar() { return navigator.onLine ? '' : `<div class="offline" role="status">${esc(t('offline'))}</div>`; }

// Remove the map. If it is still loading, wait until it finishes so no half-finished request is cancelled.
function destroyMap() {
  const m = S.map; S.map = null; if (!m) return;
  const drop = () => { try { m.remove(); } catch { /* ignore */ } };
  if (m.loaded()) drop(); else { m.once('load', drop); setTimeout(drop, 15000); }
}

// ---------- views ----------
const views = {};

views.welcome = () => `
  ${top({ back: false })}
  <h1 class="h-xl">${esc(t('welcome_title'))}</h1>
  <div class="pad"><p style="font:800 22px/1.25 Archivo;margin:0">${esc(t('welcome_age'))}</p>
  <p class="note mt">${esc(t('welcome_private'))}</p></div>
  <div class="dock clear stack mt2"><button class="btn y" data-act="age-ok">${esc(t('welcome_is_13'))}</button>
  <button class="btn" data-act="age-parent">${esc(t('welcome_parent'))}</button></div>`;

views.home = () => {
  const s = spots(); const agreed = [s.school, s.home].find((x) => x && x.status === 'agreed' && Date.now() - (x.agreedAt || 0) > 90 * 864e5);
  return `
  ${top({ back: false })}${offlineBar()}
  ${people().length ? '' : `<p class="notice">${esc(t('no_people_hint'))}<button data-go="#/people">${esc(t('tile_people'))} →</button></p>`}
  ${agreed ? `<p class="notice">${esc(t('spot_reminder', { who: agreed.by || '' }))}<button data-go="#/spot">${esc(t('tile_spot'))} →</button></p>` : ''}
  <h1 class="h-xl">${esc(t('home_q'))}</h1>
  <a class="band big b-red" href="#/alert"><b>${esc(t('band_alert'))}</b><span>${esc(t('band_alert_sub'))}</span><i aria-hidden="true">→</i></a>
  <a class="band b-green" href="#/out"><b>${esc(t('band_out'))}</b><span>${esc(t('band_out_sub'))}</span><i aria-hidden="true">→</i></a>
  <a class="band b-yel" href="#/cool"><b>${esc(t('band_cool'))}</b><span>${esc(t('band_cool_sub'))}</span><i aria-hidden="true">→</i></a>
  <a class="band b-blue" href="#/work"><b>${esc(t('band_work'))}</b><span>${esc(t('band_work_sub'))}</span><i aria-hidden="true">→</i></a>
  <a class="band b-ink" href="#/places"><b>${esc(t('band_places'))}</b><span>${esc(t('band_places_sub'))}</span><i aria-hidden="true">→</i></a>
  <a class="band b-white" href="#/talk" style="border-top:3px solid #111"><b>${esc(t('band_talk'))}</b><span>${esc(t('band_talk_sub'))}</span><i aria-hidden="true">→</i></a>
  <nav class="tiles" aria-label="More">
    <a class="tile" href="#/respond">${esc(t('tile_respond'))}</a><a class="tile" href="#/come">${esc(t('tile_come'))}</a>
    <a class="tile" href="#/timer">${esc(t('tile_timer'))}</a><a class="tile" href="#/spot">${esc(t('tile_spot'))}</a>
    <a class="tile" href="#/report">${esc(t('tile_report'))}</a><a class="tile" href="#/people">${esc(t('tile_people'))}</a>
    <a class="tile" href="#/guide">${esc(t('tile_guide'))}</a><a class="tile" href="#/about">${esc(t('tile_about'))}</a>
  </nav>`;
};

// ----- alert -----
views.alert = () => {
  const ppl = alertsOn() ? people() : [];
  const sp = firstSpot();
  return `<div class="alert-screen">
  ${top({ title: t('alert_title'), light: true })}
  <button class="hold" id="hold" aria-label="${esc(t('alert_hold'))}, ${esc(t('alert_hold_sub'))}">
    <svg viewBox="0 0 280 280" aria-hidden="true"><circle cx="140" cy="140" r="134"/></svg>
    <span>${esc(t('alert_hold'))}<small>${esc(t('alert_hold_sub'))}</small></span></button>
  <div id="alert-status" aria-live="assertive"></div>
  <div class="who"><span class="kick">${esc(t('alert_sends_to'))}</span><b>${ppl.length ? ppl.map((p) => esc(p.name)).join(' · ') : esc(t('alert_nobody'))}</b></div>
  <div class="pad" style="margin-top:14px;font:700 15px/1.4 Archivo">
    ${esc(t('alert_heading'))}: ${S.dest ? esc(S.dest.n) : `<a href="#/places" style="color:#fff">${esc(t('alert_pick_place'))}</a>`}<br>
    ${esc(t('alert_spot'))}: ${sp ? esc(sp.n) : `<a href="#/spot" style="color:#fff">${esc(t('alert_spot_none'))}</a>`}
  </div>
  <div class="dock row2"><a class="btn k" href="tel:911">${esc(t('call_911'))}</a><a class="btn" href="#/timer">${esc(t('alert_timer'))}</a></div></div>`;
};

function parentLink(kind, loc) {
  const sp = firstSpot();
  const d = { k: kind, n: myName(), t: Date.now(), l: getLang() };
  if (loc) Object.assign(d, { la: +loc.lat.toFixed(5), lo: +loc.lon.toFixed(5), ac: loc.acc });
  if (S.dest) d.d = mini(S.dest);
  if (sp) d.s = mini(sp);
  return `${LINK_BASE}/#/p/${encodeData(d)}`;
}

async function sendKind(kind, statusEl) {
  if (statusEl) statusEl.innerHTML = `<div class="status">${esc(t('alert_locating'))}</div>`;
  const loc = kind === 'arrived' ? null : await locate();
  const body = alertMessage({ t, kind, name: myName(), ts: Date.now(), lang: getLang(), loc, dest: S.dest, spot: firstSpot(),
    viewLink: kind === 'arrived' ? '' : parentLink(kind, loc) });
  const url = smsUrl(numbersToAlert(), body);
  S.lastMessage = body;
  if (statusEl) {
    statusEl.innerHTML = `<div class="status">${loc ? '' : esc(t('alert_no_loc')) + '<br><br>'}<b>${esc(t('alert_ready'))}</b><br>${esc(t('alert_ready_sub'))}</div>
      <div class="pad stack" style="margin-top:12px"><a class="btn y" id="open-sms" href="${esc(url)}">${esc(t('alert_open_text'))}</a>
      <button class="btn" data-act="share-last">${esc(t('alert_share'))}</button>
      ${kind === 'alert' ? `<div class="row2"><button class="btn g" data-act="arrived">${esc(t('alert_arrived'))}</button><button class="btn" data-act="update">${esc(t('alert_update'))}</button></div>` : ''}</div>`;
  }
  openApp(url);
  return { body, url, loc };
}

function wireHold() {
  const b = document.getElementById('hold');
  if (!b) return;
  let timer = null;
  const start = (e) => {
    if (e) e.preventDefault();
    if (timer) return;
    b.classList.add('holding'); vibrate(30);
    locate(); // start finding location while the button is held
    timer = setTimeout(async () => {
      timer = null; b.classList.remove('holding'); vibrate([200, 100, 200]);
      await sendKind('alert', document.getElementById('alert-status'));
    }, 3000);
  };
  const stop = () => { if (timer) { clearTimeout(timer); timer = null; b.classList.remove('holding'); } };
  b.addEventListener('pointerdown', start);
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => b.addEventListener(ev, stop));
  b.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) start(e); });
  b.addEventListener('keyup', (e) => { if (e.key === 'Enter' || e.key === ' ') stop(); });
  b.addEventListener('contextmenu', (e) => e.preventDefault());
}

// ----- come get me -----
views.come = () => `${top({ title: t('come_title') })}
  <h1 class="h-xl">${esc(t('come_title'))}</h1><div class="pad"><p class="note">${esc(t('come_sub'))}</p></div>
  <div id="come-status" aria-live="polite"></div>
  <div class="dock clear stack"><button class="btn r" data-act="come-send">${esc(t('come_send'))}</button><a class="btn k" href="tel:911">${esc(t('call_911'))}</a></div>`;

// ----- people -----
views.people = () => {
  const ppl = people();
  return `${top({ title: t('people_title') })}
  <h1 class="h-lg">${esc(t('people_title'))}</h1><div class="pad"><p class="note">${esc(t('people_sub'))}</p>
  <label class="f" for="myname">${esc(t('people_your_name'))}</label><input id="myname" type="text" autocomplete="given-name" maxlength="30" value="${esc(myName())}">
  <p class="note" style="margin-top:4px">${esc(t('people_your_name_help'))}</p>
  <div class="mt2">${ppl.length ? ppl.map((p, i) => `<div class="rowx"><span>${esc(p.name)}<small>${esc(p.rel || '')} ${esc(prettyPhone(p.phone))}</small></span><button class="tag k" data-act="person-del" data-i="${i}">${esc(t('remove'))}</button></div>`).join('') : `<p class="note">${esc(t('people_none'))}</p>`}</div>
  ${ppl.length < 3 ? `<form id="pform" class="card" style="margin:16px 0 0">
    <label class="f" for="pn" style="margin-top:0">${esc(t('people_name'))}</label><input id="pn" type="text" maxlength="30" required>
    <label class="f" for="pp">${esc(t('people_phone'))}</label><input id="pp" type="tel" inputmode="tel" autocomplete="tel" required>
    <label class="f" for="pr">${esc(t('people_relation'))}</label><input id="pr" type="text" maxlength="30">
    <div id="perr" class="err" role="alert"></div><button class="btn y mt">${esc(t('people_add'))}</button></form>` : `<p class="note mt">${esc(t('people_full'))}</p>`}
  <label class="check mt2"><input type="checkbox" id="alerts-on" ${alertsOn() ? 'checked' : ''}> <span>${esc(alertsOn() ? t('people_on') : t('people_off'))}</span></label>
  <p class="note mt">${esc(t('people_from_parent'))}</p></div>
  <div class="dock clear"><a class="btn" href="#/setup">${esc(t('guide_setup_btn'))}</a></div>`;
};

// ----- parent setup and join -----
views.setup = () => `${top({ title: t('tile_guide') })}
  <h1 class="h-lg">${esc(t('ps_title'))}</h1><div class="pad"><p class="note">${esc(t('ps_sub'))}</p>
  <form id="sform">
  <label class="f" for="st">${esc(t('ps_teen'))}</label><input id="st" type="text" maxlength="30">
  ${[0, 1, 2].map((i) => `<div class="card" style="margin:16px 0 0"><span class="kick">${i + 1}</span>
    <label class="f" for="sn${i}">${esc(t('people_name'))}</label><input id="sn${i}" type="text" maxlength="30" ${i === 0 ? 'required' : ''}>
    <label class="f" for="sp${i}">${esc(t('people_phone'))}</label><input id="sp${i}" type="tel" inputmode="tel" ${i === 0 ? 'required' : ''}>
    <label class="f" for="sr${i}">${esc(t('people_relation'))}</label><input id="sr${i}" type="text" maxlength="30"></div>`).join('')}
  <div id="serr" class="err" role="alert"></div>
  <button class="btn y mt2">${esc(t('ps_make'))}</button></form></div><div id="code"></div><div style="height:30px"></div>`;

views.join = (data) => {
  const d = decodeData(data);
  if (!d || !Array.isArray(d.p) || !d.p.length) return `${top()}<h1 class="h-lg">${esc(t('join_bad'))}</h1>`;
  S.joinData = d;
  return `${top({ title: t('tile_people') })}<h1 class="h-lg">${esc(t('join_title'))}</h1>
  <div class="pad"><p class="note">${esc(t('join_sub'))}</p>${d.p.map((p) => `<div class="rowx"><span>${esc(p.name)}<small>${esc(p.rel || '')} ${esc(prettyPhone(p.phone))}</small></span></div>`).join('')}</div>
  <div class="dock clear"><button class="btn y" data-act="join-save">${esc(t('join_ok'))}</button></div>`;
};

// ----- safe places -----
function placeCard(p, mode) {
  const d = miles(center(), p);
  const kind = t('kind_' + p.k);
  const ez = p.ez ? (getLang() === 'es' ? p.ez_es : p.ez) : '';
  const hours = p.h ? (getLang() === 'es' ? p.h_es : p.h) : '';
  const going = S.dest && S.dest.n === p.n && Math.abs(S.dest.lat - p.lat) < 1e-5;
  return `<article class="place" id="pl-${p._i}"><h3><span class="dot ${p.ez ? 'd-ez' : 'd-' + (p.k === 'police' || p.k === 'fire' ? p.k : 'meet')}" aria-hidden="true"></span>${esc(p.n)}</h3>
    <div class="meta">${esc(kind)}${p.ez ? ` · <b>${esc(t('ez_badge'))}</b>` : ''} · ${esc(t('place_miles', { d: d < 10 ? d.toFixed(1) : Math.round(d) }))}<br>${esc([p.a, p.c].filter(Boolean).join(', '))}</div>
    ${ez ? `<div class="ez">${esc(ez)}${p.v ? ` <a href="${esc(p.v)}" target="_blank" rel="noopener">${esc(t('place_source'))}</a>` : ''}</div>` : ''}
    ${hours ? `<div class="ez">${esc(hours)}${p.v && !ez ? ` <a href="${esc(p.v)}" target="_blank" rel="noopener">${esc(t('place_source'))}</a>` : ''}</div>` : ''}
    <div class="acts">${mode === 'pick' ? `<button class="btn y" data-act="pick-spot" data-i="${p._i}">${esc(t('spot_choose'))}</button>` :
      `<button class="btn ${going ? 'g' : 'y'}" data-act="go-here" data-i="${p._i}">${esc(going ? t('place_going') : t('place_go'))}</button>`}
      <a class="btn" href="${esc(directionsLink(p.lat, p.lon))}" target="_blank" rel="noopener">${esc(t('place_directions'))}</a>
      ${p.p ? `<a class="btn" href="tel:${esc(p.p.replace(/[^\d+]/g, ''))}">${esc(t('place_call'))}</a>` : ''}</div></article>`;
}

function filterPlaces(all, mode) {
  let list;
  if (mode === 'pick') {
    const q = S.pickQuery.trim().toLowerCase();
    list = all.filter((p) => !q || p.n.toLowerCase().includes(q) || (p.b || '').toLowerCase().includes(q));
  } else {
    list = all.filter((p) => (p.k === 'police' || p.k === 'fire') && (S.filter === 'all' || (S.filter === 'ez' ? p.ez : p.k === S.filter)));
  }
  const c = center();
  return list.map((p) => ({ p, d: miles(c, p) })).sort((a, b) => a.d - b.d).slice(0, mode === 'pick' ? 40 : 30).map((x) => x.p);
}

views.places = () => `${top({ title: t('places_title'), boxed: true })}${offlineBar()}
  <div class="map" id="map" role="region" aria-label="${esc(t('map_label'))}"></div>
  <div class="chips" role="group" aria-label="${esc(t('places_title'))}">${['all', 'police', 'fire', 'ez'].map((f) => `<button class="chip" data-act="filter" data-f="${f}" aria-pressed="${S.filter === f}">${esc(t('filter_' + f))}</button>`).join('')}</div>
  <div class="pad" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><button class="btn" style="width:auto;min-height:44px;padding:8px 12px;font-size:13px" data-act="find-me">${esc(t('place_find_me'))}</button>
  <label class="sr" for="area">${esc(t('place_area'))}</label><select id="area" style="width:auto;min-height:44px;flex:1">${`<option value="">${esc(t('place_area'))}</option>` + AREAS.map((a) => `<option value="${a.id}" ${S.area && S.area.id === a.id ? 'selected' : ''}>${esc(a.n)}</option>`).join('')}</select></div>
  <p class="kick pad mt" id="near">${esc(S.loc ? t('places_near') : t('places_near_area', { area: (S.area || AREAS[0]).n }))}</p>
  <div class="list" id="list" aria-live="polite"><p class="note">${esc(t('loading'))}</p></div>
  <div class="dock row2"><a class="btn k" href="tel:911">${esc(t('call_911'))}</a><a class="btn r" href="#/alert">${esc(t('band_alert'))}</a></div>`;

views.spotpick = (slot) => { S.pickSlot = slot === 'home' ? 'home' : 'school'; return `${top({ title: t('spot_title'), boxed: true })}
  <div class="map" id="map" role="region" aria-label="${esc(t('map_label'))}"></div>
  <div class="pad mt"><label class="f" for="q" style="margin-top:0">${esc(t('place_search'))}</label><input id="q" type="search" value="${esc(S.pickQuery)}" placeholder="Food Lion, Starbucks, CVS...">
  <p class="note" style="margin-top:6px">${esc(t('spot_search_hint'))}</p>
  <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap"><button class="btn" style="width:auto;min-height:44px;padding:8px 12px;font-size:13px" data-act="find-me">${esc(t('place_find_me'))}</button>
  <label class="sr" for="area">${esc(t('place_area'))}</label><select id="area" style="width:auto;min-height:44px;flex:1">${`<option value="">${esc(t('place_area'))}</option>` + AREAS.map((a) => `<option value="${a.id}" ${S.area && S.area.id === a.id ? 'selected' : ''}>${esc(a.n)}</option>`).join('')}</select></div></div>
  <div class="list mt" id="list"><p class="note">${esc(t('loading'))}</p></div>`; };

async function renderPlaceList(mode) {
  const all = await loadPlaces();
  all.forEach((p, i) => { p._i = i; });
  const list = filterPlaces(all, mode);
  const el = document.getElementById('list');
  if (!el) return;
  el.innerHTML = list.length ? list.map((p) => placeCard(p, mode)).join('') : `<p class="note">${esc(t('place_none'))}</p>`;
  const near = document.getElementById('near');
  if (near) near.textContent = S.loc ? t('places_near') : t('places_near_area', { area: (S.area || AREAS[0]).n });
  if (S.map) {
    const pts = list.map((p) => ({ k: mode === 'pick' ? (p.k === 'police' || p.k === 'fire' ? p.k : 'meet') : (p.ez ? 'ez' : p.k), lat: p.lat, lon: p.lon, i: p._i }));
    if (S.loc) pts.push({ k: 'you', lat: S.loc.lat, lon: S.loc.lon });
    setPoints(S.map, 'pts', pts);
    fit(S.map, pts.slice(0, 12).concat(S.loc ? [{ lat: S.loc.lat, lon: S.loc.lon }] : []), 15);
  }
}

function mountPlacesMap(mode) {
  const el = document.getElementById('map');
  if (!el) return;
  S.map = makeMap(el, { center: center(), zoom: 12 });
  if (S.map) {
    S.map.on('click', 'pts-c', (e) => {
      const i = e.features && e.features[0] && e.features[0].properties.i;
      const card = document.getElementById('pl-' + i);
      if (card) { card.scrollIntoView({ behavior: 'smooth', block: 'center' }); card.style.background = '#FFF4D1'; setTimeout(() => { card.style.background = ''; }, 1500); }
    });
  }
  renderPlaceList(mode);
  if (!S.loc) locate(6000).then((l) => { if (l && document.getElementById('list')) renderPlaceList(mode); });
}

// ----- meeting spot -----
views.spot = () => {
  const s = spots(); const ppl = people();
  const slot = (key, label) => {
    const v = s[key];
    if (!v) return `<div class="rowx"><span>${esc(label)}<small>${esc(t('alert_spot_none'))}</small></span><a class="tag y" href="#/spot-pick/${key}">${esc(t('spot_choose'))}</a></div>`;
    const ok = v.status === 'agreed';
    return `<div class="card" style="margin:14px 0 0"><span class="kick">${esc(label)}</span>
      <div class="rowx" style="border-top:0;padding-top:6px"><span>${esc(v.n)}<small>${esc(v.a || '')}</small></span><span class="tag ${ok ? 'g' : 'y'}">${esc(ok ? t('spot_agreed') : t('spot_waiting'))}</span></div>
      ${ok ? `<p class="note">${esc(t('spot_agreed_by', { who: v.by || '', date: fmtDate(v.agreedAt, getLang()) }))}</p>` : `<p class="note">${esc(t('spot_not_until'))}</p>
      <div class="stack mt"><button class="btn y" data-act="spot-send" data-k="${key}">${esc(t('spot_send'))}</button>
      ${ppl.length ? `<label class="sr" for="who-${key}">${esc(t('spot_who_agreed'))}</label><select id="who-${key}">${ppl.map((p) => `<option>${esc(p.name)}</option>`).join('')}</select>` : ''}
      <button class="btn g" data-act="spot-agreed" data-k="${key}">${esc(t('spot_mark_agreed'))}</button></div>`}
      <div class="stack mt"><a class="btn" href="#/spot-pick/${key}">${esc(t('spot_change'))}</a></div></div>`;
  };
  return `${top({ title: t('spot_title') })}<h1 class="h-lg">${esc(t('spot_head'))}</h1>
    <div class="pad"><p class="note">${esc(t('spot_sub'))}</p>${slot('school', t('spot_slot_school'))}${slot('home', t('spot_slot_home'))}</div><div style="height:30px"></div>`;
};

// ----- cool down -----
views.cool = () => `<div class="breathe">${top({ title: t('cool_title') })}
  <div class="word" id="cw" aria-live="polite">${esc(t('cool_in'))}</div><div class="ring" id="ring" aria-hidden="true">4</div>
  <div class="phases" aria-hidden="true"><div id="ph0" class="on">${esc(t('cool_in'))} 4</div><div id="ph1">${esc(t('cool_hold'))} 4</div><div id="ph2">${esc(t('cool_out'))} 4</div><div id="ph3">${esc(t('cool_hold'))} 4</div></div>
  <p class="kick pad mt" id="round">${esc(t('cool_round', { n: 1, t: 4 }))}</p>
  <div class="dock"><button class="btn" data-act="ground">${esc(t('cool_ground'))}</button><a class="btn k" href="#/">${esc(t('cool_good'))}</a></div></div>`;

views.ground = () => `<div class="breathe">${top({ title: t('cool_title') })}<h1 class="h-lg">${esc(t('ground_title'))}</h1>
  <div class="ground"><ol>${['ground_5', 'ground_4', 'ground_3', 'ground_2', 'ground_1'].map((k) => `<li>${esc(t(k))}</li>`).join('')}</ol></div>
  <div class="dock"><a class="btn" href="#/cool">${esc(t('cool_breathe'))}</a><a class="btn k" href="#/">${esc(t('cool_good'))}</a></div></div>`;

function runCool() {
  let phase = 0, count = 4, round = 1;
  const words = ['cool_in', 'cool_hold', 'cool_out', 'cool_hold'];
  const ring = document.getElementById('ring'); const cw = document.getElementById('cw');
  const setPhase = () => {
    words.forEach((_, i) => { const el = document.getElementById('ph' + i); if (el) el.classList.toggle('on', i === phase); });
    if (cw) cw.textContent = t(words[phase]);
    if (ring) { ring.classList.toggle('big', phase === 0 || phase === 1); ring.classList.toggle('small', phase === 2 || phase === 3); }
  };
  setPhase();
  S.cool = setInterval(() => {
    count -= 1;
    if (count <= 0) {
      count = 4; phase = (phase + 1) % 4; vibrate(20);
      if (phase === 0) {
        round += 1;
        if (round > 4) { clearInterval(S.cool); S.cool = null; if (cw) cw.textContent = t('cool_done'); if (ring) ring.textContent = '✓'; return; }
        const r = document.getElementById('round'); if (r) r.textContent = t('cool_round', { n: round, t: 4 });
      }
      setPhase();
    }
    if (ring) ring.textContent = count;
  }, 1000);
}

// ----- before you respond -----
views.respond = (id, step) => {
  const L = getLang();
  if (!id) return `${top({ title: t('respond_title') })}<h1 class="h-lg">${esc(t('respond_title'))}</h1><div class="pad"><p class="note">${esc(t('respond_sub'))}</p></div>
    ${SCENARIOS.map((s, i) => `<a class="band ${['b-yel', 'b-blue', 'b-ink', 'b-red', 'b-white'][i % 5]}" style="min-height:92px" href="#/respond/${s.id}/0"><b style="font-size:26px">${esc(s.title[L])}</b><i aria-hidden="true">→</i></a>`).join('')}`;
  const sc = SCENARIOS.find((s) => s.id === id) || SCENARIOS[0];
  const n = Math.max(0, Math.min(sc.steps.length - 1, +step || 0));
  const st = sc.steps[n];
  return `${top({ title: t('respond_title') })}<p class="kick pad mt">${esc(sc.title[L])} · ${esc(t('step_of', { n: n + 1, t: sc.steps.length }))}</p>
    <h1 class="h-lg" style="text-transform:none;font-size:36px">${esc(st.t[L])}</h1><div class="pad"><p class="note" style="font-size:17px">${esc(st.b[L])}</p></div>
    <div class="card"><div class="say"><span class="kick" style="color:var(--green)">${esc(t('try_saying'))}</span><p>${esc(st.say[L])}</p></div>
    <div class="skip"><span class="kick" style="color:#595959">${esc(t('skip_this'))}</span><p>${esc(st.skip[L])}</p></div></div>
    <div class="progress" aria-hidden="true">${sc.steps.map((_, i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</div>
    <div class="dock clear row2 mt2">${n > 0 ? `<a class="btn" href="#/respond/${sc.id}/${n - 1}">${esc(t('back'))}</a>` : `<a class="btn" href="#/respond">${esc(t('back'))}</a>`}
    ${n < sc.steps.length - 1 ? `<a class="btn k" href="#/respond/${sc.id}/${n + 1}">${esc(t('next'))}</a>` : `<a class="btn k" href="#/">${esc(t('done'))}</a>`}</div>`;
};

// ----- work it out -----
function workState() { if (!S.work) S.work = { step: 0, ok: { a: false, b: false }, talk: 'a', heard: { a: false, b: false }, needs: { a: [], b: [] }, deal: { a: [], b: [] } }; return S.work; }
function chipList(keys, side, sel) { return `<div class="chips" style="padding:0;flex-wrap:wrap">${keys.map((k) => `<button class="chip" data-act="w-chip" data-side="${side}" data-k="${k}" aria-pressed="${sel.includes(k)}">${esc(t(k))}</button>`).join('')}</div>`; }
function sideHtml(side) {
  const w = workState(); const other = side === 'a' ? 'b' : 'a';
  switch (w.step) {
    case 1: return `<span class="kick">${esc(t('work_rules'))}</span><div class="h-md">${esc(t('work_rule_1'))}<br>${esc(t('work_rule_2'))}<br>${esc(t('work_rule_3'))}</div>
      <button class="btn ${w.ok[side] ? 'y' : ''}" data-act="w-ok" data-side="${side}" aria-pressed="${w.ok[side]}">${w.ok[side] ? '✓ ' : ''}${esc(t('work_agree_rules'))}</button>`;
    case 2: return `<span class="kick">${esc(t('work_breathe'))}</span><div class="h-md">${esc(t('work_breathe_sub'))}</div>
      <button class="btn ${w.ok[side] ? 'y' : ''}" data-act="w-ok" data-side="${side}">${w.ok[side] ? '✓ ' : ''}${esc(t('next'))}</button>`;
    case 3: case 4: {
      const speaker = w.step === 3 ? 'a' : 'b';
      if (side === speaker) return `<span class="kick">${esc(t('work_turn'))}</span><div class="h-md">${esc(t('work_turn_prompt'))}</div>`;
      return `<span class="kick">${esc(t('work_listen'))}</span><div class="h-md">${esc(t('work_listen_prompt'))}</div><button class="btn y" data-act="w-heard" data-side="${side}">${esc(t('work_heard'))}</button>`;
    }
    case 5: return `<span class="kick">${esc(t(side === 'a' ? 'side_a' : 'side_b'))}</span><div class="h-md">${esc(t('work_need'))}</div>${chipList(NEEDS, side, w.needs[side])}
      <button class="btn ${w.ok[side] ? 'y' : ''}" data-act="w-ok" data-side="${side}">${w.ok[side] ? '✓ ' : ''}${esc(t('next'))}</button>`;
    case 6: {
      const common = w.needs.a.filter((k) => w.needs.b.includes(k));
      return `<span class="kick">${esc(t('work_common'))}</span>${common.length ? `<div class="h-md">${common.map((k) => esc(t(k))).join(' · ')}</div>` : `<div class="h-md" style="font-size:19px;text-transform:none">${esc(t('work_common_none'))}</div>`}
        <p style="margin:0;font:600 14px Archivo;opacity:.8">${esc(t(other === 'a' ? 'side_a' : 'side_b'))}: ${w.needs[other].map((k) => esc(t(k))).join(', ') || '-'}</p>
        <button class="btn ${w.ok[side] ? 'y' : ''}" data-act="w-ok" data-side="${side}">${w.ok[side] ? '✓ ' : ''}${esc(t('next'))}</button>`;
    }
    case 7: return `<span class="kick">${esc(t('work_deal'))}</span><div class="h-md" style="font-size:18px">${esc(t('work_deal_sub'))}</div>${chipList(DEALS, side, w.deal[side])}
      <button class="btn ${w.ok[side] ? 'y' : ''}" data-act="w-ok" data-side="${side}" ${w.deal[side].length ? '' : 'disabled'}>${w.ok[side] ? '✓ ' : ''}${esc(t('work_both_agree'))}</button>`;
    case 8: {
      const both = w.deal.a.filter((k) => w.deal.b.includes(k));
      const list = both.length ? both : [...new Set([...w.deal.a, ...w.deal.b])];
      return `<span class="kick">${esc(t('work_done'))}</span><div class="h-md">${list.map((k) => '✓ ' + esc(t(k))).join('<br>')}</div><p style="margin:0;font:600 14px Archivo;opacity:.85">${esc(t('work_done_sub'))}</p>`;
    }
    default: return '';
  }
}
views.work = () => {
  const w = workState();
  if (w.step === 0) return `${top({ title: t('work_title') })}<h1 class="h-xl">${esc(t('work_title'))}</h1><div class="pad"><p style="font:700 19px/1.4 Archivo">${esc(t('work_sub'))}</p></div>
    <div class="dock clear stack mt2"><button class="btn b" data-act="w-start">${esc(t('work_start'))}</button></div>`;
  return `<div class="split"><section class="half flip" aria-label="${esc(t('side_a'))}">${sideHtml('a')}</section>
    <div class="mid"><button data-act="w-quit">← ${esc(t('back'))}</button><span>${w.step}/8</span><button data-act="w-restart">${esc(t('work_again'))}</button></div>
    <section class="half bot" aria-label="${esc(t('side_b'))}">${sideHtml('b')}</section></div>`;
};
function workAdvanceIfBoth() {
  const w = workState();
  if (w.ok.a && w.ok.b) { w.step += 1; w.ok = { a: false, b: false }; }
}

// ----- talk -----
views.talk = () => `${top({ title: t('talk_title') })}<h1 class="h-lg">${esc(t('talk_title'))}</h1>
  <div class="pad">
  <div class="card" style="margin:12px 0 0;border-color:var(--red)"><h2 class="h-md">${esc(t('talk_911'))}</h2><p class="note">${esc(t('talk_911_sub'))}</p><div class="row2 mt"><a class="btn r" href="tel:911">${esc(t('call_911'))}</a><a class="btn" href="${esc(smsUrl(['911'], ''))}">${esc(t('text_911'))}</a></div></div>
  <div class="card" style="margin:12px 0 0"><h2 class="h-md">${esc(t('talk_988'))}</h2><p class="note">${esc(t('talk_988_sub'))}</p><div class="row2 mt"><a class="btn k" href="tel:988">${esc(t('talk_988_call'))}</a><a class="btn" href="${esc(smsUrl(['988'], ''))}">${esc(t('talk_988_text'))}</a></div></div>
  <div class="card" style="margin:12px 0 0"><h2 class="h-md">${esc(t('talk_ctl'))}</h2><p class="note">${esc(t('talk_ctl_sub'))}</p><div class="mt"><a class="btn y" href="${esc(smsUrl(['741741'], getLang() === 'es' ? 'HOLA' : 'HOME'))}">${esc(t('talk_ctl_btn'))}</a></div></div>
  <div class="card" style="margin:12px 0 0"><h2 class="h-md">${esc(t('talk_say'))}</h2><p class="note">${esc(t('talk_say_sub'))}</p><div class="mt"><a class="btn" href="${SAY_SOMETHING}" target="_blank" rel="noopener">${esc(t('talk_say_btn'))}</a></div></div>
  <div class="card" style="margin:12px 0 0"><h2 class="h-md">${esc(t('talk_mentor'))}</h2><p class="note">${esc(t('talk_mentor_sub'))}</p><div class="mt"><a class="btn b" href="${SITE}/refer" target="_blank" rel="noopener">${esc(t('talk_mentor_btn'))}</a></div></div>
  </div><div style="height:30px"></div>`;

// ----- record bullying -----
views.report = () => { const r = S.report; return `${top({ title: t('report_title') })}<h1 class="h-lg">${esc(t('report_title'))}</h1>
  <div class="pad"><p class="note">${esc(t('report_sub'))}</p><form id="rform">
  <label class="f" for="r-what">${esc(t('report_what'))}</label><textarea id="r-what" maxlength="2000">${esc(r.what || '')}</textarea>
  <label class="f" for="r-when">${esc(t('report_when'))}</label><input id="r-when" type="text" maxlength="80" value="${esc(r.when || '')}">
  <label class="f" for="r-where">${esc(t('report_where'))}</label><select id="r-where">${['report_where_online', 'report_where_school', 'report_where_bus', 'report_where_other'].map((k) => `<option value="${k}" ${r.where === k ? 'selected' : ''}>${esc(t(k))}</option>`).join('')}</select>
  <label class="f" for="r-who">${esc(t('report_who'))}</label><input id="r-who" type="text" maxlength="120" value="${esc(r.who || '')}">
  <label class="f" for="r-seen">${esc(t('report_seen'))}</label><input id="r-seen" type="text" maxlength="120" value="${esc(r.seen || '')}">
  <label class="check"><input type="checkbox" id="r-threat" ${r.threat ? 'checked' : ''}><span>${esc(t('report_threat'))}</span></label>
  <label class="f" for="r-photos">${esc(t('report_photos'))}</label><input id="r-photos" type="file" accept="image/*" multiple>
  <p class="note" style="margin-top:4px">${esc(t('report_photos_sub'))} ${r.photos.length ? esc(t('report_photos_n', { n: r.photos.length })) : ''}</p>
  <p class="note mt"><b>${esc(t('report_tips'))}</b></p>
  <button class="btn y mt">${esc(t('report_make'))}</button></form></div><div id="rout"></div><div style="height:30px"></div>`; };

function reportText() {
  const r = S.report; const L = getLang();
  return [t('report_heading'), myName() ? t('report_from', { name: myName() }) : '', `${fmtDate(Date.now(), L)}`, '',
    `${t('report_what')} ${r.what || ''}`, `${t('report_when')} ${r.when || ''}`, `${t('report_where')} ${t(r.where || 'report_where_other')}`,
    `${t('report_who')} ${r.who || ''}`, `${t('report_seen')} ${r.seen || ''}`, `${t('report_threat')} ${r.threat ? t('yes') : t('no')}`,
    r.photos.length ? t('report_photos_n', { n: r.photos.length }) : ''].filter((x) => x !== '').join('\n');
}

// ----- timer -----
views.timer = () => {
  const tm = store.get('timer', null);
  if (tm && Date.now() >= tm.end) return `<div class="alert-screen">${top({ title: t('timer_title'), light: true })}<h1 class="h-xl">${esc(t('timer_up'))}</h1>
    <div class="dock stack"><button class="btn g" data-act="timer-safe">${esc(t('timer_safe'))}</button><a class="btn y" href="#/alert">${esc(t('timer_alert'))}</a><a class="btn k" href="tel:911">${esc(t('call_911'))}</a></div></div>`;
  if (tm) return `${top({ title: t('timer_title') })}<p class="kick pad mt">${esc(tm.place || '')}</p><div class="timer-big" id="tleft">${Math.ceil((tm.end - Date.now()) / 60000)}:00</div>
    <div class="pad"><p class="note">${esc(t('timer_note'))}</p></div>
    <div class="dock clear stack mt2"><button class="btn g" data-act="timer-safe">${esc(t('timer_safe'))}</button><button class="btn" data-act="timer-cancel">${esc(t('timer_cancel'))}</button><a class="btn r" href="#/alert">${esc(t('timer_alert'))}</a></div>`;
  return `${top({ title: t('timer_title') })}<h1 class="h-lg">${esc(t('timer_title'))}</h1><div class="pad"><p class="note">${esc(t('timer_sub'))}</p>
    <label class="f" for="tw">${esc(t('timer_where'))}</label><input id="tw" type="text" maxlength="60" value="${esc(S.dest ? S.dest.n : '')}">
    <div class="chips" style="padding:14px 0;flex-wrap:wrap" role="group">${[10, 20, 30, 45, 60].map((m) => `<button class="chip" data-act="timer-min" data-m="${m}" aria-pressed="${(S.timerMin || 20) === m}">${esc(t('timer_min', { n: m }))}</button>`).join('')}</div>
    <label class="check"><input type="checkbox" id="ttell" ${people().length ? 'checked' : ''}><span>${esc(t('timer_tell'))}</span></label>
    <p class="note mt">${esc(t('timer_note'))}</p></div>
    <div class="dock clear mt2"><button class="btn y" data-act="timer-start">${esc(t('timer_start'))}</button></div>`;
};
function tickTimer() {
  clearInterval(S.timerTick);
  S.timerTick = setInterval(() => {
    const tm = store.get('timer', null); const el = document.getElementById('tleft');
    if (!tm) { clearInterval(S.timerTick); return; }
    const left = tm.end - Date.now();
    if (left <= 0) { clearInterval(S.timerTick); vibrate([400, 200, 400, 200, 400]); notifyTimeUp(); if (location.hash.startsWith('#/timer')) render(); return; }
    if (el) { const m = Math.floor(left / 60000), s = Math.floor((left % 60000) / 1000); el.textContent = `${m}:${String(s).padStart(2, '0')}`; }
  }, 1000);
}
function notifyTimeUp() {
  try { if ('Notification' in window && Notification.permission === 'granted') new Notification(APP_NAME, { body: t('timer_up') }); } catch { /* not supported */ }
}

// ----- going out -----
const bullets = (key) => `<ul class="list">${t(key).split('|').map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
views.out = () => {
  const tm = store.get('timer', null); const code = codeWord();
  return `${top({ title: t('out_title') })}<h1 class="h-xl">${esc(t('out_title'))}</h1>
  ${tm && tm.plan ? `<div class="notice" style="border-top:3px solid #111">${esc(t('out_home_active', { eta: fmtTime(tm.end, getLang()) }))}<button data-act="home-safe">${esc(t('out_home_btn'))} →</button></div>` : ''}
  <div class="pad"><p class="note">${esc(t('out_sub'))}</p></div>
  <div class="stack pad mt">
    <a class="card linkcard" href="#/plan"><b>${esc(t('out_plan_t'))}</b><span>${esc(t('out_plan_d'))}</span></a>
    <a class="card linkcard" href="#/code"><b>${esc(t('out_code_t'))}</b><span>${esc(t('out_code_d'))}</span></a>
    ${code ? `<button class="btn y" data-act="code-send">${esc(t('out_code_send'))}</button>` : `<p class="note" style="margin:0">${esc(t('out_code_none'))}</p>`}
  </div>
  <h2 class="h-md pad mt2">${esc(t('out_now'))}</h2><div class="pad"><p class="note" style="margin-top:0">${esc(t('out_now_sub'))}</p></div>
  <div class="stack pad">${STATUS_KINDS.map((k) => `<button class="btn ${k === 'unsafe' ? 'r' : ''}" data-act="status-send" data-k="${k}">${esc(t('st_' + k))}</button>`).join('')}
    <a class="btn k" href="tel:911">${esc(t('call_911'))}</a></div>
  <div id="out-status" aria-live="assertive"></div>
  <div class="stack pad mt2">
    <a class="card linkcard" href="#/friend"><b>${esc(t('out_friend_t'))}</b><span>${esc(t('out_friend_d'))}</span></a>
    <a class="card linkcard" href="#/dating"><b>${esc(t('out_dating_t'))}</b><span>${esc(t('out_dating_d'))}</span></a>
  </div><div style="height:30px"></div>`;
};
views.plan = () => `${top({ title: t('out_title') })}<h1 class="h-lg">${esc(t('plan_title'))}</h1>
  <div class="pad"><p class="note">${esc(t('plan_sub'))}</p><form id="planform">
  <label class="f" for="pl-where">${esc(t('plan_where'))}</label><input id="pl-where" type="text" maxlength="80" value="${esc(S.dest ? S.dest.n : '')}">
  <label class="f" for="pl-who">${esc(t('plan_who'))}</label><input id="pl-who" type="text" maxlength="80">
  <label class="f" for="pl-how">${esc(t('plan_how'))}</label><select id="pl-how">${['plan_how_parent', 'plan_how_drive', 'plan_how_friend', 'plan_how_ride', 'plan_how_bus', 'plan_how_other'].map((k) => `<option value="${k}">${esc(t(k))}</option>`).join('')}</select>
  <label class="f" for="pl-eta">${esc(t('plan_eta'))}</label><input id="pl-eta" type="time" required>
  <label class="f" for="pl-extra">${esc(t('plan_extra'))}</label><input id="pl-extra" type="text" maxlength="120">
  <p class="note" style="margin-top:4px">${esc(t('plan_extra_help'))}</p>
  <label class="check"><input type="checkbox" id="pl-timer" checked><span>${esc(t('plan_timer'))}</span></label>
  <div id="plerr" class="err" role="alert"></div>
  <button class="btn y mt">${esc(t('plan_send'))}</button></form></div><div style="height:30px"></div>`;
views.code = () => { const code = codeWord(); return `${top({ title: t('out_title') })}<h1 class="h-lg">${esc(t('code_title'))}</h1>
  <div class="pad"><p class="note">${esc(t('code_sub'))}</p><form id="codeform">
  <label class="f" for="cw">${esc(t('code_label'))}</label><input id="cw" type="text" maxlength="80" value="${esc(code)}" required>
  <p class="note" style="margin-top:4px">${esc(t('code_examples'))}</p>
  <button class="btn mt">${esc(t('code_save'))}</button></form></div>
  ${code ? `<div class="stack pad mt2"><button class="btn b" data-act="code-tell">${esc(t('code_tell'))}</button>
  <button class="btn y" data-act="code-send">${esc(t('code_send'))}</button>
  <button class="btn" data-act="code-send-loc">${esc(t('code_send_loc'))}</button><p class="note" style="margin:0">${esc(t('code_loc_note'))}</p></div>` : ''}
  <div id="code-status" aria-live="polite"></div><div style="height:30px"></div>`; };
views.friend = () => `${top({ title: t('out_title') })}<h1 class="h-lg">${esc(t('friend_title'))}</h1>
  <div class="pad"><p style="font:800 19px/1.3 Archivo">${esc(t('friend_911'))}</p><a class="btn r" href="tel:911">${esc(t('call_911'))}</a></div>
  <div class="pad guide"><h2>${esc(t('friend_alc_t'))}</h2><h3>${esc(t('friend_signs'))}</h3>${bullets('friend_alc_signs')}<h3>${esc(t('friend_do'))}</h3>${bullets('friend_alc_do')}
  <h2>${esc(t('friend_drug_t'))}</h2><h3>${esc(t('friend_signs'))}</h3>${bullets('friend_drug_signs')}<h3>${esc(t('friend_do'))}</h3>${bullets('friend_drug_do')}
  <h2>${esc(t('friend_law_t'))}</h2><p>${esc(t('friend_law_b'))}</p></div>
  <div class="dock clear"><a class="btn r" href="tel:911">${esc(t('call_911'))}</a></div>`;
views.dating = () => `${top({ title: t('out_title') })}<h1 class="h-lg">${esc(t('dating_title'))}</h1>
  <div class="pad">
  <div class="card" style="margin:12px 0 0"><h2 class="h-md">${esc(t('dating_lir_t'))}</h2><p class="note">${esc(t('dating_lir_d'))}</p>
    <div class="stack mt"><a class="btn y" href="tel:18663319474">${esc(t('dating_lir_call'))}</a><a class="btn" href="${esc(smsUrl(['22522'], 'LOVEIS'))}">${esc(t('dating_lir_text'))}</a><a class="btn" href="${LOVE_IS_RESPECT}" target="_blank" rel="noopener">${esc(t('dating_lir_web'))}</a></div></div>
  <div class="card" style="margin:12px 0 0"><h2 class="h-md">${esc(t('dating_rainn_t'))}</h2><p class="note">${esc(t('dating_rainn_d'))}</p>
    <div class="stack mt"><a class="btn y" href="tel:18006564673">${esc(t('dating_rainn_call'))}</a><a class="btn" href="${esc(smsUrl(['64673'], 'HOPE'))}">${esc(t('dating_rainn_text'))}</a><a class="btn" href="${getLang() === 'es' ? RAINN_ES : RAINN}" target="_blank" rel="noopener">${esc(t('dating_rainn_web'))}</a></div></div>
  </div>
  <div class="pad guide"><h2>${esc(t('dating_ok_t'))}</h2>${bullets('dating_ok')}<h2>${esc(t('dating_bad_t'))}</h2>${bullets('dating_bad')}
  <p style="font:800 18px/1.35 Archivo">${esc(t('dating_never'))}</p></div><div style="height:30px"></div>`;

// ----- parent pages -----
function parentMap(points) {
  const el = document.getElementById('map'); if (!el || !points.length) return;
  S.map = makeMap(el, { center: points[0], zoom: 14 });
  if (S.map) { setPoints(S.map, 'pp', points); S.map.once('load', () => fit(S.map, points, 16)); }
}
views.p = (data) => {
  const d = decodeData(data);
  if (!d || !d.k) return `${top()}<h1 class="h-lg">${esc(t('p_bad_link'))}</h1>`;
  if (d.l && d.l !== getLang() && !S.langChosen) setLang(d.l);
  const name = d.n || t('msg_someone');
  const title = { a: t('p_alert_from', { name }), alert: t('p_alert_from', { name }), uneasy: t('p_status_from', { name }), ride: t('p_status_from', { name }), using: t('p_status_from', { name }), unsafe: t('p_status_from', { name }), update: t('p_update_from', { name }), come: t('p_come_from', { name }), arrived: t('p_arrived', { name }) }[d.k] || t('p_alert_from', { name });
  const has = typeof d.la === 'number';
  S.parentPts = [];
  if (has) S.parentPts.push({ k: 'teen', lat: d.la, lon: d.lo });
  if (d.d) S.parentPts.push({ k: 'dest', lat: d.d.la, lon: d.d.lo });
  if (d.s) S.parentPts.push({ k: 'spot', lat: d.s.la, lon: d.s.lo });
  return `${has || d.d || d.s ? `<div class="map tall" id="map" role="region" aria-label="${esc(t('map_label_p'))}"></div>` : ''}
  <div class="over-map">${top({ back: false })}</div>
  <div class="pad mt"><span class="kick">${esc(t('p_parent_view'))} · ${esc(fmtTime(d.t || Date.now(), getLang()))}</span>
  <h1 class="h-md" style="font-size:28px;margin-top:6px;${d.k === 'arrived' ? '' : 'color:var(--red)'}">${esc(title)}</h1>
  ${has ? `<div class="rowx"><span>${esc(t('p_located', { ago: agoText(t, Date.now() - (d.t || Date.now())) }))}<small>${d.ac ? esc(t('p_accuracy', { m: d.ac })) : ''}</small></span></div>` : `<p class="note">${esc(t('p_no_location'))}</p>`}
  ${d.d ? `<div class="rowx"><span>${esc(t('p_heading'))}<small>${esc(d.d.n)}${d.d.a ? ', ' + esc(d.d.a) : ''}</small></span><span class="dot" style="background:var(--green)"></span></div>` : ''}
  ${d.s ? `<div class="rowx"><span>${esc(t('p_spot'))}<small>${esc(t('p_spot_if'))}: ${esc(d.s.n)}${d.s.a ? ', ' + esc(d.s.a) : ''}</small></span><span class="dot d-ez"></span></div>` : ''}
  <div class="stack mt">
    ${has ? `<a class="btn y" href="${esc(directionsLink(d.la, d.lo))}" target="_blank" rel="noopener">${esc(t('p_directions', { name }))}</a>
    <div class="row2"><a class="btn" href="${esc(uberLink(d.la, d.lo, name))}" target="_blank" rel="noopener">${esc(t('p_uber'))}</a><a class="btn" href="${esc(lyftLink(d.la, d.lo))}">${esc(t('p_lyft'))}</a></div>
    <p class="note" style="margin:0">${esc(t('p_ride_note'))}</p>` : ''}
    <a class="btn k" href="tel:911">${esc(t('call_911'))}</a>
    <a class="btn" href="#/guide">${esc(t('p_guide'))}</a></div></div><div style="height:30px"></div>`;
};

views.agree = (data) => {
  const d = decodeData(data);
  if (!d || !d.s) return `${top()}<h1 class="h-lg">${esc(t('p_bad_link'))}</h1>`;
  if (d.l && !S.langChosen) setLang(d.l);
  const name = d.n || t('msg_someone');
  S.parentPts = [{ k: 'spot', lat: d.s.la, lon: d.s.lo }];
  return `${top({ back: false })}<div class="pad"><span class="kick" style="color:var(--blue)">${esc(t('p_parent_view'))}</span></div>
  <h1 class="h-lg">${esc(t('p_agree_title', { name }))}</h1><div class="pad"><p class="note" style="font-size:16px">${esc(t('p_agree_body', { name }))}</p></div>
  <div style="background:var(--yel);padding:16px 18px;border-top:4px solid #111;border-bottom:4px solid #111" class="mt"><span class="kick">${esc(t('p_spot'))}</span>
  <div style="font:900 28px/1.05 Archivo;text-transform:uppercase;margin-top:6px">${esc(d.s.n)}</div><div style="font:700 14px Archivo;margin-top:8px">${esc(d.s.a || '')}</div></div>
  <div class="map" id="map" role="region" aria-label="${esc(t('map_label'))}" style="height:30vh;border-top:0"></div>
  <div class="pad mt"><div class="rowx" style="border-top:0;padding-top:0"><span>${esc(t('p_agree_q'))}<small>${esc(t('p_agree_q_sub'))}</small></span></div></div>
  <div class="dock clear stack"><a class="btn g" href="${esc(smsUrl([], t('p_reply_yes', { spot: d.s.n })))}">${esc(t('p_agree_yes'))}</a>
  <a class="btn" href="${esc(smsUrl([], t('p_reply_other')))}">${esc(t('p_agree_other'))}</a>
  <a class="btn" href="${esc(directionsLink(d.s.la, d.s.lo))}" target="_blank" rel="noopener">${esc(t('place_directions'))}</a></div>`;
};

views.guide = () => `${top({ title: t('tile_guide') })}<h1 class="h-lg">${esc(t('guide_title'))}</h1>
  <div class="pad guide">${[1, 2, 3, 4, 5, 6, 7].map((i) => `<h2>${esc(t(`guide_${i}_t`))}</h2><p>${esc(t(`guide_${i}_b`))}</p>`).join('')}</div>
  <div class="dock clear stack mt2"><a class="btn y" href="#/setup">${esc(t('guide_setup_btn'))}</a></div>`;

views.about = () => `${top({ title: t('about_title') })}<h1 class="h-lg">${esc(APP_NAME)}</h1>
  <div class="pad guide"><p>${esc(t('about_body', { app: APP_NAME }))}</p><p class="note">${esc(t('about_age'))} ${esc(t('about_pilot', { v: VERSION }))}</p>
  <h2>${esc(t('about_privacy_t'))}</h2><p>${esc(t('about_privacy'))}</p><p><a href="/privacy/${getLang() === 'es' ? '#es' : ''}">${esc(t('about_policy'))}</a></p>
  <h2>${esc(t('about_data_t'))}</h2><p>${esc(t('about_data'))}</p></div>
  <div class="dock clear stack mt2"><a class="btn" href="${SITE}" target="_blank" rel="noopener">${esc(t('about_website'))}</a><button class="btn r" data-act="wipe">${esc(t('about_delete'))}</button></div>`;

// ---------- router ----------
function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [route, ...rest] = h.split('/');
  return { route: route || 'home', args: rest };
}
const PUBLIC = new Set(['p', 'agree', 'setup', 'guide', 'join', 'about']);

function render() {
  S.nav = (S.nav || 0) + 1;
  destroyMap();
  if (S.cool) { clearInterval(S.cool); S.cool = null; }
  const { route, args } = parseHash();
  if (!store.get('ageOk', false) && !PUBLIC.has(route)) { $app.innerHTML = views.welcome(); afterRender('welcome'); return; }
  const map = { home: views.home, alert: views.alert, come: views.come, people: views.people, setup: views.setup, join: views.join, places: views.places,
    'spot-pick': views.spotpick, spot: views.spot, cool: views.cool, ground: views.ground, respond: views.respond, work: views.work, talk: views.talk,
    report: views.report, timer: views.timer, out: views.out, plan: views.plan, code: views.code, friend: views.friend, dating: views.dating, p: views.p, agree: views.agree, guide: views.guide, about: views.about };
  const fn = map[route] || views.home;
  if (route !== 'report') S.report = { photos: [] };
  if (route !== 'work') S.work = null;
  $app.innerHTML = fn(...args);
  window.scrollTo(0, 0);
  afterRender(route);
  const h = $app.querySelector('h1'); if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
}

function afterRender(route) {
  if (route === 'alert') wireHold();
  if (route === 'places') mountPlacesMap('list');
  if (route === 'spot-pick') mountPlacesMap('pick');
  if (route === 'cool') runCool();
  if (route === 'timer') tickTimer();
  if ((route === 'p' || route === 'agree') && S.parentPts && S.parentPts.length) parentMap(S.parentPts);
}

// ---------- events ----------
document.addEventListener('click', async (e) => {
  const go = e.target.closest('[data-go]'); if (go) { location.hash = go.dataset.go; return; }
  const el = e.target.closest('[data-act]'); if (!el) return;
  const act = el.dataset.act;
  if (act === 'lang') { setLang(getLang() === 'en' ? 'es' : 'en'); S.langChosen = true; store.set('lang', getLang()); render(); return; }
  if (act === 'back') { if (S.nav > 1) history.back(); else location.hash = '#/'; return; }
  if (act === 'age-ok') { store.set('ageOk', true); location.hash = '#/'; render(); return; }
  if (act === 'age-parent') { location.hash = '#/guide'; return; }
  if (act === 'share-last' || act === 'share-text') {
    const text = S.lastMessage || '';
    if (navigator.share) { try { await navigator.share({ text }); } catch { /* cancelled */ } } else { copy(text); }
    return;
  }
  if (act === 'arrived') { await sendKind('arrived', document.getElementById('alert-status')); return; }
  if (act === 'update') { await sendKind('update', document.getElementById('alert-status')); return; }
  if (act === 'status-send') { await sendKind(el.dataset.k, document.getElementById('out-status')); document.getElementById('out-status').scrollIntoView({ behavior: 'smooth' }); return; }
  if (act === 'code-send') { const body = codeWord(); if (!body) return; S.lastMessage = body; openApp(smsUrl(numbersToAlert(), body)); return; }
  if (act === 'code-send-loc') {
    const st = document.getElementById('code-status'); if (st) st.innerHTML = `<div class="status">${esc(t('alert_locating'))}</div>`;
    const loc = await locate(); const body = codeWord() + (loc ? '\n' + mapsLink(loc.lat, loc.lon) : '');
    if (st) st.innerHTML = loc ? '' : `<div class="status">${esc(t('alert_no_loc'))}</div>`;
    S.lastMessage = body; openApp(smsUrl(numbersToAlert(), body)); return;
  }
  if (act === 'code-tell') { const body = t('msg_code_setup', { name: myName() || t('msg_someone'), code: codeWord() }); S.lastMessage = body; openApp(smsUrl(numbersToAlert(), body)); return; }
  if (act === 'home-safe') {
    store.set('timer', null); clearInterval(S.timerTick); cancelTimerNotice();
    const body = t('msg_home', { name: myName() || t('msg_someone'), time: fmtTime(Date.now(), getLang()) });
    S.lastMessage = body; render(); openApp(smsUrl(numbersToAlert(), body)); return;
  }
  if (act === 'come-send') { await sendKind('come', document.getElementById('come-status')); return; }
  if (act === 'person-del') { const p = people(); p.splice(+el.dataset.i, 1); store.set('people', p); render(); return; }
  if (act === 'join-save') { const d = S.joinData; store.set('people', d.p.slice(0, 3)); if (d.n && !myName()) store.set('name', d.n); store.set('ageOk', true); toast('✓'); location.hash = '#/people'; return; }
  if (act === 'filter') { S.filter = el.dataset.f; document.querySelectorAll('[data-act=filter]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.f === S.filter))); renderPlaceList('list'); return; }
  if (act === 'find-me') { const l = await locate(); if (!l) toast(t('alert_no_loc')); renderPlaceList(location.hash.startsWith('#/spot-pick') ? 'pick' : 'list'); return; }
  if (act === 'go-here') { const p = S.places[+el.dataset.i]; S.dest = { n: p.n, a: [p.a, p.c].filter(Boolean).join(', '), lat: p.lat, lon: p.lon }; renderPlaceList('list'); toast(t('place_going') + ': ' + p.n); return; }
  if (act === 'pick-spot') {
    const p = S.places[+el.dataset.i]; const s = spots();
    s[S.pickSlot] = { n: p.n, a: [p.a, p.c].filter(Boolean).join(', '), lat: p.lat, lon: p.lon, k: p.k, status: 'waiting', at: Date.now() };
    store.set('spots', s); location.hash = '#/spot'; return;
  }
  if (act === 'spot-send') {
    const s = spots()[el.dataset.k]; if (!s) return;
    const link = `${LINK_BASE}/#/agree/${encodeData({ n: myName(), s: mini(s), l: getLang() })}`;
    const body = t('msg_spot_ask', { name: myName() || t('msg_someone'), spot: s.n + (s.a ? `, ${s.a}` : ''), link });
    S.lastMessage = body; openApp(smsUrl(numbersToAlert(), body)); return;
  }
  if (act === 'spot-agreed') {
    const key = el.dataset.k; const s = spots(); const sel = document.getElementById('who-' + key);
    s[key] = { ...s[key], status: 'agreed', by: sel ? sel.value : '', agreedAt: Date.now() }; store.set('spots', s); render(); return;
  }
  if (act === 'ground') { location.hash = '#/ground'; return; }
  if (act === 'w-start') { workState().step = 1; render(); return; }
  if (act === 'w-ok') { const w = workState(); w.ok[el.dataset.side] = !w.ok[el.dataset.side]; workAdvanceIfBoth(); render(); return; }
  if (act === 'w-heard') { const w = workState(); w.step += 1; render(); return; }
  if (act === 'w-chip') {
    const w = workState(); const side = el.dataset.side; const k = el.dataset.k; const bucket = w.step === 7 ? w.deal : w.needs;
    bucket[side] = bucket[side].includes(k) ? bucket[side].filter((x) => x !== k) : [...bucket[side], k]; w.ok[side] = false; render(); return;
  }
  if (act === 'w-restart') { S.work = null; workState().step = 1; render(); return; }
  if (act === 'w-quit') { S.work = null; location.hash = '#/'; return; }
  if (act === 'timer-min') { S.timerMin = +el.dataset.m; document.querySelectorAll('[data-act=timer-min]').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.m === S.timerMin))); return; }
  if (act === 'timer-start') {
    const min = S.timerMin || 20; const place = (document.getElementById('tw') || {}).value || '';
    const end = Date.now() + min * 60000; store.set('timer', { end, place });
    if (isNative) scheduleTimerNotice(end, APP_NAME, t('timer_up') + (place ? ` (${place})` : ''));
    else { try { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); } catch { /* ignore */ } }
    if ((document.getElementById('ttell') || {}).checked && people().length) {
      const body = t('msg_timer_start', { name: myName() || t('msg_someone'), place: place || '?', eta: fmtTime(end, getLang()) });
      S.lastMessage = body; render(); openApp(smsUrl(numbersToAlert(), body)); return;
    }
    render(); return;
  }
  if (act === 'timer-safe') { store.set('timer', null); clearInterval(S.timerTick); cancelTimerNotice(); location.hash = '#/'; return; }
  if (act === 'timer-cancel') { store.set('timer', null); clearInterval(S.timerTick); cancelTimerNotice(); render(); return; }
  if (act === 'report-share') {
    const text = reportText(); const files = S.report.photos;
    try {
      if (navigator.canShare && files.length && navigator.canShare({ files })) await navigator.share({ title: t('report_heading'), text, files });
      else if (navigator.share) await navigator.share({ title: t('report_heading'), text });
      else toast(t('share_unsupported'));
    } catch { /* cancelled */ }
    return;
  }
  if (act === 'report-copy') { copy(reportText()); return; }
  if (act === 'report-text') { openApp(smsUrl(numbersToAlert(), reportText())); return; }
  if (act === 'wipe') { if (confirm(t('about_delete_q'))) { store.clear(); cancelTimerNotice(); S.dest = null; toast(t('about_deleted')); location.hash = '#/'; render(); } }
});

document.addEventListener('submit', (e) => {
  const f = e.target; e.preventDefault();
  if (f.id === 'pform') {
    const phone = normPhone(f.querySelector('#pp').value); const name = f.querySelector('#pn').value.trim();
    if (!phone) { f.querySelector('#perr').textContent = t('people_bad_phone'); return; }
    const p = people(); if (p.length >= 3) return;
    p.push({ name: name.slice(0, 30), phone, rel: f.querySelector('#pr').value.trim().slice(0, 30) }); store.set('people', p); render();
  }
  if (f.id === 'sform') {
    const list = [];
    for (let i = 0; i < 3; i++) {
      const n = f.querySelector('#sn' + i).value.trim(); const raw = f.querySelector('#sp' + i).value.trim();
      if (!n && !raw) continue;
      const phone = normPhone(raw);
      if (!n || !phone) { f.querySelector('#serr').textContent = t('people_bad_phone'); return; }
      list.push({ name: n.slice(0, 30), phone, rel: f.querySelector('#sr' + i).value.trim().slice(0, 30) });
    }
    if (!list.length) { f.querySelector('#serr').textContent = t('people_bad_phone'); return; }
    f.querySelector('#serr').textContent = '';
    const link = `${LINK_BASE}/#/join/${encodeData({ n: f.querySelector('#st').value.trim().slice(0, 30), p: list })}`;
    let img = '';
    try { const qr = qrcode(0, 'M'); qr.addData(link); qr.make(); img = qr.createDataURL(6, 2); } catch { /* QR library missing: link still works */ }
    document.getElementById('code').innerHTML = `<h2 class="h-md pad mt2">${esc(t('ps_code_title'))}</h2>${img ? `<div class="qr"><img src="${img}" alt="QR code"></div>` : ''}
      <p class="note pad">${esc(t('ps_code_sub'))}</p><div class="linkbox">${esc(link)}</div>
      <div class="pad row2 mt"><button class="btn" data-copy="${esc(link)}">${esc(t('ps_copy'))}</button><a class="btn y" href="${esc(smsUrl([], link))}">${esc(t('ps_text_link'))}</a></div>`;
    document.getElementById('code').scrollIntoView({ behavior: 'smooth' });
  }
  if (f.id === 'codeform') { const v = f.querySelector('#cw').value.trim().slice(0, 80); if (!v) return; store.set('code', v); toast(t('code_saved')); render(); return; }
  if (f.id === 'planform') {
    const end = nextTime(f.querySelector('#pl-eta').value);
    if (!end) { f.querySelector('#plerr').textContent = t('plan_bad_eta'); return; }
    const where = f.querySelector('#pl-where').value.trim();
    const body = planMessage({ t, name: myName(), where, who: f.querySelector('#pl-who').value.trim(), how: t(f.querySelector('#pl-how').value),
      eta: fmtTime(end, getLang()), extra: f.querySelector('#pl-extra').value.trim() });
    if (f.querySelector('#pl-timer').checked) { store.set('timer', { end, place: where, plan: true }); tickTimer(); if (isNative) scheduleTimerNotice(end, APP_NAME, t('timer_up') + (where ? ` (${where})` : '')); }
    S.lastMessage = body; location.hash = '#/out'; openApp(smsUrl(numbersToAlert(), body)); return;
  }
  if (f.id === 'rform') {
    const r = S.report;
    Object.assign(r, { what: f.querySelector('#r-what').value, when: f.querySelector('#r-when').value, where: f.querySelector('#r-where').value,
      who: f.querySelector('#r-who').value, seen: f.querySelector('#r-seen').value, threat: f.querySelector('#r-threat').checked });
    document.getElementById('rout').innerHTML = `<div class="card"><pre style="white-space:pre-wrap;font:600 15px/1.45 Archivo;margin:0">${esc(reportText())}</pre></div>
      ${r.threat ? `<p class="notice mt" style="border-top:3px solid #111">${esc(t('report_threat_note'))}</p>` : ''}
      <div class="pad stack mt"><button class="btn y" data-act="report-share">${esc(t('report_send'))}</button>
      <div class="row2"><button class="btn" data-act="report-text">${esc(t('report_text'))}</button><button class="btn" data-act="report-copy">${esc(t('report_copy'))}</button></div></div>`;
    document.getElementById('rout').scrollIntoView({ behavior: 'smooth' });
  }
});

document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.id === 'myname') store.set('name', el.value.trim().slice(0, 30));
  if (el.id === 'alerts-on') { store.set('alertsOn', el.checked); render(); }
  if (el.id === 'area') { const a = AREAS.find((x) => x.id === el.value); if (a) { S.area = a; S.loc = null; renderPlaceList(location.hash.startsWith('#/spot-pick') ? 'pick' : 'list'); } }
  if (el.id === 'r-photos') { S.report.photos = Array.from(el.files || []); }
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'q') { S.pickQuery = e.target.value; clearTimeout(S.qT); S.qT = setTimeout(() => renderPlaceList('pick'), 200); }
});
document.addEventListener('click', (e) => { const c = e.target.closest('[data-copy]'); if (c) copy(c.dataset.copy); });

function copy(text) {
  const done = () => toast(t('ps_copied'));
  if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, () => {}); else done();
}

window.addEventListener('hashchange', render);
window.addEventListener('online', () => { if (location.hash.startsWith('#/places') || location.hash === '' || location.hash === '#/') render(); });
window.addEventListener('offline', () => { if (location.hash.startsWith('#/places') || location.hash === '' || location.hash === '#/') render(); });
if (store.get('timer', null)) tickTimer();
render();
listenForShortcuts((h) => { location.hash = h; });

if (!isNative && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('/sw.js').catch(() => {});
