// Unit tests: translations and pure helpers. Run: node test/unit.mjs <app dir>
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const app = process.argv[2];
const { STRINGS, t, setLang } = await import(pathToFileURL(path.join(app, 'assets/js/i18n.js')));
const U = await import(pathToFileURL(path.join(app, 'assets/js/util.js')));
const { SCENARIOS, NEEDS, DEALS } = await import(pathToFileURL(path.join(app, 'assets/js/content.js')));
globalThis.document = { documentElement: {} };
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

// every key in both languages, same placeholders
const en = Object.keys(STRINGS.en), es = Object.keys(STRINGS.es);
for (const k of en) ok(k in STRINGS.es, `missing es: ${k}`);
for (const k of es) ok(k in STRINGS.en, `missing en: ${k}`);
for (const k of en) {
  const ph = (s) => [...new Set(s.match(/\{\w+\}/g) || [])].sort().join();
  ok(ph(STRINGS.en[k]) === ph(STRINGS.es[k]), `placeholders differ: ${k}`);
  ok(!/—/.test(STRINGS.en[k]) && !/—/.test(STRINGS.es[k]), `em dash in ${k}`);
}
for (const s of SCENARIOS) { ok(s.title.en && s.title.es, s.id); for (const st of s.steps) for (const f of ['t', 'b', 'say', 'skip']) ok(st[f].en && st[f].es, `${s.id} ${f}`); }
for (const k of [...NEEDS, ...DEALS]) ok(STRINGS.en[k] && STRINGS.es[k], k);

// helpers
const obj = { n: 'José', s: { n: 'Food Lion', la: 35.9, lo: -78.9 }, p: [{ name: 'Mamá', phone: '+19195550100' }] };
assert.deepEqual(U.decodeData(U.encodeData(obj)), obj); n++;
ok(!/[+/=]/.test(U.encodeData(obj)), 'base64url');
ok(U.decodeData('not-valid***') === null, 'bad decode');
ok(U.normPhone('(919) 555-0100') === '+19195550100', 'phone');
ok(U.normPhone('1-919-555-0100') === '+19195550100', 'phone 11');
ok(U.normPhone('555-0100') === '' && U.normPhone('019-555-0100') === '', 'bad phone');
ok(U.smsUrl(['+19195550100', '+19195550101'], 'hi you', true) === 'sms:/open?addresses=+19195550100,+19195550101&body=hi%20you', 'ios group');
ok(U.smsUrl(['+19195550100'], 'hi', true) === 'sms:+19195550100&body=hi', 'ios one');
ok(U.smsUrl(['+19195550100', '+19195550101'], 'hi', false) === 'sms:+19195550100,+19195550101?body=hi', 'android');
ok(U.smsUrl([], 'hi', false) === 'sms:?body=hi', 'no recipients');
ok(U.isIOS('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 5) && !U.isIOS('Mozilla/5.0 (Linux; Android 14)', 5), 'ios detect');
ok(U.uberLink(35.99, -78.9, 'Jay').startsWith('https://m.uber.com/ul/?action=setPickup&pickup%5Blatitude%5D=35.990000'), 'uber');
ok(Math.abs(U.miles({ lat: 35.994, lon: -78.8986 }, { lat: 35.7796, lon: -78.6382 }) - 20.9) < 1.5, 'miles Durham-Raleigh');
ok(U.esc('<a href="x">') === '&lt;a href=&quot;x&quot;&gt;', 'escape');
setLang('en');
const m = U.alertMessage({ t, kind: 'alert', name: 'Jay', ts: Date.UTC(2026, 11, 3, 21, 12), lang: 'en', loc: { lat: 35.99412, lon: -78.89861 }, dest: { n: 'Library' }, spot: { n: 'Food Lion', a: '1 Main St' }, viewLink: 'https://x/#/p/abc' });
ok(m.includes('ALERT from Jay') && m.includes('https://maps.google.com/?q=35.99412,-78.89861') && m.includes('heading to: Library') && m.includes('Food Lion, 1 Main St') && m.includes('https://x/#/p/abc'), 'alert text');
const m2 = U.alertMessage({ t, kind: 'alert', name: '', ts: Date.now(), lang: 'en', loc: null, dest: null, spot: null, viewLink: '' });
ok(m2.includes('ALERT from someone') && m2.includes('could not find my location'), 'alert no loc');
ok(U.alertMessage({ t, kind: 'arrived', name: 'Jay', ts: Date.now(), lang: 'en', dest: { n: 'Library' } }).includes('Jay has arrived at Library'), 'arrived');
setLang('es');
ok(U.alertMessage({ t, kind: 'come', name: 'Jay', ts: Date.now(), lang: 'es', loc: { lat: 1, lon: 2 } }).startsWith('¿Puedes venir por mí?'), 'come es');
ok(JSON.stringify(U.mini({ n: 'A', a: 'B', lat: 35.123456, lon: -78.987654 })) === '{"n":"A","a":"B","la":35.12346,"lo":-78.98765}', 'mini');

// going out
setLang('en');
for (const k of U.STATUS_KINDS) { const m = U.alertMessage({ t, kind: k, name: 'Jay', ts: Date.now(), lang: 'en', loc: { lat: 35.9, lon: -78.9 }, viewLink: 'https://x/#/p/a' }); ok(m.startsWith('Jay:') && m.includes('maps.google.com') && m.includes('https://x/#/p/a'), 'status ' + k); }
ok(U.alertMessage({ t, kind: 'unsafe', name: 'Jay', ts: Date.now(), lang: 'en' }).includes('call 911'), 'unsafe says 911');
const pm = U.planMessage({ t, name: 'Jay', where: 'Movie theater', who: 'Sam', how: 'Uber or Lyft', eta: '10:30 PM', extra: 'Blue Honda ABC-1234' });
ok(pm.includes('Jay is going out') && pm.includes('Movie theater') && pm.includes('Sam') && pm.includes('Blue Honda ABC-1234') && pm.includes('If you do not hear from me by 10:30 PM'), 'plan text');
ok(!U.planMessage({ t, name: '', where: '', who: '', how: '', eta: '9:00 PM' }).includes('Details'), 'plan no extra');
const base = new Date(2026, 11, 3, 20, 0).getTime();
ok(new Date(U.nextTime('22:30', base)).getHours() === 22 && new Date(U.nextTime('22:30', base)).getDate() === 3, 'later today');
ok(new Date(U.nextTime('01:15', base)).getDate() === 4, 'after midnight is tomorrow');
ok(U.nextTime('', base) === null && U.nextTime('25x', base) === null, 'bad time');
setLang('es'); ok(U.alertMessage({ t, kind: 'ride', name: 'Ana', ts: Date.now(), lang: 'es' }).startsWith('Ana: necesito'), 'status es');
for (const k of ['friend_alc_signs', 'friend_alc_do', 'friend_drug_signs', 'friend_drug_do', 'dating_ok', 'dating_bad']) ok(STRINGS.en[k].split('|').length === STRINGS.es[k].split('|').length, 'list length ' + k);
console.log(`unit tests: ${n} checks passed`);
