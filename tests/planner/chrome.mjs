import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import puppeteer from 'puppeteer-core';

const PLACES = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'];
export const findChrome = () => process.env.CHROME_PATH ?? PLACES.find((p) => existsSync(p));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json' };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Stands in for the Rust side. Data is kept in localStorage, so it survives a restart. Checklists start unlinked here, because most tests count them separately. */
function native() {
  const KEY = 'native-store';
  const read = () => JSON.parse(localStorage.getItem(KEY) ?? 'null') ?? { settings: { syncChecklist: false } };
  const status = { attached: false, title: '', exe: '', expanded: false, hidden: false, visible: false, clickThrough: false, scanning: false, fullscreen: false };
  let n = 1;
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => undefined };
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } }, transformCallback: () => n++,
    invoke: async (cmd, a) => {
      if (cmd === 'store_all') return read();
      if (cmd === 'store_set') { localStorage.setItem(KEY, JSON.stringify({ ...read(), ...a.values })); return null; }
      if (cmd === 'save_file') { window.__saved = a; return true; }
      return { status, shortcut_errors: {}, windows: [], about: { version: 'test', portable: false, folder: 'test' } }[cmd] ?? null;
    },
  };
}

/** Serves the built pages and opens them in a clean, hidden browser that can reach nothing else, so every test runs offline. */
export async function launch(profile, port = 0) {
  const executablePath = findChrome();
  const server = createServer((q, r) => { const f = join('dist/desktop', decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!existsSync(f)) { r.writeHead(404).end(); return; } r.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream' }).end(readFileSync(f)); });
  await new Promise((ok) => server.listen(port, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await puppeteer.launch({ executablePath, headless: true, protocolTimeout: 12000, userDataDir: profile, args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--no-first-run', '--no-default-browser-check'] });
  const errors = [];
  const requests = [];
  const pages = new Set();
  const open = async (path, width = 1400, height = 950) => {
    const p = await browser.newPage();
    pages.add(p);
    p.on('pageerror', (e) => errors.push(`${path}: ${e.message}`));
    p.on('console', (m) => { if (['error', 'warn'].includes(m.type())) errors.push(`${path}: ${m.text()}`); });
    p.on('requestfailed', (r) => { if (!r.url().startsWith('blob:')) errors.push(`${path}: failed ${r.url()}`); });
    p.on('request', (r) => requests.push(r.url()));
    await p.evaluateOnNewDocument(native);
    const page = {
      raw: p,
      ev: (fn, ...args) => p.evaluate(fn, ...args),
      size: async (w, h) => { await p.setViewport({ width: w, height: h, deviceScaleFactor: 1 }); await wait(60); },
      goto: async (x) => { await p.goto('about:blank'); await p.goto(`${base}/${x}`); await p.waitForSelector('h1'); },
      reload: async () => { await p.reload(); await p.waitForSelector('h1'); },
      until: async (fn, ...args) => { try { await p.waitForFunction(fn, { timeout: 3000, polling: 50 }, ...args); } catch { throw new Error(`Timed out waiting for ${String(fn).slice(0, 160)} ${args.join()}`); } },
      native: async (sel) => { await p.bringToFront(); await p.click(sel); },
      keys: async (text) => { await p.bringToFront(); for (const k of Array.isArray(text) ? text : [text]) { if (!Array.isArray(text)) await p.keyboard.type(k); else { const parts = k.length > 1 ? k.split('+') : [k]; for (const x of parts) await p.keyboard.down(x); for (const x of parts.reverse()) await p.keyboard.up(x); } } },
      shot: (file) => p.screenshot({ path: file }),
      close: async () => { pages.delete(p); await p.close(); },
    };
    await page.size(width, height);
    await page.goto(path);
    return page;
  };
  const reader = async () => { const p = [...pages].at(-1); await p.bringToFront(); return p; };
  await browser.defaultBrowserContext().overridePermissions(base, ['clipboard-read', 'clipboard-write', 'clipboard-sanitized-write']);
  return {
    base, port: server.address().port, version: await browser.version(), open, requests, errors,
    clipboardText: async () => (await reader()).evaluate(() => navigator.clipboard.readText()),
    clipboardImage: async () => (await reader()).evaluate(async () => (await navigator.clipboard.read()).some((i) => i.types.includes('image/png'))),
    close: async () => { await browser.close(); server.closeAllConnections(); await new Promise((ok) => server.close(ok)); },
  };
}
export const pngWidth = (b) => { if (b.toString('latin1', 1, 4) !== 'PNG') throw new Error('not a PNG'); return b.readUInt32BE(16); };
