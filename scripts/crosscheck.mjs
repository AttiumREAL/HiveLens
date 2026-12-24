// Compares engine totals with figures wiki editors worked out by hand:
//  1. "raw ingredients cost" lists on equipment pages
//  2. "Total required for all single-purchase items" on ingredient pages
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';
import { loadItemData, clean, costs, plain } from './lib/wikitext.mjs';
loadItemData();
const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', configFile: false, optimizeDeps: { noDiscovery: true } });
const { calculate } = await vite.ssrLoadModule('/src/calculator/engine.ts');
const { db, allItems } = await vite.ssrLoadModule('/src/data/index.ts');
const articles = JSON.parse(readFileSync('wiki-cache/articles.json'));
const byName = new Map(allItems.flatMap((i) => [[i.plural, i], [i.name, i]]));
// Second, much simpler expansion that shares no code with the engine.
const naive = (id, n = 1, o = {}) => { const r = db.recipes.get(id)?.[0]; if (!r?.ingredients.length) o[id] = (o[id] ?? 0) + n; else for (const i of r.ingredients) naive(i.item, i.qty * n, o); return o; };
let agree = 0;
const craftable = allItems.filter((i) => db.recipes.get(i.id)?.[0].ingredients.length);
for (const i of craftable) {
  const a = naive(i.id, 7);
  const b = Object.fromEntries(calculate(db, [{ item: i.id, qty: 7 }]).raw.map((l) => [l.item, l.required]));
  // Bought ingredients (drives) are crafts to the engine and raw to the simple version.
  const same = Object.entries(a).every(([k, v]) => b[k] === v || db.recipes.has(k));
  if (same) agree++; else console.log('  engine and simple expansion differ:', i.name);
}
console.log(`independent expansion: ${agree}/${craftable.length} craftable items agree with the engine`);
const out = { raw: [], totals: [] };
for (const it of allItems) {
  const t = clean(articles[it.page]?.text ?? '');
  const m = t.match(/raw (?:ingredients?|materials?)[^\n]*cost[^\n]*:?\s*\n((?:\*{2,}[^\n]*\n?)+)/i);
  if (!m || !db.recipes.has(it.id)) continue;
  const wiki = {};
  for (const line of m[1].split('\n')) { const plainRow = line.match(/^\*+\s*([\d,]+)\s+(?:\[\[)?([^|\]\n]+?)(?:\||\]|\s+or\s|$)/); const c = costs(line)[0] ?? (plainRow && { qty: Number(plainRow[1].replace(/,/g, '')), name: plainRow[2].trim() }); if (c?.qty && byName.has(c.name) && c.name !== 'Honey') wiki[byName.get(c.name).id] = c.qty; }
  // The wiki may stop at an item it treats as raw; expand to the same depth.
  const mine = Object.fromEntries(calculate(db, [{ item: it.id, qty: 1 }], { direct: Object.keys(wiki) }).raw.map((l) => [l.item, l.required]));
  const diff = [...new Set([...Object.keys(wiki), ...Object.keys(mine)])].filter((k) => wiki[k] !== mine[k]).map((k) => ({ item: k, wiki: wiki[k] ?? null, engine: mine[k] ?? null }));
  out.raw.push({ item: it.name, compared: Object.keys(mine).length, diff });
}
const { usesTotals } = JSON.parse(readFileSync('wiki-cache/report.json'));
const EGGS = ['gummy-bee-egg', 'vicious-bee-egg'];
const once = allItems.filter((i) => (i.equipment || EGGS.includes(i.id)) && !i.removed && !['amulet'].includes(i.category) && db.recipes.has(i.id) && i.id !== 'paper-planter');
for (const [name, wiki] of Object.entries(usesTotals)) {
  const id = byName.get(name).id;
  const users = once.filter((i) => db.recipes.get(i.id)[0].ingredients.some((x) => x.item === id));
  const sum = users.reduce((s, i) => s + db.recipes.get(i.id)[0].ingredients.find((x) => x.item === id).qty, 0);
  out.totals.push({ item: name, wiki, engine: sum });
}
out.independent = { agree, of: craftable.length };
writeFileSync('wiki-cache/crosscheck.json', JSON.stringify(out, null, 1));
console.log(`raw lists: ${out.raw.filter((r) => !r.diff.length).length}/${out.raw.length} match`);
for (const r of out.raw.filter((x) => x.diff.length)) console.log(' ', r.item, r.diff.map((d) => `${d.item} wiki ${d.wiki} / engine ${d.engine}`).join('; '));
console.log(`totals: ${out.totals.filter((r) => r.wiki === r.engine).length}/${out.totals.length} match`);
for (const r of out.totals.filter((x) => x.wiki !== x.engine)) console.log(' ', r.item, 'wiki', r.wiki, 'engine', r.engine);
await vite.close();
