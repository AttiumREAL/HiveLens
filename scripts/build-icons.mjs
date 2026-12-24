// Draws every icon file from src/components/art.ts. Needs Chrome or Edge, like the page tests.  Usage: node scripts/build-icons.mjs
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
import { findChrome } from '../tests/planner/chrome.mjs';
import { ICON, MARK, SMALL } from '../src/components/art.ts';

writeFileSync('public/icons/logo.svg', ICON);
writeFileSync('public/icons/mark.svg', MARK);
const dir = mkdtempSync(join(tmpdir(), 'icons-'));
const b = await puppeteer.launch({ executablePath: findChrome(), headless: true, userDataDir: dir });
const p = await b.newPage();
const png = async (svg, n) => { await p.setViewport({ width: n, height: n }); await p.setContent(`<style>*{margin:0}svg{display:block;width:${n}px;height:${n}px}</style>${svg}`); return Buffer.from(await p.screenshot({ omitBackground: true })); };
const at = (n) => png(n <= 32 ? SMALL : ICON, n);
for (const [f, n] of [['32x32', 32], ['64x64', 64], ['128x128', 128], ['128x128@2x', 256], ['icon', 512]]) writeFileSync(`src-tauri/icons/${f}.png`, await at(n));
// An .ico file is a short list followed by the pictures.
const sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256];
const pics = []; for (const n of sizes) pics.push(await at(n));
const head = Buffer.alloc(6 + 16 * sizes.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
let at0 = head.length;
sizes.forEach((n, i) => { const o = 6 + 16 * i; head[o] = n % 256; head[o + 1] = n % 256; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(pics[i].length, o + 8); head.writeUInt32LE(at0, o + 12); at0 += pics[i].length; });
writeFileSync('src-tauri/icons/icon.ico', Buffer.concat([head, ...pics]));
if (process.argv[2]) { await p.setViewport({ width: 1000, height: 540 }); await p.setContent(`<body style="margin:14px;background:#dfe6f2;display:flex;gap:14px;align-items:end;flex-wrap:wrap"><div style="width:420px">${ICON}</div><div style="width:300px">${MARK}</div>${[16, 24, 32].map((n) => `<img width=${n} src="data:image/png;base64,${pics[sizes.indexOf(n)].toString('base64')}">`).join('')}<img width=96 style="image-rendering:pixelated" src="data:image/png;base64,${pics[0].toString('base64')}"></body>`); await p.screenshot({ path: process.argv[2] }); }
await b.close();
rmSync(dir, { recursive: true, force: true });
