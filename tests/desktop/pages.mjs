// Checks the desktop pages in a hidden browser with a stand-in for the native side. Opens no windows.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import puppeteer from 'puppeteer-core';

const OUT = 'tests/desktop/out'; mkdirSync(OUT, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const server = createServer((q, r) => { const f = join('dist/desktop', decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!existsSync(f)) { r.writeHead(404).end(); return; } r.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream' }).end(readFileSync(f)); });
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${server.address().port}`;
const exe = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
const launch = () => puppeteer.launch({ executablePath: exe, headless: true, protocolTimeout: 15000 });

const now = Date.UTC(2026, 11, 24, 12);
const scan = (id, d, after, changes, x = {}) => ({ id, at: now - d * 86400000, ms: 21400, mode: 'assisted', complete: true, note: '', captures: 14, seen: 32, review: 1, before: {}, after, changes, ...x });
const seed = {
  version: 1, inventory: { ticket: 536, gumdrops: 257, stinger: 10, oil: 12, strawberry: 420, pineapple: 600, 'royal-jelly': 31, blueberry: 90 },
  plans: [{ id: 'p', name: 'My plan', goals: [{ id: 'g1', item: 'glue', qty: 4, priority: 'normal' }, { id: 'g2', item: 'purple-potion', qty: 1, priority: 'normal' }], checklists: {}, createdAt: 1, updatedAt: 1 }], activePlan: 'p',
  scans: [scan('c', 0, { ticket: 536, gumdrops: 257, oil: 12 }, [{ item: 'ticket', before: 510, after: 536, confidence: 1 }, { item: 'gumdrops', before: 300, after: 257, confidence: 0.93, manual: true }]), scan('b', 2, { ticket: 510, gumdrops: 300, oil: 9 }, [{ item: 'oil', before: 2, after: 9, confidence: 0.98 }]), scan('a', 5, { ticket: 420, gumdrops: 120, oil: 2 }, [])],
  settings: { theme: 'dark', density: 'cosy', reducedMotion: false, abbreviate: false, useInventory: true, syncChecklist: true, ownedGoals: false, offlineVoucher: false, dailyHours: 2, tickets: 0 },
};
async function openPage(browser, page, size, o = {}) {
  const p = await browser.newPage();
  const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  await p.setViewport(size);
  await p.evaluateOnNewDocument((seed, status) => {
    const store = structuredClone(seed); const calls = []; const cbs = {}; const on = {}; let n = 1;
    window.__test = { store, calls, emit: (name, payload) => (on[name] ?? []).forEach((id) => cbs[id]({ event: name, id, payload })), reply: {} };
    window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => undefined };
    window.__TAURI_INTERNALS__ = {
      metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } }, transformCallback: (f) => { cbs[n] = f; return n++; },
      invoke: async (cmd, a) => {
        if (cmd === 'plugin:event|listen') { (on[a.event] ??= []).push(a.handler); return a.handler; }
        calls.push([cmd, a]);
        if (cmd in window.__test.reply) { const r = window.__test.reply[cmd]; if (r?.fail) throw r.fail; return r; }
        if (cmd === 'store_all') return structuredClone(store); if (cmd === 'store_set') Object.assign(store, structuredClone(a.values));
        return { status, shortcut_errors: { hide: 'Another program already uses this shortcut' }, windows: [], about: { version: '1.5.0', portable: false, folder: 'C:\\example' }, save_file: true }[cmd] ?? null;
      },
    };
  }, o.seed ?? seed, { attached: false, title: '', exe: '', expanded: false, hidden: false, visible: false, clickThrough: false, scanning: false, fullscreen: false, ...o.status });
  if (o.update) await p.evaluateOnNewDocument((u) => { window.__test.reply.update_check = u; }, o.update);
  if (o.closed) await p.evaluateOnNewDocument(() => { window.__test.reply.menu_state = false; });
  // Windows on a build server has animations switched off, and the menu then opens and closes at once.
  await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
  if (o.date) await p.evaluateOnNewDocument((d) => { const Real = Date; const by = new Real(d).getTime() - Real.now(); window.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + by); } static now() { return Real.now() + by; } }; }, o.date);
  if (o.scene) await p.evaluateOnNewDocument(() => addEventListener('DOMContentLoaded', () => { document.documentElement.style.background = 'linear-gradient(#7fb7dd 0 38%, #6fa544 38% 62%, #d8b32c 62%)'; }));
  await p.goto(`${base}/${page}`); await p.waitForFunction(() => document.getElementById('root').childElementCount > 0);
  const click = (t) => p.waitForFunction((x) => { const e = [...document.querySelectorAll('button, a, label')].find((b) => b.getClientRects().length && !b.disabled && (b.innerText.trim() === x || b.getAttribute('aria-label') === x)); e?.click(); return !!e; }, { timeout: 6000 }, t);
  const shot = async (n) => { await new Promise((r) => setTimeout(r, 350)); await p.screenshot({ path: `${OUT}/page-${n}.png` }); };
  return { p, errors, click, shot, calls: () => p.evaluate(() => window.__test.calls), emit: (n, v) => p.evaluate((a, b) => window.__test.emit(a, b), n, v), text: () => p.evaluate(() => document.body.innerText) };
}
const row = (id, name, quantity, level, x = {}) => ({ id, name, text: name, quantity, cap: null, no_quantity: false, partial: false, confidence: level === 'high' ? 0.97 : 0.6, level, why: level === 'high' ? '' : 'The quantity is not a sure match', rect: { x: 0, y: 0, w: 1, h: 1 }, seen: 1, conflict: false, ...x });
const outcome = (items) => ({ mode: 'assisted', ms: 9000, captures: 9, complete: true, note: '', items });
const big = { width: 1240, height: 820 };

const tests = {
  async 'guide: every stage in every colour, ticks, goals and arrows'(open) {
    const t = await open('planner.html#/guide', big); await t.p.waitForSelector('.g-chain'); await t.shot('guide');
    assert.equal(await t.p.$$eval('.g-path li', (l) => l.length), 4);
    for (const c of ['Mixed', 'Blue', 'Red', 'White']) {
      await t.click(c); await t.p.waitForFunction((x) => window.__test.store.guide.colour === x, {}, c.toLowerCase());
      for (const id of ['start', 'early', 'mid', 'late']) {
        const at = `${c} ${id}`;
        await t.p.evaluate((x) => { location.hash = `#/guide/${x}`; }, id); await t.p.waitForFunction((x) => window.__test.store.guide.stage === x, {}, id);
        assert.equal(await t.p.$eval('.g-parts', (e) => e.querySelectorAll('details[open]').length), 1, `${at}: only the first part starts open`);
        await t.p.evaluate(() => { document.querySelectorAll('.guide details').forEach((d) => { d.open = true; }); document.querySelectorAll('main img').forEach((i) => { i.loading = 'eager'; }); });
        await t.p.waitForFunction(() => [...document.querySelectorAll('main img')].every((i) => i.complete)); assert.deepEqual(await t.p.$$eval('main img', (l) => l.filter((i) => !i.naturalWidth).map((i) => i.src)), []);
        assert.equal(await t.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${at} is too wide`);
        await t.p.setViewport({ width: 1240, height: 2900 }); await t.p.screenshot({ path: `${OUT}/page-guide-${c.toLowerCase()}-${id}.png` }); await t.p.setViewport(big);
      }
    }
    await t.click('Blue'); await t.p.evaluate(() => { location.hash = '#/guide/early'; }); await t.p.waitForFunction(() => document.querySelector('h1').innerText === 'Early game' && window.__test.store.guide.colour === 'blue'); await t.p.evaluate(() => { document.querySelectorAll('.guide details').forEach((d) => { d.open = d === document.querySelectorAll('.g-parts details')[1]; }); });
    await t.click('Got Bubble Mask'); await t.p.waitForFunction(() => window.__test.store.guide.done.includes('early/buy:bubble-mask'));
    await t.p.evaluate(() => [...document.querySelectorAll('.guide details[open] button')].find((b) => b.innerText.includes('Add to goals')).click()); await t.p.waitForFunction(() => window.__test.store.plans[0].goals.length === 5);
    assert.deepEqual(await t.p.evaluate(() => window.__test.store.plans[0].goals.slice(2).map((g) => g.item)), ['cobalt-guard', 'vicious-bee-egg', 'crimson-guard']);
    await t.p.goto(`${base}/planner.html#/guide`); await t.p.waitForSelector('.g-chain');
    return t;
  },
  async 'missing says what the game says'(open) {
    const t = await open('planner.html#/calculator/porcelain-port-o-hive/1', big); await t.p.waitForSelector('.item-head'); await t.click('Missing'); await t.p.waitForSelector('.view .lines');
    const text = await t.p.$eval('.view .lines', (e) => e.innerText); assert.match(text, /Moon Charm/); assert.doesNotMatch(text, /Royal Jelly|Pineapple/); await t.shot('missing'); return t;
  },
  async 'guide fits a narrow window'(open) {
    const t = await open('planner.html#/guide/early', { width: 420, height: 800 }); await t.p.waitForSelector('.g-colour'); await t.p.evaluate(() => { document.querySelectorAll('.guide details').forEach((d) => { d.open = true; }); });
    assert.equal(await t.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); await t.p.screenshot({ path: `${OUT}/page-guide-narrow.png` }); return t;
  },
  async 'history: chart, comparison, restore and undo'(open) {
    const t = await open('planner.html#/history', big);
    await t.p.waitForSelector('main h1'); await t.p.waitForSelector('.chart path');
    assert.match(await t.text(), /Scan history/); await t.shot('history');
    await t.click('Undo last scan'); const s = await t.p.evaluate(() => window.__test.store); assert.deepEqual([s.inventory.ticket, s.inventory.gumdrops, s.inventory.oil, s.scans[0].undone], [510, 300, 12, true]);
    return t;
  },
  async 'review: doubtful rows wait, corrections are recorded'(open) {
    const t = await open('planner.html#/scanner', big); await t.p.waitForSelector('.modes'); await t.shot('scanner');
    await t.emit('scan-done', outcome([row('ticket', 'Ticket', 540, 'high'), row('oil', 'Oil', 99, 'review'), row('glue', 'Glue', null, 'failed'), row(null, 'Sprinkler Builder', null, 'high', { no_quantity: true })]));
    await t.p.waitForSelector('.review'); await t.shot('review');
    assert.equal(await t.p.$eval('.page-head .primary', (b) => b.innerText.trim()), 'Update 1 amount');
    const f = await t.p.$('input[aria-label="New amount of Glue"]'); await f.focus(); await t.p.keyboard.type('6'); await t.p.keyboard.press('Enter');
    await t.click('Update 2 amounts'); await t.p.waitForFunction(() => window.__test.store.scans.length === 4);
    const s = await t.p.evaluate(() => window.__test.store); assert.deepEqual([s.inventory.ticket, s.inventory.oil, s.inventory.glue, s.inventory.gumdrops], [540, 12, 6, 257]); assert.equal(s.scans[0].changes.find((c) => c.item === 'glue').manual, true);
    return t;
  },
  async 'scan errors are shown and automatic scans ask first'(open) {
    const t = await open('planner.html#/scanner', big); await t.p.waitForSelector('.modes');
    await t.p.evaluate(() => { window.__test.reply.scan_start = { fail: 'Roblox wasn’t detected. Launch Roblox and try again.' }; });
    await t.p.evaluate(() => document.querySelectorAll('main details.panel').forEach((d) => { d.open = true; })); await t.click('Start guided scan'); await t.p.waitForFunction(() => document.body.innerText.includes('Launch Roblox and try again'));
    const n = (await t.calls()).filter((c) => c[0] === 'scan_start').length; await t.p.evaluate(() => document.querySelectorAll('main details.panel').forEach((d) => { d.open = true; })); await t.click('Start automatic scan'); await t.p.waitForSelector('dialog[open]'); assert.equal((await t.calls()).filter((c) => c[0] === 'scan_start').length, n);
    await t.click('Allow and start'); await t.p.waitForFunction((k) => window.__test.calls.filter((c) => c[0] === 'scan_start').length === k + 1, {}, n);
    return t;
  },
  async 'automatic scan that fails offers the guided one'(open) {
    const t = await open('planner.html#/dashboard', big); await t.p.waitForSelector('.gamecard'); await t.shot('home');
    await t.emit('scan-failed', { text: 'The inventory button was not found', cancelled: false, mode: 'auto' });
    await t.p.waitForFunction(() => /automatic scan did not work/.test(document.querySelector('dialog[open]')?.innerText)); await t.shot('suggest');
    await t.click('Start guided scan'); await t.p.waitForFunction(() => window.__test.calls.some((c) => c[0] === 'scan_start' && c[1].mode === 'assisted'));
    const n = (await t.calls()).length; await t.emit('scan-failed', { text: 'Scan cancelled', cancelled: true, mode: 'auto' }); await new Promise((r) => setTimeout(r, 200)); assert.equal(await t.p.evaluate(() => !!document.querySelector('dialog[open]')), false); assert.ok(n);
    return t;
  },
  async 'live tracking adds pickups and honey, and undo keeps them'(open) {
    const t = await open('planner.html#/dashboard', big); await t.p.waitForSelector('.gamecard');
    await t.click('Turn on'); await t.p.waitForFunction(() => window.__test.store.desktop?.live.on === true);
    await t.emit('live', { state: 'watching' }); await t.emit('live', { state: 'watching', gains: [{ id: 'blueberry', n: 3 }, { id: 'treat', n: 1 }] }); await t.emit('live', { state: 'watching', gains: [{ id: 'blueberry', n: 2 }] }); await t.emit('live', { state: 'watching', honey: 85458433 });
    await t.p.waitForFunction(() => window.__test.store.inventory.honey === 85458433);
    const i = await t.p.evaluate(() => window.__test.store.inventory); assert.deepEqual([i.blueberry, i.treat, i.strawberry], [95, 1, 420]);
    assert.match(await t.text(), /85,458,433 honey · \+5 Blueberry, \+1 Treat/); await t.shot('home-live');
    await t.p.evaluate(() => [...document.querySelectorAll('.crow .name.fold')][0].click()); await t.p.waitForSelector('.subrows li'); await t.shot('home-open');
    return t;
  },
  async 'settings: every section, shortcut recording, live preview'(open) {
    const t = await open('planner.html#/settings', big); await t.p.waitForSelector('.settabs');
    for (const s of ['General', 'Appearance', 'Overlay', 'Scanner', 'Data and about']) { await t.p.evaluate((x) => [...document.querySelectorAll('.settabs [role=tab]')].find((b) => b.innerText === x).click(), s); await t.p.waitForFunction((x) => document.querySelector('.settabs [aria-selected=true]')?.innerText === x && !!document.querySelector('.settings .panel'), {}, s); if (true) await t.shot(`settings-${s.toLowerCase().split(' ')[0]}`); }
    await t.p.evaluate(() => { location.hash = '#/settings/shortcuts'; }); await t.click('Shortcut for: Hide or show the overlay'); await t.p.keyboard.down('Control'); await t.p.keyboard.down('Shift'); await t.p.keyboard.press('KeyK'); await t.p.keyboard.up('Shift'); await t.p.keyboard.up('Control');
    await t.p.waitForFunction(() => window.__test.store.desktop?.shortcuts.hide === 'Ctrl+Shift+K');
    for (const [link, title] of [['roblox', 'Roblox window'], ['calibration', 'Calibration'], ['privacy', 'Privacy'], ['notifications', 'Notifications'], ['about', 'HiveLens'], ['shortcuts', 'Shortcuts that work in every program']]) { await t.p.evaluate((x) => { location.hash = `#/settings/${x}`; }, link); await t.p.waitForFunction((x) => [...document.querySelectorAll('.settings details[open] h2')].some((h) => h.innerText === x), { timeout: 4000 }, title); }
    assert.match(await t.text(), /Another program already uses this shortcut/);
    return t;
  },
  async 'calibration: draw, test and save'(open) {
    const t = await open('planner.html#/settings/calibration', big);
    const image = `data:image/png;base64,${readFileSync('tests/fixtures/scanner/inventory.png').toString('base64')}`;
    await t.p.evaluate((image) => { window.__test.reply.snapshot = { image, width: 372, height: 805, egg: null, frame: { layout: null, readings: [{ id: 'ticket', name: 'Ticket', text: 'Ticket', quantity: 536, cap: null, no_quantity: false, partial: false, confidence: 1, level: 'high', why: '', rect: { x: 0, y: 128, w: 306, h: 80 } }] } }; }, image);
    await t.click('New calibration'); await t.p.waitForSelector('.shot.pick img');
    const at = async (x, y) => { const b = await t.p.evaluate(() => { const r = document.querySelector('.shot.pick').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }); return [b.x + (x / 372) * b.w, b.y + (y / 805) * b.h]; };
    const show = (y) => t.p.evaluate((v) => { const r = document.querySelector('.shot.pick'); document.getElementById('root').scrollBy(0, r.getBoundingClientRect().top + (v / 805) * r.offsetHeight - 300); }, y);
    await show(28); await t.p.mouse.click(...await at(28, 28));
    for (const [x, y, x2, y2] of [[0, 128, 306, 300], [2, 130, 94, 205], [98, 130, 304, 158], [10, 175, 94, 205]]) { await show(y); await t.p.mouse.move(...await at(x, y)); await t.p.mouse.down(); await t.p.mouse.move(...await at(x2, y2), { steps: 4 }); await t.p.mouse.up(); }
    await t.click('Test it'); await t.p.waitForFunction(() => document.body.innerText.includes('1 row read, 1 of them sure'));
    const sent = (await t.calls()).filter((c) => c[0] === 'snapshot').at(-1)[1].options.manual; assert.ok(Math.abs(sent.name.x - 98) < 4 && Math.abs(sent.icon.y - 130) < 4, JSON.stringify(sent));
    await t.click('Save calibration'); await t.p.waitForFunction(() => window.__test.store.desktop?.scan.profiles.length === 1);
    return t;
  },
  async 'overlay: tab and panel on a bright scene'(open) {
    for (const [n, size, o] of [['tab', { width: 34, height: 118 }, { status: { attached: true } }], ['panel', { width: 300, height: 460 }, { status: { attached: true, expanded: true } }], ['glass', { width: 300, height: 460 }, { status: { attached: true, expanded: true }, seed: { ...seed, desktop: { overlay: { background: 20 } } } }], ['narrow', { width: 220, height: 360 }, { status: { attached: true, expanded: true }, seed: { ...seed, desktop: { overlay: { compact: true, width: 220, fontSize: 12 } } } }]]) {
      const t = await open('overlay.html', { ...size, deviceScaleFactor: 2 }, { ...o, scene: true }); await t.shot(`overlay-${n}`); assert.deepEqual(t.errors, []);
      if (n === 'panel') {
        assert.equal(await t.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight), true, 'fits the window');
        await t.p.evaluate(() => [...document.querySelectorAll('.oname .name')].find((b) => b.innerText.startsWith('Gumdrops')).click()); await t.p.waitForSelector('.oline .subrows li'); await t.shot('overlay-open'); const before = await t.p.evaluate(() => window.__test.store.inventory.strawberry); await t.p.evaluate(() => document.querySelector('[role=checkbox][aria-label^=Strawberry]').click()); await t.p.waitForFunction((b) => window.__test.store.inventory.strawberry !== b, {}, before);
        const field = await t.p.$('.oamount input'); await field.click(); await t.p.waitForFunction(() => window.__test.calls.some((c) => c[0] === 'set_overlay' && c[1].typing === true)); await t.p.keyboard.type('77'); await t.p.keyboard.press('Enter'); await t.p.waitForFunction(() => window.__test.calls.some((c) => c[0] === 'set_overlay' && c[1].typing === false));
        await t.click('Collapse'); await t.p.waitForFunction(() => window.__test.calls.some((c) => c[0] === 'set_overlay' && c[1].expanded === false));
      }
      await t.p.close();
    }
  },
  async 'the bee: click, drag, menu, plan ring and pickups'(open) {
    const t = await open('buddy.html', { width: 250, height: 104, deviceScaleFactor: 3 }, { scene: true }); await t.p.waitForSelector('.bee-button'); await t.shot('bee-first');
    const called = (c) => t.p.waitForFunction((x) => window.__test.calls.some((k) => k[0] === x), { timeout: 3000 }, c);
    assert.match(await t.p.$eval('.bee-button', (b) => b.title), /Open the menu\nMy plan: \d+% collected/);
    await t.p.mouse.move(52, 52); await t.p.mouse.down(); await t.p.mouse.move(70, 60); await called('buddy_drag'); await t.p.mouse.up(); assert.equal((await t.calls()).some((c) => c[0] === 'toggle_menu'), false, 'dragging is no click');
    await t.p.mouse.click(52, 52); await called('toggle_menu'); await t.p.mouse.click(52, 52, { button: 'right' }); await called('buddy_menu');
    await t.emit('menu', { open: true, x: 0, y: 0 }); await t.p.waitForFunction(() => document.querySelector('.bee-button').getAttribute('aria-label') === 'Close the menu' && window.__test.store.desktop?.buddy.met === true); assert.equal(await t.p.$('.words'), null);
    await t.emit('bee-moved', { left: -300, top: 200 }); await t.p.waitForFunction(() => window.__test.store.desktop.buddy.left === -300 && window.__test.store.desktop.buddy.placed);
    await t.emit('live', { state: 'watching', gains: [{ id: 'blueberry', n: 3 }] }); await t.p.waitForFunction(() => { const d = document.querySelector('.gained'); return d && Number(getComputedStyle(d).opacity) > 0.9; }); assert.equal(await t.p.$eval('.gained', (d) => { const r = d.getBoundingClientRect(); return r.bottom <= innerHeight && r.left >= 0 && Number(getComputedStyle(d).opacity) > 0.9; }), true, 'the drop is in view'); await t.p.screenshot({ path: `${OUT}/page-bee-pickup.png` }); await t.p.waitForFunction(() => !document.querySelector('.gained'));
    return t;
  },
  async 'the bee dresses up on holidays'(open) {
    let t;
    for (const [date, want] of [['2027-06-01T12:00', null], ['2026-12-25T12:00', 'christmas'], ['2027-01-01T12:00', 'newyear'], ['2027-03-17T12:00', 'patrick'], ['2027-10-31T12:00', 'halloween']]) {
      if (t) await t.p.close();
      t = await open('buddy.html', { width: 104, height: 104, deviceScaleFactor: 4 }, { scene: true, date }); await t.p.waitForSelector('.bee-button'); await t.shot(`bee-${want ?? 'plain'}`);
      assert.equal(await t.p.$eval('.beepic', (e) => e.dataset.outfit ?? null), want); assert.deepEqual(t.errors, []);
    }
    return t;
  },
  async 'the bee talks in bubbles, one after another'(open) {
    const met = { ...seed, desktop: { buddy: { met: true, since: now - 365 * 86400000 } } };
    const t = await open('buddy.html', { width: 104, height: 104 }, { scene: true, seed: met }); await t.p.waitForSelector('.bee-button');
    const says = () => t.p.evaluate(() => window.__test.calls.filter((c) => c[0] === 'buddy_say').map((c) => c[1].text));
    await t.p.evaluate(() => { Math.random = () => 0; window.__test.emit('bee-talk', null); });
    await t.p.waitForFunction(() => window.__test.calls.filter((c) => c[0] === 'buddy_say').length === 2, { timeout: 9000 });
    const l = await says(); assert.match(l[0], /^You’ve been using HiveLens since \d\d\/\d\d\/\d\d\.$/); assert.match(l[1], /^That is 36\d days\.$/);
    // A scan needs a free screen, so the bee stops talking at once.
    await t.emit('status', { attached: false, title: '', exe: '', expanded: false, hidden: false, visible: false, clickThrough: false, scanning: true, fullscreen: false });
    await t.p.waitForFunction(() => { const c = window.__test.calls.map((x) => x[0]); return c.lastIndexOf('buddy_quiet') > c.lastIndexOf('buddy_say'); }); const n = (await says()).length; await new Promise((r) => setTimeout(r, 4000)); assert.equal((await says()).length, n); assert.deepEqual(t.errors, []); await t.p.close();
    const b = await open('bubble.html', { width: 264, height: 128, deviceScaleFactor: 3 }, { scene: true });
    const lines = [['date', 'You’ve been using HiveLens since 24/12/25.', 132, false], ['seconds', 'Or 31,536,000 seconds! Not that I’m counting.', 132, false], ['joke', 'or a Red Hive how they got to level 20.', 40, false], ['short', '…bee.', 220, true], ['unc', 'Bro is pushing 40 💀', 132, false], ['face', ':face:', 132, false]];
    for (const [name, text, tail, below] of lines) {
      await b.emit('say', { text, tail, below, still: false, moved: false }); await b.shot(`bubble-${name}`);
      const m = await b.p.evaluate(() => { const e = document.getElementById('bubble'); const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, mid: (r.left + r.right) / 2, tail: r.left + parseFloat(e.style.getPropertyValue('--tail')) }; });
      assert.ok(m.l >= 0 && m.r <= 264 && m.t >= 0 && m.b <= 128, `${name} ${JSON.stringify(m)}`); assert.ok(Math.abs(m.tail - tail) < 1.5, `${name} points at the bee: ${m.tail}`); if (tail === 132) assert.ok(Math.abs(m.mid - 132) < 1.5, `${name} is centred: ${m.mid}`);
    }
    await b.emit('say', null); await b.p.waitForFunction(() => getComputedStyle(document.getElementById('bubble')).opacity === '0');
    return b;
  },
  async 'the menu opens out of the bee and folds back'(open) {
    const t = await open('planner.html', big, { closed: true, scene: true }); const cls = () => t.p.evaluate(() => document.documentElement.className);
    await t.p.waitForFunction(() => document.documentElement.classList.contains('folded'));
    const snap = async (n, ms) => { await new Promise((r) => setTimeout(r, ms)); await t.p.screenshot({ path: `${OUT}/page-${n}.png` }); };
    await t.emit('menu', { open: true, x: -22, y: 300, side: 'left' }); await snap('open-1', 60); await snap('loading', 350);
    await t.p.waitForFunction(() => document.documentElement.className === '', { timeout: 5000 }); assert.equal(await t.p.evaluate(() => getComputedStyle(document.getElementById('splash')).display), 'none'); await snap('opened', 100);
    assert.equal(await t.p.evaluate(() => !!document.querySelector('.titlebar')), false, 'the bee replaces the title bar');
    await t.p.mouse.click(900, 6); await t.p.waitForFunction(() => window.__test.calls.some((c) => c[0] === 'window_action' && c[1].name === 'drag')); 
    await t.emit('menu', { open: false, x: -80, y: 300 }); await t.p.waitForFunction(() => window.__test.calls.some((c) => c[0] === 'hide_menu')); assert.equal(await cls(), 'folded');
    // Two quick clicks end in the last state.
    await t.emit('menu', { open: true, x: -80, y: 300 }); await snap('open-2', 60); await t.p.evaluate(() => { for (const open of [false, true]) window.__test.emit('menu', { open, x: -80, y: 300 }); }); await t.p.waitForFunction(() => document.documentElement.className === '', { timeout: 9000 }); await new Promise((r) => setTimeout(r, 900));
    assert.equal(await cls(), ''); assert.equal((await t.calls()).filter((c) => c[0] === 'hide_menu').length, 1);
    return t;
  },
  async 'a new version is offered, can wait and can be skipped'(open) {
    const t = await open('planner.html#/dashboard', big, { update: { version: '9.0.0', current: '1.6.0', notes: '- Faster scans\n- New items' } });
    const title = () => t.p.evaluate(() => document.querySelector('dialog[open]')?.innerText ?? '');
    await t.p.waitForSelector('dialog[open]'); assert.match(await title(), /HiveLens 9\.0\.0 is out[\s\S]*You have 1\.6\.0[\s\S]*Faster scans/); await t.shot('update');
    assert.equal((await t.calls()).some((c) => c[0] === 'update_install'), false, 'nothing is installed without asking');
    await t.p.evaluate(() => { window.__test.reply.update_install = { fail: 'The download was cut off' }; }); await t.click('Update now'); await t.p.waitForFunction(() => /The update did not work. The download was cut off/.test(document.querySelector('dialog[open]')?.innerText));
    await t.click('Later'); await t.p.waitForFunction(() => !document.querySelector('dialog[open]'));
    await t.p.evaluate(() => { location.hash = '#/settings/about'; }); await t.click('Check now'); await t.p.waitForSelector('dialog[open]'); await t.click('Skip this version'); await t.p.waitForFunction(() => window.__test.store.desktop?.general.skipVersion === '9.0.0');
    await t.p.evaluate(() => { window.__test.reply.update_check = null; }); await t.click('Check now'); await t.p.waitForFunction(() => document.body.innerText.includes('You have the newest version'));
    return t;
  },
  async 'progress window'(open) { const t = await open('progress.html', { width: 300, height: 176, deviceScaleFactor: 2 }); await t.emit('scan-progress', { step: 'Some rows went by too fast. Scroll back up slowly.', captures: 12, recognised: 21, uncertain: 2, current: 'oil', current_name: 'Oil', mode: 'assisted', fraction: 0.4, paused: false }); await t.shot('progress'); assert.equal(await t.p.evaluate(() => document.querySelector('.scanbox').scrollHeight <= innerHeight), true); await t.click('Finish'); assert.ok((await t.calls()).some((c) => c[0] === 'scan_stop' && c[1].finish)); return t; },
  async 'see-through and borderless planner window'(open) { const t = await open('planner.html#/plan', big, { scene: true, seed: { ...seed, desktop: { buddy: { on: false }, window: { background: 40, borderless: true, compact: true } } } }); await t.p.waitForSelector('.titlebar'); await t.shot('glass-main'); return t; },
};
const pick = process.argv[2];
let bad = 0;
// Three browsers side by side, one page in each: several pages in one browser fight over the focus.
const queue = Object.entries(tests).filter(([n]) => !pick || n.includes(pick));
await Promise.all([0, 1, 2].map(async () => {
  const browser = await launch();
  for (let job = queue.shift(); job; job = queue.shift()) {
    const [name, fn] = job;
    try { const t = await fn((...a) => openPage(browser, ...a)); if (t) assert.deepEqual(t.errors, []); console.log(`ok   ${name}`); } catch (e) { bad++; console.log(`FAIL ${name}\n     ${e.message.slice(0, 400)}\n     ${e.stack.split('\n').find((l) => l.includes('pages.mjs'))?.trim()}`); }
    for (const p of (await browser.pages()).slice(1)) await p.close().catch(() => undefined);
  }
  await browser.close();
}));
server.close();
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
