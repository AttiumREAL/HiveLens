// Tests every planner page of the program in a hidden browser, with a stand-in for the native side.
// Usage: node tests/planner/run.mjs [--only=words from the title]   Needs: npm run pages
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as chrome from './chrome.mjs';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = 'tests/planner/out';
mkdirSync(OUT, { recursive: true });

/** Finds a visible element by selector and exact text or label, then clicks it like a user. */
const click = async (p, sel, text) => {
  await p.until((s, t) => {
    document.querySelectorAll('[data-hit]').forEach((e) => e.removeAttribute('data-hit'));
    const el = [...document.querySelectorAll(s)].find((e) => e.getClientRects().length && !e.disabled && (t === null || e.innerText.trim() === t || e.getAttribute('aria-label') === t));
    if (!el || document.getAnimations().some((a) => a.playState === 'running' && a.effect?.target?.contains(el))) return false;
    el.scrollIntoView({ block: 'center' });
    el.setAttribute('data-hit', '');
    return true;
  }, sel, text ?? null);
  await p.native('[data-hit]');
};
const fill = async (p, label, text) => { await click(p, 'input,textarea', label); await p.keys(['Control+a']); await p.keys(text); };
const text = (p, sel = 'main') => p.ev((s) => document.querySelector(s)?.innerText ?? '', sel);
const has = (p, t, sel = 'body') => p.until((x, s) => document.querySelector(s)?.innerText.includes(x), t, sel);
const value = (p, label) => p.ev((l) => [...document.querySelectorAll('input')].find((e) => e.getAttribute('aria-label') === l)?.value, label);
const checked = (p, name) => p.ev((n) => [...document.querySelectorAll('[role=checkbox]')].find((e) => e.getAttribute('aria-label').startsWith(`${n},`) || e.getAttribute('aria-label') === n)?.getAttribute('aria-checked'), name);
const search = async (p, q, label = 'Search items') => { await click(p, '[role=combobox]'); await p.keys(q); await p.until(() => !!document.querySelector('[role=option]')); };

/** Opens the folded panels of a page, as a user would to see everything. */
const unfold = (p) => p.until(() => { const l = [...document.querySelectorAll('main details.panel')]; l.forEach((d) => { d.open = true; }); return l.length > 0; });
const tests = {
  async 'planner: search with an abbreviation and keyboard'({ planner: p }) {
    await search(p, 'RJ');
    assert.equal(await p.ev(() => document.querySelector('[role=option] b').innerText), 'Royal Jelly');
    await p.keys(['Escape']);
    await p.keys(['/']);
    await p.keys('gumyballer');
    await p.until(() => document.querySelector('[role=option] b')?.innerText === 'Gummyballer');
    await p.keys(['Enter']);
    await p.until(() => document.querySelector('h1').innerText === 'Gummyballer');
  },
  async 'calculator: nested recipe, inspection does not change totals'({ planner: p }) {
    await p.goto('planner.html#/calculator/glue/10');
    await has(p, 'Glue');
    await unfold(p);
    const rail = await text(p, '.rail');
    for (const t of ['100', '1,500', '50m', '1d 18h 30m', '60']) assert.ok(rail.includes(t), `summary shows ${t}`);
    await click(p, 'button', 'Open Gumdrops recipe');
    await has(p, 'Show recipe for');
    assert.match(await text(p, '.tbody .tree'), /Pineapple\s+1,500/);
    await p.ev(() => { const s = document.querySelector('.inspect select'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'one'); s.dispatchEvent(new Event('change', { bubbles: true })); });
    await has(p, 'Looking only');
    assert.match(await text(p, '.tbody .tree'), /Pineapple\s+3\b/);
    assert.equal(await text(p, '.rail'), rail);
  },
  async 'calculator: every view, expand all, collapse all'({ planner: p }) {
    await p.goto('planner.html#/calculator/gummyballer/1');
    await click(p, 'button', 'Expand all');
    await p.until(() => document.querySelectorAll('.tree .open').length > 8);
    await click(p, 'button', 'Collapse all');
    await p.until(() => document.querySelectorAll('.tree .open').length === 0);
    for (const [tab, t] of [['Plain list', 'Caustic Wax'], ['Raw materials', 'Honeysuckle'], ['Missing', 'Use my inventory'], ['Crafting order', 'Craft in this order']]) { await click(p, '[role=tab]', tab); await has(p, t, '.view'); }
    await click(p, '[role=tab]', 'Materials');
  },
  async 'calculator: quantity buttons, typing and presets'({ planner: p }) {
    await p.goto('planner.html#/calculator/glue/1');
    await click(p, 'button', 'One more');
    await p.until(() => location.hash.endsWith('/glue/2'));
    await fill(p, 'Quantity', '2500');
    await p.until(() => location.hash.endsWith('/glue/2500'));
    await unfold(p);
    await has(p, '375,000', '.rail');
  },
  async 'checklist: check, partial amounts, undo, reset, persistence'({ planner: p }) {
    await p.goto('planner.html#/calculator/glue/10');
    await unfold(p);
    // Materials come first. A crafted one opens into its raw materials.
    await p.until(() => !!document.querySelector('[aria-label^="Gumdrops, 0 of"]') && !document.querySelector('[aria-label^="Blueberry, 0 of"]'));
    await click(p, '.checklist button', 'Gumdrops');
    await p.until(() => !!document.querySelector('.subrows [aria-label="Blueberry for Gumdrops, 0 of 1,500"]'));
    await click(p, '.checklist [role=tab]', 'Raw materials');
    await click(p, '[role=checkbox]', 'Royal Jelly, 0 of 100');
    await p.until(() => !!document.querySelector('[aria-label="Royal Jelly, 100 of 100"][aria-checked=true]'));
    await fill(p, 'Blueberry collected', '850');
    await p.until(() => !!document.querySelector('[aria-label="Blueberry, 850 of 1,500"][aria-checked=mixed]'));
    await p.reload();
    await unfold(p);
    await p.until(() => !!document.querySelector('[aria-label="Blueberry, 850 of 1,500"]'));
    assert.equal(await checked(p, 'Royal Jelly'), 'true');
    await click(p, '[role=checkbox]', 'Blueberry, 850 of 1,500');
    await click(p, '[role=checkbox]', 'Blueberry, 1,500 of 1,500');
    await p.until(() => !!document.querySelector('[aria-label="Blueberry, 850 of 1,500"]'));
    await click(p, '.top button', 'Undo');
    await p.until(() => !!document.querySelector('[aria-label="Blueberry, 1,500 of 1,500"]'));
    await click(p, '.top button', 'Redo');
    await click(p, '.checklist summary', 'Options');
    await click(p, '.checklist button', 'Reset');
    await click(p, 'dialog button', 'Reset checklist');
    await p.until(() => !!document.querySelector('[aria-label="Royal Jelly, 0 of 100"]'));
    await click(p, '.toast button', 'Undo');
    await p.until(() => !!document.querySelector('[aria-label="Blueberry, 850 of 1,500"]'));
    await click(p, '.checklist [role=tab]', 'Materials');
    await p.until(() => !document.querySelector('[aria-label="Blueberry, 850 of 1,500"]'));
  },
  async 'inventory and Mark crafted'({ planner: p }) {
    await p.goto('planner.html#/inventory');
    await click(p, 'main summary', 'More');
    await click(p, 'button', 'Edit as text');
    await click(p, 'textarea', 'Inventory text');
    await p.keys(['Control+a']);
    await p.keys('Royal Jelly: 100');
    await p.keys(['Enter']);
    await p.keys('500 Gumdrops');
    await click(p, 'dialog button', 'Save 2 items');
    await has(p, 'Inventory saved');
    await p.goto('planner.html#/calculator/glue/10');
    await unfold(p);
    await has(p, 'All raw materials covered', '.rail');
    await has(p, 'You can craft 10 right now', '.rail');
    await click(p, '.stage:last-child button', 'Mark crafted');
    await has(p, 'Crafted 10 Glues');
    await p.goto('planner.html#/inventory');
    await has(p, 'Glue');
    assert.equal(await value(p, 'Glue owned'), '10');
    assert.equal(await value(p, 'Gumdrops owned'), undefined);
    await p.goto('planner.html#/reverse');
    await has(p, 'What can I craft?');
  },
  async 'plans: add goals, combined totals, reorder, complete, remove, undo'({ planner: p }) {
    await p.goto('planner.html#/plan');
    for (const q of ['Glue', 'Red Extract']) { await p.ev(() => document.querySelector('main [role=combobox]').focus()); await p.keys(q); await p.until((x) => document.querySelector('main [role=option] b')?.innerText === x, q); await p.keys(['Enter']); await p.until((x) => [...document.querySelectorAll('.goal .name')].some((e) => e.innerText === x), q); }
    await click(p, '[role=tab]', 'All raw materials');
    await p.until(() => /Royal Jelly\s+(Have.*\s+)?20\b/.test(document.querySelector('.view').innerText));
    await p.ev(() => document.querySelectorAll('.handle')[1].focus());
    await p.keys(['ArrowUp']);
    await p.until(() => document.querySelector('.goal .name').innerText === 'Red Extract');
    await click(p, '.goal button', 'More for Red Extract');
    await click(p, '.goal button', 'Complete');
    await p.until(() => !!document.querySelector('.goal.done'));
    await click(p, '.goal button', 'More for Glue');
    await click(p, 'button', 'Remove Glue');
    await p.until(() => document.querySelectorAll('.goal').length === 1);
    await p.keys(['Control+z']);
    await p.until(() => document.querySelectorAll('.goal').length === 2);
  },
  async 'plans: drag and drop'({ planner: p, b }) {
    await p.goto('planner.html#/plan');
    const first = () => document.querySelector('.goal .name').innerText;
    const before = await p.ev(first);
    // Dispatches the same drag events the browser sends, since neither driver can start a native drag headlessly.
    await p.ev(() => { const [a, c] = document.querySelectorAll('.goal'); const dt = new DataTransfer(); const go = (el, t) => el.dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dt })); go(a.querySelector('.handle'), 'dragstart'); go(c, 'dragover'); go(c, 'drop'); go(a.querySelector('.handle'), 'dragend'); });
    await p.until((x) => document.querySelector('.goal .name').innerText !== x, before);
  },
  async 'share menu: every text copy and Discord'({ planner: p, b }) {
    await p.goto('planner.html#/calculator/glue/10');
    for (const [name, want] of [['Copy raw materials', 'Total Raw Materials'], ['Copy missing materials', 'Still Missing'], ['Copy crafting tree', '└── Blueberry ×1,500'], ['Copy checklist', 'Completed entries'], ['Copy everything', 'Crafting Tree'], ['Copy for Discord', '**📦 Crafting Requirements**']]) {
      await click(p, 'button', 'Share');
      await click(p, '.menu button', name);
      let got = '';
      for (let i = 0; i < 30 && !got.includes(want); i++) { await wait(50); got = await b.clipboardText(); }
      assert.ok(got.includes(want), `${name}: ${got.slice(0, 120)}`);
    }
  },
  async 'image designer: all styles and themes, PNG saving and copying'({ planner: p, b }) {
    await p.goto('planner.html#/share/glue/10');
    await p.until(() => !!document.querySelector('.preview img') && document.querySelector('.preview').getAttribute('aria-busy') === 'false');
    const pick = (i, v) => p.ev((n, x) => { const s = document.querySelectorAll('.image-opts select')[n]; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, x); s.dispatchEvent(new Event('change', { bubbles: true })); }, i, v);
    for (const [layout, theme] of [['compact', 'dark'], ['detailed', 'light'], ['checklist', 'honey'], ['shopping', 'wiki'], ['tree', 'dark'], ['progress', 'honey']]) {
      const old = await p.ev(() => document.querySelector('.preview img').src);
      await pick(0, layout); await pick(1, theme);
      await p.until((o) => { const i = document.querySelector('.preview img'); return i && i.src !== o && i.complete && i.naturalWidth === 1280 && document.querySelector('.preview').getAttribute('aria-busy') === 'false'; }, old);
      const data = await p.ev(async () => { const buf = new Uint8Array(await (await fetch(document.querySelector('.preview img').src)).arrayBuffer()); let s = ''; for (const x of buf) s += String.fromCharCode(x); return btoa(s); });
      writeFileSync(`${OUT}/image-${layout}-${theme}.png`, Buffer.from(data, 'base64'));
    }
    await click(p, 'dialog button', 'Download PNG');
    await p.until(() => !!window.__saved);
    const saved = await p.ev(() => window.__saved);
    assert.match(saved.name, /^glue-x10-progress.*\.png$/);
    assert.equal(chrome.pngWidth(Buffer.from(saved.data, 'base64')), 1280, 'the PNG handed to the save window');
    await click(p, 'dialog button', 'Copy image');
    await has(p, 'Image copied');
    assert.equal(await b.clipboardImage(), true);
    await click(p, 'dialog button', 'Close');
  },
  async 'plan code: export, import, bad input'({ planner: p, b }) {
    await p.goto('planner.html#/plan');
    await click(p, 'button', 'Share plan');
    await click(p, '.menu button', 'Copy plan code');
    await has(p, 'Plan code copied');
    const code = await b.clipboardText();
    assert.match(code, /^BSSP1:/);
    await p.goto('planner.html#/saved');
    const n = await p.ev(() => document.querySelectorAll('.plans li').length);
    await click(p, 'button', 'Import plan');
    await p.keys('nonsense');
    await has(p, 'not a plan code', 'dialog');
    await p.keys(['Control+a']);
    await p.ev((c) => { const t = document.querySelector('dialog textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, c); t.dispatchEvent(new Event('input', { bubbles: true })); }, code);
    await click(p, 'dialog .primary', 'Import plan');
    await p.until((x) => document.querySelectorAll('.plans li').length === x + 1, n);
  },
  async 'long plan: Discord parts and several images'({ planner: p, b }) {
    const { default: items } = { default: JSON.parse(readFileSync('src/data/items.json', 'utf8')) };
    const goals = items.filter((i) => i.role === 'final').slice(0, 45).map((i) => ({ item: i.id, qty: 2 }));
    await p.goto('planner.html#/saved');
    await click(p, 'button', 'Import plan');
    await p.ev((c) => { const t = document.querySelector('dialog textarea'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, c); t.dispatchEvent(new Event('input', { bubbles: true })); }, JSON.stringify({ format: 'bss-crafting-planner/plan', version: 1, plan: { name: 'Long plan', goals } }));
    await click(p, 'dialog .primary', 'Import plan');
    await p.goto('planner.html#/plan');
    await click(p, 'button', 'Share plan');
    await click(p, '.menu button', 'Copy for Discord');
    await has(p, 'Discord messages', 'dialog');
    const sizes = await p.ev(() => [...document.querySelectorAll('dialog pre')].map((e) => e.textContent.length));
    assert.ok(sizes.length > 1 && sizes.every((n) => n <= 2000), sizes.join());
    await click(p, 'dialog .msg button', 'Copy');
    await has(p, 'Part 1 copied');
    assert.equal((await b.clipboardText()).replace(/\r/g, '').length, sizes[0]);
    await click(p, 'dialog button', 'Close');
    await p.goto('planner.html#/share/plan');
    await p.until(() => document.querySelectorAll('.preview img').length > 1);
    await has(p, 'Image 2 of', 'dialog');
    await click(p, 'dialog button', 'Close');
    await p.goto('planner.html#/saved');
    await click(p, 'button', 'Delete Long plan');
    await click(p, 'dialog button', 'Delete plan');
    await p.until(() => !document.querySelector('.plans').innerText.includes('Long plan'));
  },
  async 'item panel: guide loads, links stack and go back'({ planner: p }) {
    await p.goto('planner.html#/item/enzymes');
    await has(p, 'Blender recipe', '.drawer');
    await p.until(() => document.querySelectorAll('.drawer .acq').length > 2);
    await click(p, '.drawer .ings button');
    await p.until(() => document.querySelector('.drawer h2').innerText !== 'Enzymes');
    await p.keys(['Escape']);
    await p.until(() => document.querySelector('.drawer h2')?.innerText === 'Enzymes');
    await p.keys(['Escape']);
    await p.until(() => !document.querySelector('.drawer'));
  },
  async 'settings: themes, density, linked inventory'({ planner: p }) {
    await p.goto('planner.html#/settings/appearance');
    await p.until(() => !!document.querySelector('select[aria-label=Theme]'));
    for (const t of ['light', 'wiki', 'dark']) { await p.ev((x) => { const s = document.querySelector('select[aria-label=Theme]'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, x); s.dispatchEvent(new Event('change', { bubbles: true })); }, t); await p.until((x) => document.documentElement.dataset.theme === x, t); }
    await p.goto('planner.html#/settings');
    const toggle = () => p.until(() => { const s = [...document.querySelectorAll('.switch')].find((e) => e.innerText.startsWith('Link checklists')); s?.click(); return !!s; });
    await toggle();
    await p.goto('planner.html#/calculator/glue/10');
    await unfold(p);
    await click(p, '.checklist summary', 'Options');
    await has(p, 'Counts come from your inventory');
    await p.goto('planner.html#/settings');
    await toggle();
  },
  async 'every page fits from 360 to 1400 pixels wide'({ planner: p, b }) {
    for (const [w, h] of [[1400, 900], [1024, 800], [768, 900], [360, 740]]) {
      await p.size(w, h);
      for (const page of ['dashboard', 'items', 'calculator', 'plan', 'checklist', 'inventory', 'shopping', 'reverse', 'compare', 'favourites', 'recent', 'saved', 'settings']) {
        await p.ev((x) => { location.hash = `#/${x}`; }, page);
        await p.until((x) => document.querySelector(`nav [aria-current=page]`)?.getAttribute('href').startsWith(`#/${x}`), page);
        const over = await p.ev(() => document.documentElement.scrollWidth - innerWidth);
        assert.ok(over <= 0, `${page} at ${w}px is ${over}px too wide`);
      }
    }
    await p.size(1400, 950);
  },
  async 'offline: every picture loads'({ planner: p }) {
    await p.goto('planner.html#/items/all');
    await p.until(() => document.querySelectorAll('.card').length > 200);
    const broken = await p.ev(async () => { const l = [...document.querySelectorAll('.card img')]; const r = await Promise.all(l.map((i) => { const x = new Image(); x.src = i.src; return x.decode().then(() => null, () => i.src); })); return [l.length, r.filter(Boolean)]; });
    assert.deepEqual(broken[1], []);
    assert.ok(broken[0] > 200, `${broken[0]} pictures`);
  },
};

const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
const profile = mkdtempSync(join(tmpdir(), 'bss-pages-'));
const results = [];
let b = await chrome.launch(join(profile, 'p'));
const { version } = b;
const ctx = { b, planner: await b.open('planner.html') };
const run = async (title, fn) => {
  const t = Date.now();
  try { await fn(); results.push({ title, ok: true }); console.log(`ok   ${title} (${Date.now() - t} ms)`); } catch (e) { results.push({ title, ok: false, error: e.message }); console.log(`FAIL ${title}\n     ${e.message.slice(0, 500)}`); await ctx.planner.shot(`${OUT}/fail.png`).catch(() => {}); await ctx.planner.reload().catch(() => {}); }
};
for (const [title, fn] of Object.entries(tests)) if (!only || title.includes(only)) await run(title, () => fn(ctx));
if (!only) {
  await run('no script errors', async () => assert.deepEqual(b.errors, []));
  await run('no request leaves the program', async () => assert.deepEqual(b.requests.filter((u) => !u.startsWith(b.base) && !/^(blob|data|about):/.test(u)), []));
  await run('data survives a restart', async () => {
    await ctx.planner.goto('planner.html#/inventory');
    assert.equal(await value(ctx.planner, 'Glue owned'), '10');
    await wait(400);
    await b.close();
    b = await chrome.launch(join(profile, 'p'), b.port);
    const p = await b.open('planner.html#/inventory');
    assert.equal(await value(p, 'Glue owned'), '10');
  });
}
await b.close();
await wait(300);
try { rmSync(profile, { recursive: true, force: true }); } catch { /* still locked: left in the temp folder */ }
const passed = results.filter((r) => r.ok).length;
if (!only) writeFileSync('tests/planner/results.json', JSON.stringify({ date: new Date().toISOString(), browser: version, results }, null, 2));
console.log(`${passed}/${results.length} passed`);
process.exit(passed < results.length ? 1 : 0);
