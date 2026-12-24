// Tests the real desktop program against a stand-in game window. Windows only. It opens windows for about a minute.
// Usage: node tests/desktop/run.mjs [folder with the program]   Needs: cargo build -p bss-planner --bins --examples --features tauri/custom-protocol
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import puppeteer from 'puppeteer-core';

const DEBUG = resolve('target/debug');
const EXE = join(resolve(process.argv[2] ?? DEBUG), 'HiveLens.exe');
const GAME = 'HiveLens test game';
const OUT = resolve('tests/desktop/out');
mkdirSync(OUT, { recursive: true });
const data = mkdtempSync(join(tmpdir(), 'bss-desktop-'));
const PORT = 9400 + Math.floor(Math.random() * 400);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, what, ms = 9000) => { const end = Date.now() + ms; let last; for (;;) { try { last = await fn(); if (last) return last; } catch (e) { last = e; } if (Date.now() > end) throw new Error(`Timed out: ${what} (last: ${last instanceof Error ? last.message : JSON.stringify(last)})`); await wait(60); } };

const running = new Set();
const start = (exe, args = [], env = {}) => { const p = spawn(exe, args, { env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'pipe'] }); running.add(p); p.on('exit', () => running.delete(p)); return p; };
const probe = start(join(DEBUG, 'examples/probe.exe'));
const answers = [];
createInterface({ input: probe.stdout }).on('line', (l) => answers.shift()?.(JSON.parse(l)));
const win = (title, p = {}) => new Promise((ok) => { answers.push(ok); probe.stdin.write(`${JSON.stringify({ title, ...p })}\n`); });
const OVER = 'HiveLens overlay';

let browser; let app;
const page = (name) => until(async () => (await browser.pages()).find((p) => p.url().includes(`/${name}.html`)), `${name} page`);
async function launch() {
  app = start(EXE, [], { BSS_PLANNER_DATA: data, BSS_PLANNER_TEST_EXE: 'fake_game.exe', WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT}` });
  app.stderr.on('data', (d) => process.stderr.write(d));
  browser = await until(() => puppeteer.connect({ browserURL: `http://127.0.0.1:${PORT}`, defaultViewport: null }), 'the program to start', 20000);
  const p = await page('planner');
  await until(() => p.evaluate(() => !!document.querySelector('.deskbar')), 'the menu page');
  return p;
}
const click = (p, text, sel = 'button, a, label.btn') => until(() => p.evaluate((t, s) => { const e = [...document.querySelectorAll(s)].find((x) => x.getClientRects().length && !x.disabled && (x.innerText.trim() === t || x.getAttribute('aria-label') === t)); e?.click(); return !!e; }, text, sel), `button ${text}`);
const has = (p, t, ms) => until(() => p.evaluate((x) => document.body.innerText.includes(x), t), `text "${t}"`, ms);
const invoke = (p, cmd, args = {}) => p.evaluate((c, a) => window.__TAURI_INTERNALS__.invoke(c, a), cmd, args);
const store = (p) => invoke(p, 'store_all');
const setOverlay = async (p, v) => { const s = await store(p); const base = s.desktop ?? {}; await invoke(p, 'store_set', { values: { desktop: { ...base, overlay: { ...base.overlay, ...v } } } }); };
const unfold = async () => { await main.waitForSelector('main details.panel'); await main.evaluate(() => document.querySelectorAll('main details.panel').forEach((d) => { d.open = true; })); };
const near = (a, b, d = 2) => Math.abs(a - b) <= d;
const right = async () => { const [o, g] = [await win(OVER), await win(GAME)]; return o && g && o.visible && near(o.x + o.w, g.client.x + g.client.w) && o.y >= g.client.y && o.y + o.h <= g.client.y + g.client.h ? { o, g } : null; };

// HIDDEN=1 means that this runs on a desktop nobody sees (target/debug/examples/hidden.exe). Windows reports no active window there,
// so everything about focus, and reading the screen, is skipped and listed as skipped.
const HIDDEN = process.env.HIDDEN === '1';
const front = async (msg) => { if (!HIDDEN) assert.equal((await win(GAME)).front, true, msg); };
// These tests open windows and take the focus, so they never start while somebody is using the computer.
const NEED = HIDDEN ? 0 : Number(process.env.IDLE ?? 120);
const user = await win('', { do: 'user' });
if (user.idle < NEED) { console.log(`Not started: the computer was used ${user.idle} s ago. Tests wait for ${NEED} s without input (set IDLE=0 to run anyway).`); probe.kill(); process.exit(2); }
let main = await launch();
let game;
const results = [];
const SKIP = Symbol('skipped');
const tests = {
  async 'starts with an empty plan and no page errors'() { assert.match(await main.title(), /HiveLens/); },
  async 'the bee opens the menu, folds it, and stays where it was put'() {
    const bee = await until(async () => { const b = await win('HiveLens bee'); return b?.visible && b; }, 'the bee');
    assert.equal((await win('HiveLens')).visible, false, 'the menu waits for a click'); assert.equal(bee.noactivate, true, 'the bee never takes the keyboard');
    const b = await page('buddy'); await b.waitForSelector('.bee-button');
    const toggle = () => invoke(b, 'toggle_menu');
    await toggle(); await until(async () => (await win('HiveLens')).visible, 'the menu'); await until(() => main.evaluate(() => document.documentElement.className === ''), 'the opening to finish');
    const small = await until(async () => { const x = await win('HiveLens bee'); return x.w < bee.w && x; }, 'the words to go away once it was clicked');
    const joined = async () => { const [x, m] = [await win('HiveLens bee'), await win('HiveLens')]; const over = Math.min(x.x + x.w, m.x + m.w) - Math.max(x.x, m.x); return over > 10 && over < x.w / 2 && x.y >= m.y && x.y + x.h <= m.y + m.h && { x, m }; };
    const { m } = await until(joined, 'the menu to hang on the bee');
    await win('HiveLens', { do: 'move', x: m.x + 30, y: m.y + 10, w: m.w - 200, h: m.h - 120 }); await until(async () => { const j = await joined(); return j && j.m.w === m.w - 200 && j; }, 'the bee to follow the resized menu');
    assert.equal(await main.evaluate(() => !!document.querySelector('.titlebar')), false, 'no title bar');
    if (!HIDDEN) { await toggle(); await until(async () => !(await win('HiveLens')).visible, 'the folded menu'); await toggle(); await until(async () => (await win('HiveLens')).visible, 'the menu again'); }
    else { await invoke(main, 'window_action', { name: 'close' }); await until(async () => !(await win('HiveLens')).visible, 'the folded menu'); await toggle(); await until(async () => (await win('HiveLens')).visible, 'the menu again'); }
    const s = await store(main); await invoke(main, 'store_set', { values: { desktop: { ...s.desktop, buddy: { ...s.desktop.buddy, on: false } } } }); await until(async () => !(await win('HiveLens bee')).visible, 'the bee to hide');
    const at = { left: small.x + 90, top: small.y + 40, placed: true, on: true };
    await invoke(main, 'store_set', { values: { desktop: { ...s.desktop, buddy: { ...s.desktop.buddy, ...at } } } }); await until(async () => { const x = await win('HiveLens bee'); return x.visible && x.x === at.left && x.y === at.top; }, 'the bee in its new place'); await until(joined, 'the menu to come to the bee');
  },
  async 'the bee talks above its head, lets clicks through and takes the bubble along'() {
    const b = await page('buddy'); const say = (text) => invoke(b, 'buddy_say', { text, still: true });
    const above = async () => { const [x, y] = [await win('HiveLens bubble'), await win('HiveLens bee')]; return x?.visible && y.visible && Math.abs(x.x + x.w / 2 - (y.x + y.w / 2)) <= x.w / 2 && x.y + x.h <= y.y + 14 && x.y + x.h >= y.y && { x, y }; };
    await say('Could Onett delay'); const { x } = await until(above, 'the bubble above the bee'); assert.ok(x.through && x.noactivate && x.topmost, JSON.stringify(x));
    const p = await page('bubble'); await until(() => p.evaluate(() => document.getElementById('bubble').textContent === 'Could Onett delay'), 'the first words, said before the page was ready');
    await say('the sun exploding?'); await until(() => p.evaluate(() => document.getElementById('bubble').textContent === 'the sun exploding?'), 'the second bubble'); assert.equal((await win('HiveLens bubble')).x, x.x, 'the same place');
    const m = await win('HiveLens'); await win('HiveLens', { do: 'move', x: m.x + 40, y: m.y + 20, w: m.w, h: m.h }); await until(async () => { const n = await above(); return n && n.x.x !== x.x; }, 'the bubble to move along');
    await invoke(b, 'buddy_quiet'); await until(async () => !(await win('HiveLens bubble')).visible, 'silence');
    assert.ok((await invoke(main, 'about')).since > 1.7e12, 'the first day is known');
  },
  async 'says so when Roblox is not running'() { await click(main, 'Show on Roblox'); await has(main, 'Roblox wasn’t detected. Launch Roblox and try again.'); await click(main, 'Close'); },
  async 'saves plan changes to disk'() {
    await main.evaluate(() => { location.hash = '#/calculator/gumdrops/3'; });
    await main.evaluate(() => { location.hash = '#/calculator/glue/4'; });
    await until(() => main.evaluate(() => document.querySelector('h1')?.innerText === 'Glue' && document.querySelector('input[aria-label=Quantity]')?.value === '4'), 'the Glue page');
    await click(main, 'Add to goals');
    await until(async () => (await store(main)).plans?.[0]?.goals?.length === 1, 'the goal in the store');
    assert.equal(JSON.parse(readFileSync(join(data, 'data.json'), 'utf8')).plans[0].goals[0].qty, 4);
  },
  async 'pops out onto the right edge of the game'() {
    if (HIDDEN) await setOverlay(main, { hideUnfocused: false });
    game = start(join(DEBUG, 'examples/fake_game.exe'));
    await until(() => win(GAME), 'the test game');
    await click(main, 'Show on Roblox');
    const { o, g } = await until(right, 'the tab on the right edge');
    assert.ok(near(o.w, 34 * g.scale) && near(o.h, 118 * g.scale), JSON.stringify(o));
    assert.ok(o.topmost && o.noactivate);
    await front('the game keeps the focus');
    await wait(500); await win(GAME, { do: 'shot', file: join(OUT, 'tab.png') });
  },
  async 'follows moving, resizing and maximising'() {
    await win(GAME, { do: 'move', x: 60, y: 40, w: 900, h: 640 }); await until(right, 'after a move and resize');
    await win(GAME, { do: 'show', how: 3 }); await until(async () => { const r = await right(); return r && r.g.client.w > 1000 && r; }, 'after maximising');
    await win(GAME, { do: 'show', how: 9 }); await until(async () => { const r = await right(); return r && r.g.client.w < 1000 && r; }, 'after restoring');
    const t = []; for (let i = 0; i < 12; i++) { await win(GAME, { do: 'move', x: 60 + i * 25, y: 40 + i * 8, w: 1016, h: 760 }); const s = performance.now(); await until(right, 'while moving', HIDDEN ? 2500 : 1500); t.push(performance.now() - s); }
    return `settled within ${Math.round(Math.max(...t))} ms of each move`;
  },
  async 'hides with the game and returns'() {
    await win(GAME, { do: 'show', how: 6 }); await until(async () => !(await win(OVER)).visible, 'hidden while minimised');
    await win(GAME, { do: 'show', how: 9 }); await win(GAME, { do: 'front' }); await until(right, 'shown again');
  },
  async 'opens the checklist, ticks an entry and updates the planner'() {
    const o = await page('overlay');
    const g0 = await win(GAME);
    await click(o, await o.evaluate(() => document.querySelector('.otab').getAttribute('aria-label')));
    await until(async () => (await win(OVER)).w >= 299 * g0.scale, 'the panel size');
    await until(right, 'the panel inside the game');
    await o.waitForSelector('.oline');
    await front('opening does not take the focus');
    await o.evaluate(() => document.querySelector('.oline [role=checkbox]').click());
    const inv = await until(async () => { const i = (await store(main)).inventory; return Object.keys(i).length && i; }, 'the inventory');
    await main.evaluate(() => { location.hash = '#/inventory'; }); await main.waitForSelector('.inv li');
    await wait(400); await win(GAME, { do: 'shot', file: join(OUT, 'panel.png') });
    return `inventory ${JSON.stringify(inv)}`;
  },
  async 'raw, missing and goal switches are remembered'() {
    const o = await page('overlay');
    const n = () => o.evaluate(() => document.querySelectorAll('.oline').length);
    await click(o, 'Options');
    const all = await n(); await click(o, 'Missing'); await until(async () => (await n()) < all, 'fewer rows');
    await until(async () => (await store(main)).desktop.overlay.missing === true, 'the saved switch'); await click(o, 'Missing');
    await o.select('select[aria-label=Goal]', 'current'); await until(async () => (await store(main)).desktop.overlay.goal === 'current', 'the saved goal'); await o.select('select[aria-label=Goal]', '');
  },
  async 'every edge, scale and position stays inside the game'() {
    const g = await win(GAME);
    for (const v of [{ edge: 'left' }, { edge: 'top', along: 0.9 }, { edge: 'bottom', along: 0.1 }, { edge: 'free', x: 0.95, y: 0.95 }, { edge: 'right', along: 0.98, scale: 150 }, { edge: 'right', along: 0.17, scale: 100 }]) {
      await setOverlay(main, v);
      await until(async () => { const o = await win(OVER); const c = g.client; const e = (await store(main)).desktop.overlay; const inside = o.x >= c.x - 1 && o.y >= c.y - 1 && o.x + o.w <= c.x + c.w + 1 && o.y + o.h <= c.y + c.h + 1; return inside && near(o.w, 300 * g.scale * (e.scale ?? 100) / 100, 3) && (v.edge !== 'left' || near(o.x, c.x)) && (v.edge !== 'top' || near(o.y, c.y)) && (v.edge !== 'bottom' || near(o.y + o.h, c.y + c.h)); }, `placing ${JSON.stringify(v)}`);
    }
  },
  async 'lets other programs cover it unless that is switched off'() {
    if (!HIDDEN) return SKIP; // Only there is the game never the active window.
    await setOverlay(main, { alwaysOnTop: false }); await win(GAME, { do: 'move', x: 90, y: 60, w: 1016, h: 760 }); await until(async () => { const o = await win(OVER); return o.visible && !o.topmost; }, 'the normal order');
    await setOverlay(main, { alwaysOnTop: true }); await until(async () => (await win(OVER)).topmost, 'the top again');
  },
  async 'click-through and hiding can be switched and restored'() {
    await invoke(main, 'action', { name: 'click' }); await until(async () => (await win(OVER)).through, 'click-through on');
    await invoke(main, 'action', { name: 'hide' }); await until(async () => !(await win(OVER)).visible, 'hidden');
    await setOverlay(main, { opacity: 10 });
    await invoke(main, 'action', { name: 'restore' });
    await until(async () => { const o = await win(OVER); return o.visible && !o.through && (await store(main)).desktop.overlay.opacity === 100; }, 'restored');
  },
  async 'a number field asks for the keyboard and gives it back'() {
    const o = await page('overlay');
    await win(GAME, { do: 'front' });
    await invoke(o, 'set_overlay', { typing: true }); await until(async () => !(await win(OVER)).noactivate, 'keyboard allowed');
    await invoke(o, 'set_overlay', { typing: false }); await until(async () => (await win(OVER)).noactivate, 'keyboard refused');
  },
  async 'imports the reference screenshot and applies it'() {
    await main.evaluate(() => { location.hash = '#/scanner'; });
    const input = await main.waitForSelector('input[type=file][accept*=png]');
    await input.uploadFile(resolve('tests/fixtures/scanner/inventory.png'));
    await has(main, 'Review the scan', 30000);
    const rows = await main.evaluate(() => [...document.querySelectorAll('.review tbody tr')].map((r) => [r.querySelector('.itemcell input')?.value ?? r.querySelector('.itemcell').innerText.trim(), r.querySelector('.numfield').value]));
    await main.screenshot({ path: join(OUT, 'review.png') });
    const got = Object.fromEntries(rows);
    for (const [k, v] of Object.entries({ Ticket: '536', Gumdrops: '257', Stinger: '10', 'Micro-Converter': '5', Honeysuckle: '41', Whirligig: '8' })) assert.equal(got[k], v, `${k}: ${JSON.stringify(rows)}`);
    await main.evaluate(() => { for (const c of document.querySelectorAll('.review [role=checkbox][aria-checked=false]')) if (c.closest('tr').querySelector('.right small') === null) c.click(); });
    await until(() => main.evaluate(() => { const b = document.querySelector('.page-head .primary'); b?.click(); return !!b; }), 'the update button');
    const s = await until(async () => { const x = await store(main); return x.scans?.length === 1 && x.inventory.ticket === 536 && x; }, 'the applied scan');
    assert.deepEqual([s.inventory.gumdrops, s.inventory.whirligig, s.inventory['field-dice']], [257, 8, undefined]);
  },
  async 'undoes the last scan'() { await click(main, 'Undo last scan'); await until(async () => { const x = await store(main); return x.scans[0].undone && !x.inventory.ticket; }, 'the undone scan'); },
  async 'detaches when the game closes'() {
    await win(GAME, { do: 'close' }); await until(async () => !(await win(GAME)), 'the game to close');
    await until(async () => !(await invoke(main, 'status')).attached, 'detaching when the game closes');
  },
  async 'guided scan reads a scrolling window to the end'() {
    if (HIDDEN) return SKIP;
    game = start(join(DEBUG, 'examples/fake_game.exe'), ['self']);
    await until(() => win(GAME), 'the test game'); await win(GAME, { do: 'front' });
    await main.evaluate(() => { location.hash = '#/scanner'; });
    await unfold(); await click(main, 'Start guided scan');
    const p = await page('progress');
    await until(async () => (await win('HiveLens scan'))?.visible, 'the progress window');
    await until(() => p.evaluate(() => Number(document.querySelector('.counts b').innerText) > 5), 'progress', 20000);
    await win(GAME, { do: 'shot', file: join(OUT, 'scan.png') });
    await has(main, 'Review the scan', 60000);
    const text = await main.evaluate(() => document.querySelector('main').innerText);
    await main.screenshot({ path: join(OUT, 'guided.png') });
    assert.match(text, /The whole inventory was read, from top to bottom/);
    const rows = await main.evaluate(() => Object.fromEntries([...document.querySelectorAll('.review tbody tr')].map((r) => [r.querySelector('.itemcell input')?.value ?? r.querySelector('.itemcell').innerText.trim(), r.querySelector('.numfield').value])));
    assert.deepEqual([rows.Ticket, rows['Gingerbread Bear'], rows.Honeysuckle], ['536', '143', '41'], JSON.stringify(rows));
    assert.equal((await win('HiveLens scan')).visible, false);
    await click(main, 'Discard');
    return text.match(/\d+ items read in [\d.]+ s/)[0];
  },
  async 'cancelling stops a scan and changes nothing'() {
    if (HIDDEN) return SKIP;
    const before = JSON.stringify((await store(main)).inventory);
    await win(GAME, { do: 'close' }); await until(async () => !(await win(GAME)), 'the game to close');
    game = start(join(DEBUG, 'examples/fake_game.exe')); await until(() => win(GAME), 'the test game');
    await unfold(); await click(main, 'Start guided scan'); await until(async () => (await invoke(main, 'status')).scanning, 'the scan');
    await invoke(main, 'scan_stop', { finish: false }); await until(async () => !(await invoke(main, 'status')).scanning, 'the stop');
    assert.equal(JSON.stringify((await store(main)).inventory), before);
  },
  async 'automatic scan asks first'() { await main.evaluate(() => document.querySelectorAll('main details.panel').forEach((d) => { d.open = true; })); await click(main, 'Start automatic scan'); await has(main, 'Let the scan use your mouse?'); await click(main, 'Cancel'); assert.equal((await invoke(main, 'status')).scanning, false); },
  async 'automatic scan moves the mouse, opens the inventory and reads it all'() {
    if (HIDDEN) return SKIP;
    await win(GAME, { do: 'front' });
    await click(main, 'Start automatic scan'); await click(main, 'Allow and start');
    await has(main, 'Review the scan', 60000);
    const text = await main.evaluate(() => document.querySelector('main').innerText);
    assert.match(text, /The whole inventory was read, from top to bottom/);
    await click(main, 'Discard');
    return text.match(/\d+ items read in [\d.]+ s/)[0];
  },
  async 'live tracking counts each message once and reads the honey'() {
    if (HIDDEN) return SKIP;
    await win(GAME, { do: 'close' }); await until(async () => !(await win(GAME)), 'the game to close');
    const before = (await store(main)).inventory;
    await click(main, 'Live tracking'); await until(async () => (await store(main)).desktop.live.on, 'the switch');
    game = start(join(DEBUG, 'examples/fake_game.exe'), ['live']); await until(() => win(GAME), 'the test game'); await win(GAME, { do: 'front' });
    const s = await until(async () => { const i = (await store(main)).inventory; return i.honey === 85458433 && (i.treat ?? 0) > (before.treat ?? 0) && i; }, 'the pickups', 20000);
    await wait(2500);
    const i = (await store(main)).inventory;
    assert.deepEqual(['blueberry', 'royal-jelly', 'sunflower-seed', 'treat'].map((k) => (i[k] ?? 0) - (before[k] ?? 0)), [3, 1, 12, 1], JSON.stringify(s));
    await click(main, 'Live tracking'); await until(async () => !(await store(main)).desktop.live.on, 'the switch');
  },
  async 'settings pages open and the preview reacts'() {
    for (const s of ['general', 'appearance', 'overlay', 'roblox', 'scanner', 'calibration', 'shortcuts', 'notifications', 'privacy', 'data', 'about']) { await main.evaluate((x) => { location.hash = `#/settings/${x}`; }, s); await until(() => main.evaluate(() => !!document.querySelector('.settings .panel')), s); await wait(120); await main.screenshot({ path: join(OUT, `settings-${s}.png`) }); }
    await main.evaluate(() => { location.hash = '#/settings/overlay'; }); await click(main, 'Wide'); await until(() => main.evaluate(() => Math.round(document.querySelector('.preview-stage .glass').offsetWidth) === 400), 'the preview width');
    await main.evaluate(() => { location.hash = '#/history'; }); await has(main, 'Scan history'); await wait(200); await main.screenshot({ path: join(OUT, 'history.png') });
  },
  async 'reports shortcuts that clash'() {
    const s = await store(main); await invoke(main, 'store_set', { values: { desktop: { ...s.desktop, shortcuts: { ...s.desktop.shortcuts, hide: 'Ctrl+Alt+Shift+F9', click: 'Ctrl+Alt+Shift+F9' } } } });
    await until(async () => Object.keys(await invoke(main, 'shortcut_errors')).length >= 1, 'the clash');
    return JSON.stringify(await invoke(main, 'shortcut_errors'));
  },
  async 'window options apply'() {
    const set = async (v) => { const s = await store(main); await invoke(main, 'store_set', { values: { desktop: { ...s.desktop, window: { ...s.desktop.window, ...v } } } }); };
    await set({ alwaysOnTop: true }); await until(async () => (await win('HiveLens')).topmost, 'always on top'); await set({ alwaysOnTop: false }); await until(async () => !(await win('HiveLens')).topmost, 'normal order');
  },
  async 'keeps everything after a restart, and exits completely'() {
    const before = await store(main);
    const gone = new Promise((r) => app.on('exit', r));
    await invoke(main, 'action', { name: 'exit' }).catch(() => undefined);
    await Promise.race([gone, wait(8000).then(() => { throw new Error('still running'); })]);
    assert.equal(await win(OVER), null);
    main = await launch();
    const after = await store(main);
    assert.deepEqual([after.plans, after.inventory, after.scans.length], [before.plans, before.inventory, before.scans.length]);
  },
};
const errors = [];
const watch = () => main.on('pageerror', (e) => errors.push(e.message));
watch();
try {
  for (const [name, fn] of Object.entries(tests)) {
    const t = Date.now();
    try { const note = await fn(); if (note === SKIP) { results.push({ name, ok: true, skipped: true }); console.log(`skip ${name}  (needs a desktop in use)`); continue; } results.push({ name, ok: true, ms: Date.now() - t, note }); console.log(`ok   ${name}${note ? `  [${note}]` : ''}`); } catch (e) { results.push({ name, ok: false, error: e.message }); console.log(`FAIL ${name}\n     ${e.message.slice(0, 500)}`); }
  }
  if (errors.length) { results.push({ name: 'no page errors', ok: false, error: errors.join('; ') }); console.log('FAIL page errors', errors); }
} finally {
  await invoke(main, 'action', { name: 'exit' }).catch(() => undefined);
  await wait(800);
  await win('', { do: 'back', hwnd: user.front });
  for (const p of running) p.kill();
  await wait(300);
  try { rmSync(data, { recursive: true, force: true }); } catch { /* the web view can hold its cache for a moment */ }
}
writeFileSync(`tests/desktop/results${HIDDEN ? '-hidden' : ''}.json`, JSON.stringify({ desktop: HIDDEN ? 'invisible' : 'normal', at: new Date().toISOString(), program: process.argv[2] ? 'release' : 'debug', results }, null, 2));
const bad = results.filter((r) => !r.ok).length;
const skipped = results.filter((r) => r.skipped).length;
console.log(`${results.length - bad - skipped} passed, ${bad} failed, ${skipped} skipped`);
process.exit(bad ? 1 : 0);
