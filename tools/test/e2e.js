// End-to-end tests in a phone-sized Chromium. Run with the local server on :8790.
const { chromium } = require('playwright');
const assert = require('assert');
const fs = require('fs');
const BASE = 'http://localhost:8790/';
let passed = 0;
const step = async (name, fn) => { await fn(); passed++; console.log('  ok', name); };

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 35.9940, longitude: -78.8986, accuracy: 15 }, permissions: ['geolocation'], locale: 'en-US' });
  const p = await ctx.newPage();
  const errs = [], ext = [];
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  p.on('pageerror', (e) => errs.push('PAGEERR ' + e.message));
  p.on('request', (r) => { const u = new URL(r.url()); if (/^https?:/.test(u.protocol) && !['localhost', '127.0.0.1'].includes(u.hostname)) ext.push(r.url()); });
  // the app sets location.href = 'sms:...'; record it instead of leaving the page
  await ctx.addInitScript(() => { window.__sms = []; document.addEventListener('br:open', (e) => window.__sms.push(e.detail)); });

  const go = async (h, wait = 400) => { await p.goto(BASE + h); await p.waitForTimeout(wait); };
  const plain = (pg) => pg.evaluate(() => { const st = document.createElement('style'); st.textContent = '*{text-transform:none!important}'; document.head.appendChild(st); const r = document.getElementById('app').innerText; st.remove(); return r; });
  const text = () => plain(p);

  await step('age gate shows first and remembers', async () => {
    await go('');
    assert.match(await text(), /13 and older/);
    await p.click('[data-act=age-ok]'); await p.waitForTimeout(300);
    assert.match(await text(), /What do you need right now/i);
    await go('#/alert'); assert.match(await text(), /Hold to alert/i);
  });

  await step('my people: validation, max 3, name', async () => {
    await go('#/people');
    await p.fill('#myname', 'Jay'); await p.dispatchEvent('#myname', 'change');
    await p.fill('#pn', 'Mom'); await p.fill('#pp', '555-12'); await p.click('#pform button');
    assert.match(await p.textContent('#perr'), /10-digit/);
    const add = async (n, ph, r) => { await p.fill('#pn', n); await p.fill('#pp', ph); await p.fill('#pr', r); await p.click('#pform button'); await p.waitForTimeout(150); };
    await add('Mom', '(919) 555-0100', 'Mother'); await add('Grandma', '919.555.0101', 'Grandmother'); await add('Coach T', '19195550102', 'Coach');
    assert.equal(await p.locator('#pform').count(), 0);
    assert.match(await text(), /You have 3 people/);
    const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('br.people')));
    assert.deepEqual(saved.map((x) => x.phone), ['+19195550100', '+19195550101', '+19195550102']);
  });

  await step('safe places: list, filters, exchange zones, go here', async () => {
    await go('#/places', 2500);
    assert.match(await text(), /Durham Police Department/);
    await p.click('[data-act=filter][data-f=ez]'); await p.waitForTimeout(300);
    const t1 = await text(); assert.match(t1, /Exchange zone/); assert.doesNotMatch(t1, /Fire station ·/);
    await p.click('[data-act=filter][data-f=fire]'); await p.waitForTimeout(300);
    assert.match(await text(), /Fire station/);
    await p.selectOption('#area', 'raleigh'); await p.waitForTimeout(400);
    assert.match(await text(), /Near Raleigh/);
    await p.click('[data-act=filter][data-f=all]'); await p.waitForTimeout(200);
    await p.locator('[data-act=go-here]').first().click(); await p.waitForTimeout(200);
    assert.match(await text(), /Heading here/i);
    const dir = await p.locator('.place a.btn').first().getAttribute('href');
    assert.match(dir, /google\.com\/maps\/dir\/\?api=1&destination=35\.\d+,-78\.\d+/);
    assert.ok(await p.locator('.maplibregl-canvas').count() === 1, 'map canvas');
  });

  await step('meeting spot: search, pick, send, parent agrees', async () => {
    await go('#/spot'); await p.click('a[href="#/spot-pick/school"]'); await p.waitForTimeout(1500);
    await p.fill('#q', 'Food Lion'); await p.waitForTimeout(500);
    const first = p.locator('.place h3').first(); assert.match(await first.textContent(), /Food Lion/);
    await p.locator('[data-act=pick-spot]').first().click(); await p.waitForTimeout(300);
    assert.match(await text(), /Waiting/); assert.match(await text(), /not your meeting spot until/i);
    await p.click('[data-act=spot-send][data-k=school]'); await p.waitForTimeout(200);
    const sms = await p.evaluate(() => window.__sms.at(-1));
    assert.match(sms, /^sms:\+19195550100,\+19195550101,\+19195550102\?body=/);
    const body = decodeURIComponent(sms.split('body=')[1]);
    assert.match(body, /Jay picked a meeting spot/); const link = body.match(/http:\/\/localhost:8790\/#\/agree\/\S+/)[0];
    await p.click('[data-act=spot-agreed][data-k=school]'); await p.waitForTimeout(200);
    assert.match(await text(), /Agreed by Mom/);
    const parent = await ctx.newPage(); await parent.goto(link); await parent.waitForTimeout(1200);
    const pt = await plain(parent);
    assert.match(pt, /Jay picked a meeting spot/); assert.match(pt, /Food Lion/);
    const yes = await parent.locator('a.btn.g').getAttribute('href'); assert.match(decodeURIComponent(yes), /YES, Food Lion/);
    await parent.close();
  });

  await step('alert: hold 3 seconds builds a text with location, map link and parent link', async () => {
    await go('#/alert');
    assert.match(await text(), /Mom · Grandma · Coach T/);
    const box = await p.locator('#hold').boundingBox();
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await p.mouse.down(); await p.waitForTimeout(1200); await p.mouse.up();
    await p.waitForTimeout(400); assert.equal(await p.locator('#open-sms').count(), 0, 'short press must not alert');
    await p.mouse.down(); await p.waitForTimeout(3400); await p.mouse.up(); await p.waitForTimeout(1200);
    const href = await p.locator('#open-sms').getAttribute('href');
    assert.match(href, /^sms:\+19195550100,\+19195550101,\+19195550102\?body=/);
    const body = decodeURIComponent(href.split('body=')[1]);
    assert.match(body, /ALERT from Jay/); assert.match(body, /maps\.google\.com\/\?q=35\.99400,-78\.89860/);
    assert.match(body, /heading to:/); assert.match(body, /meeting spot: Food Lion/);
    const plink = body.match(/http:\/\/localhost:8790\/#\/p\/\S+/)[0];
    const auto = await p.evaluate(() => window.__sms.length); assert.ok(auto >= 2, 'tried to open text app automatically');
    await p.click('[data-act=arrived]'); await p.waitForTimeout(400);
    assert.match(decodeURIComponent(await p.locator('#open-sms').getAttribute('href')), /Jay has arrived at/);
    const parent = await ctx.newPage(); await parent.goto(plink); await parent.waitForTimeout(2500);
    const pt = await plain(parent);
    assert.match(pt, /Alert from Jay/i); assert.match(pt, /Heading to/); assert.match(pt, /Food Lion/);
    const uber = await parent.locator('a', { hasText: 'Uber' }).getAttribute('href');
    assert.match(uber, /^https:\/\/m\.uber\.com\/ul\/\?action=setPickup&pickup%5Blatitude%5D=35\.994/);
    assert.match(await parent.locator('a', { hasText: 'Lyft' }).getAttribute('href'), /^lyft:\/\/ridetype\?id=lyft&pickup\[latitude\]=35\.994/);
    assert.ok(await parent.locator('.maplibregl-canvas').count() === 1, 'parent map');
    await parent.screenshot({ path: 'shots/e2e-parent.png' });
    await parent.close();
  });

  await step('alert without location still works', async () => {
    const c2 = await b.newContext({ viewport: { width: 390, height: 844 }, permissions: [] });
    const q = await c2.newPage(); await q.goto(BASE); await q.evaluate(() => localStorage.setItem('br.ageOk', 'true'));
    await q.goto(BASE + '#/come'); await q.click('[data-act=come-send]'); await q.waitForTimeout(11000);
    const href = await q.locator('#open-sms').getAttribute('href');
    assert.match(decodeURIComponent(href), /could not find my location/); assert.match(href, /^sms:\?body=/);
    await c2.close();
  });

  await step('parent setup code, teen joins', async () => {
    const c3 = await b.newContext({ viewport: { width: 390, height: 844 } }); const q = await c3.newPage();
    await q.goto(BASE + '#/setup'); await q.waitForTimeout(300);
    await q.fill('#st', 'Ana'); await q.fill('#sn0', 'Papá'); await q.fill('#sp0', '919-555-0199'); await q.fill('#sr0', 'Father');
    await q.click('#sform button'); await q.waitForTimeout(300);
    assert.ok(await q.locator('.qr img').count() === 1, 'QR shown');
    const link = await q.textContent('.linkbox'); assert.match(link, /#\/join\//);
    await q.goto(link); await q.waitForTimeout(300); assert.match(await q.innerText('#app'), /Papá/);
    await q.click('[data-act=join-save]'); await q.waitForTimeout(400);
    const saved = await q.evaluate(() => ({ p: JSON.parse(localStorage.getItem('br.people')), n: JSON.parse(localStorage.getItem('br.name')) }));
    assert.equal(saved.p[0].phone, '+19195550199'); assert.equal(saved.n, 'Ana');
    await c3.close();
  });


  await step('going out: plan, timer, code word, quick status, home safe', async () => {
    await go('#/'); assert.match(await text(), /Going out/); await p.click('a[href="#/out"]'); await p.waitForTimeout(250);
    assert.match(await text(), /Set up a code word first/);
    await p.click('a[href="#/plan"]'); await p.waitForTimeout(200);
    await p.click('#planform button'); await p.waitForTimeout(150);
    assert.equal(await p.evaluate(() => window.__sms.length > 0 && window.__sms.at(-1).includes('going%20out')), false, 'needs a time first');
    await p.fill('#pl-where', 'Movie theater'); await p.fill('#pl-who', 'Sam'); await p.selectOption('#pl-how', 'plan_how_ride');
    await p.fill('#pl-eta', '23:30'); await p.fill('#pl-extra', 'Blue Honda ABC-1234'); await p.click('#planform button'); await p.waitForTimeout(400);
    const plan = decodeURIComponent(await p.evaluate(() => window.__sms.at(-1)));
    assert.match(plan, /^sms:\+19195550100,\+19195550101,\+19195550102\?body=Jay is going out\. Where: Movie theater\. With: Sam\. Getting home: Uber or Lyft\. Home by: 11:30\sPM/);
    assert.match(plan, /Blue Honda ABC-1234/); assert.match(plan, /If you do not hear from me by 11:30\sPM, call me/);
    assert.match(await text(), /Your going-out plan is on/);
    const tm = await p.evaluate(() => JSON.parse(localStorage.getItem('br.timer'))); assert.ok(tm.plan && tm.place === 'Movie theater');
    assert.equal(await p.evaluate(() => Object.keys(localStorage).some((k) => (localStorage.getItem(k) || '').includes('Sam') || (localStorage.getItem(k) || '').includes('ABC-1234'))), false, 'plan details not saved');
    await p.click('a[href="#/code"]'); await p.waitForTimeout(200);
    await p.fill('#cw', 'Did you feed the dog?'); await p.click('#codeform button'); await p.waitForTimeout(250);
    await p.click('[data-act=code-tell]'); await p.waitForTimeout(100);
    assert.match(decodeURIComponent(await p.evaluate(() => window.__sms.at(-1))), /Jay set up a code word\. If I text you "Did you feed the dog\?", it means: call me right away/);
    await p.click('[data-act=code-send]'); await p.waitForTimeout(100);
    assert.equal(decodeURIComponent(await p.evaluate(() => window.__sms.at(-1))), 'sms:+19195550100,+19195550101,+19195550102?body=Did you feed the dog?');
    await p.click('[data-act=code-send-loc]'); await p.waitForTimeout(1200);
    assert.match(decodeURIComponent(await p.evaluate(() => window.__sms.at(-1))), /body=Did you feed the dog\?\nhttps:\/\/maps\.google\.com\/\?q=35\.99400,-78\.89860$/);
    await go('#/out'); await p.click('[data-act=code-send]'); await p.waitForTimeout(100);
    assert.match(decodeURIComponent(await p.evaluate(() => window.__sms.at(-1))), /body=Did you feed the dog\?$/);
    await p.click('[data-act=status-send][data-k=using]'); await p.waitForTimeout(1500);
    const st = decodeURIComponent(await p.locator('#open-sms').getAttribute('href'));
    assert.match(st, /Jay: someone here is drunk or high/); assert.match(st, /maps\.google\.com/);
    const plink = st.match(/http:\/\/localhost:8790\/#\/p\/\S+/)[0];
    const parent = await ctx.newPage(); await parent.goto(plink); await parent.waitForTimeout(800);
    assert.match(await plain(parent), /Jay needs you/); await parent.close();
    await p.click('[data-act=home-safe]'); await p.waitForTimeout(300);
    assert.match(decodeURIComponent(await p.evaluate(() => window.__sms.at(-1))), /Jay is home safe/);
    assert.equal(await p.evaluate(() => localStorage.getItem('br.timer')), 'null');
    assert.doesNotMatch(await text(), /Your going-out plan is on/);
  });

  await step('friend in trouble and dating help have verified numbers', async () => {
    await go('#/friend'); const ft = await text(); assert.match(ft, /fewer than 8 breaths/); assert.match(ft, /naloxone/i); assert.match(ft, /NC law protects people under 21/);
    await go('#/dating'); const hrefs = await p.$$eval('a', (as) => as.map((a) => a.getAttribute('href')));
    for (const h of ['tel:18663319474', 'sms:22522?body=LOVEIS', 'tel:18006564673', 'sms:64673?body=HOPE', 'https://rainn.org/hotline', 'https://www.loveisrespect.org/get-relationship-help/']) assert.ok(hrefs.includes(h), h);
  });

  await step('work it out: both sides through to a deal', async () => {
    await go('#/work'); await p.click('[data-act=w-start]'); await p.waitForTimeout(150);
    const both = async () => { await p.click('[data-act=w-ok][data-side=a]'); await p.click('[data-act=w-ok][data-side=b]'); await p.waitForTimeout(100); };
    await both(); await both(); // rules, breathe
    await p.click('[data-act=w-heard][data-side=b]'); await p.click('[data-act=w-heard][data-side=a]');
    await p.click('[data-act=w-chip][data-side=a][data-k=need_respect]'); await p.click('[data-act=w-chip][data-side=b][data-k=need_respect]');
    await both();
    assert.match(await text(), /Here is what you both want/i); assert.match(await text(), /Respect/);
    await both();
    await p.click('[data-act=w-chip][data-side=a][data-k=deal_drop]'); await p.click('[data-act=w-chip][data-side=b][data-k=deal_drop]');
    await both();
    assert.match(await text(), /Deal made/i); assert.match(await text(), /We both drop it/);
  });

  await step('cool down counts and grounding opens', async () => {
    await go('#/cool', 2200); assert.match(await p.textContent('#ring'), /[1-3]/);
    await p.click('[data-act=ground]'); await p.waitForTimeout(200); assert.match(await text(), /5 things you can see/);
  });

  await step('before you respond walks the steps', async () => {
    await go('#/respond'); await p.click('a[href="#/respond/fight/0"]'); await p.waitForTimeout(150);
    assert.match(await text(), /Walking away is not losing/); await p.click('text=Next'); await p.waitForTimeout(150);
    assert.match(await text(), /Step 2 of 4/);
  });

  await step('record bullying builds a report and texts it', async () => {
    await go('#/report');
    await p.fill('#r-what', 'They posted my photo with mean comments.'); await p.fill('#r-when', 'Monday'); await p.selectOption('#r-where', 'report_where_online');
    await p.fill('#r-who', 'K.M.'); await p.check('#r-threat'); await p.click('#rform button'); await p.waitForTimeout(300);
    const t = await text(); assert.match(t, /Bullying report/); assert.match(t, /mean comments/); assert.match(t, /tell an adult today/i);
    await p.click('[data-act=report-text]'); await p.waitForTimeout(100);
    assert.match(decodeURIComponent(await p.evaluate(() => window.__sms.at(-1))), /Bullying report[\s\S]*K\.M\./);
    await go('#/'); await go('#/report'); assert.equal(await p.inputValue('#r-what'), '', 'report cleared after leaving');
  });

  await step('check-in timer: start, tell people, time up', async () => {
    await go('#/timer'); await p.fill('#tw', 'Library'); await p.click('[data-act=timer-min][data-m="10"]'); await p.click('[data-act=timer-start]'); await p.waitForTimeout(400);
    assert.match(decodeURIComponent(await p.evaluate(() => window.__sms.at(-1))), /started a check-in timer: going to Library/);
    assert.match(await text(), /cannot text anyone by itself/);
    await p.evaluate(() => localStorage.setItem('br.timer', JSON.stringify({ end: Date.now() - 1000, place: 'Library' })));
    await go('#/timer'); assert.match(await text(), /Time is up/i);
    await p.click('[data-act=timer-safe]'); await p.waitForTimeout(200);
    assert.equal(await p.evaluate(() => localStorage.getItem('br.timer')), 'null');
  });

  await step('talk to someone has the right numbers', async () => {
    await go('#/talk');
    const hrefs = await p.$$eval('a', (as) => as.map((a) => a.getAttribute('href')));
    for (const h of ['tel:911', 'sms:911?body=', 'tel:988', 'sms:988?body=', 'sms:741741?body=HOME']) assert.ok(hrefs.includes(h), h);
  });

  await step('Spanish everywhere, no missing words', async () => {
    await go('#/'); await p.click('[data-act=lang]'); await p.waitForTimeout(200);
    assert.match(await text(), /¿Qué necesitas ahora\?/);
    for (const r of ['', 'alert', 'places', 'spot', 'cool', 'respond', 'respond/online/2', 'work', 'talk', 'report', 'timer', 'come', 'people', 'guide', 'about', 'setup', 'out', 'plan', 'code', 'friend', 'dating']) {
      await go('#/' + r, r === 'places' ? 1200 : 250); const t = await text();
      assert.doesNotMatch(t, /\{\w+\}/, 'placeholder left on ' + r); assert.doesNotMatch(t, /\b[a-z]+_[a-z_]+\b/, 'raw key on ' + r);
    }
    await go('#/talk'); assert.ok((await p.$$eval('a', (as) => as.map((a) => a.getAttribute('href')))).includes('sms:741741?body=HOLA'));
    await p.click('[data-act=lang]'); await p.waitForTimeout(200);
  });

  await step('works on a 320px screen without sideways scrolling', async () => {
    await p.setViewportSize({ width: 320, height: 640 });
    for (const r of ['', 'alert', 'places', 'spot', 'work', 'talk', 'report', 'timer', 'people', 'setup', 'guide', 'out', 'plan', 'code', 'friend', 'dating']) {
      await go('#/' + r, r === 'places' ? 1200 : 250);
      const w = await p.evaluate(() => document.documentElement.scrollWidth); assert.ok(w <= 320, `${r} is ${w}px wide`);
    }
    await p.setViewportSize({ width: 390, height: 844 });
  });

  await step('accessibility: no serious or critical axe findings', async () => {
    const axe = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
    const bad = [];
    const ac = await b.newContext({ viewport: { width: 390, height: 844 }, bypassCSP: true, geolocation: { latitude: 35.994, longitude: -78.8986 }, permissions: ['geolocation'], args: undefined });
    const q = await ac.newPage(); await q.goto(BASE); await q.evaluate(() => { localStorage.setItem('br.ageOk', 'true'); localStorage.setItem('br.people', JSON.stringify([{ name: 'Mom', phone: '+19195550100', rel: 'Mother' }])); });
    for (const r of ['', 'alert', 'places', 'spot', 'cool', 'respond/face/1', 'work', 'talk', 'report', 'timer', 'people', 'guide', 'about', 'setup', 'out', 'plan', 'code', 'friend', 'dating']) {
      await q.goto(BASE + '#/' + r); await q.waitForTimeout(r === 'places' ? 1500 : 300); await q.addScriptTag({ content: axe });
      const res = await q.evaluate(async () => (await axe.run(document, { resultTypes: ['violations'] })).violations.filter((v) => ['serious', 'critical'].includes(v.impact)).map((v) => v.id + ':' + v.nodes.length));
      if (res.length) bad.push(`#/${r} ${res.join(',')}`);
    }
    await ac.close();
    assert.deepEqual(bad, []);
  });

  await step('works offline after first visit', async () => {
    await go('', 1500); await p.reload(); await p.waitForTimeout(1500);
    await ctx.setOffline(true); await p.reload(); await p.waitForTimeout(800);
    assert.match(await text(), /What do you need right now/i);
    await go('#/places', 1200); assert.match(await text(), /You are offline/); assert.match(await text(), /Police/);
    await ctx.setOffline(false);
  });

  await step('delete everything clears this phone', async () => {
    p.once('dialog', (d) => d.accept()); await go('#/about'); await p.click('[data-act=wipe]'); await p.waitForTimeout(300);
    assert.equal(await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('br.')).length), 0);
  });

  assert.deepEqual([...new Set(ext)], [], 'no requests to other sites');
  const realErrs = errs.filter((e) => !/GL Driver|GPU stall|net::ERR_INTERNET_DISCONNECTED|Failed to load resource|ERR_FAILED/.test(e));
  assert.deepEqual(realErrs, [], 'console errors');
  console.log(`e2e: ${passed} flows passed, no outside requests, no console errors`);
  await b.close();
})().catch((e) => { console.error('FAIL', e.message, JSON.stringify(e.actual)); process.exit(1); });
