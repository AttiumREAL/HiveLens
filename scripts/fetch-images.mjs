// Step 3 of the database workflow: resolves, downloads and normalises the wiki image
// of every item, then writes src/data/items.json and src/data/images.json.
import { mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { api } from './fetch-wiki-api.mjs';

const SIZE = 256; // longest edge of a bundled icon
const raw = JSON.parse(readFileSync('wiki-cache/items-raw.json'));
const pins = JSON.parse(readFileSync('scripts/data/image-overrides.json'));
mkdirSync('wiki-cache/images', { recursive: true });
mkdirSync('public/assets/items', { recursive: true });

const norm = (f) => { const t = f.replace(/_/g, ' ').trim(); return t[0].toUpperCase() + t.slice(1); };
const wanted = new Map(raw.map((i) => [i.id, pins[i.id] ? [norm(pins[i.id])] : [...new Set([...i.imageCandidates, `${i.name}.png`].map(norm))]]));
const titles = [...new Set([...wanted.values()].flat())];
const info = {};
for (let k = 0; k < titles.length; k += 50) {
  const j = await api({ action: 'query', titles: titles.slice(k, k + 50).map((t) => `File:${t}`).join('|'), redirects: '1', prop: 'imageinfo|categories', cllimit: '500', iiprop: 'url|size|mime|user|timestamp' });
  const back = {};
  for (const t of titles.slice(k, k + 50)) back[`File:${t}`] = [t];
  for (const m of [...(j.query.normalized ?? []), ...(j.query.redirects ?? [])]) if (back[m.from]) (back[m.to] ??= []).push(...back[m.from]);
  for (const p of j.query.pages) if (p.imageinfo) for (const t of back[p.title] ?? []) info[t] = { ...p.imageinfo[0], title: p.title, categories: (p.categories ?? []).map((c) => c.title) };
}
// Originals are fetched by one identified, rate-limited curl process. A refusal stops the run.
const cachePath = (i) => `wiki-cache/images/${createHash('sha1').update(i.url).digest('hex')}`;
const todo = [...new Map(Object.values(info).filter((i) => /^image\//.test(i.mime) && !existsSync(cachePath(i))).map((i) => [i.url, i])).values()];
if (todo.length) {
  writeFileSync('wiki-cache/curl.txt', todo.map((i) => `url = "${i.url}${i.url.includes('?') ? '&' : '?'}format=original"\noutput = "${cachePath(i)}"`).join('\n'));
  console.log(`downloading ${todo.length} originals`);
  execFileSync('curl', ['-sS', '--fail-early', '--fail', '--rate', '8/s', '-A', 'BSSCraftingPlanner-db-updater/1.0', '-K', 'wiki-cache/curl.txt'], { stdio: 'inherit' });
}
const download = async (i) => readFileSync(cachePath(i));
/** Rates an image: real transparency first, then resolution. */
async function rate(buf) {
  const img = sharp(buf);
  const m = await img.metadata();
  const { data, info: d } = await img.clone().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const alpha = (x, y) => data[(y * d.width + x) * 4 + 3];
  const corners = [[0, 0], [d.width - 1, 0], [0, d.height - 1], [d.width - 1, d.height - 1]].filter(([x, y]) => alpha(x, y) < 16).length;
  return { corners, edge: Math.max(m.width, m.height), width: m.width, height: m.height };
}
const images = {};
const missing = [];
const opaque = [];
for (const f of readdirSync('public/assets/items')) rmSync(`public/assets/items/${f}`);
const work = [...wanted];
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let job; (job = work.shift()); ) {
    const [id, list] = job;
    let best = null;
    for (const [rank, name] of list.entries()) {
      const i = info[name];
      if (!i || !/^image\//.test(i.mime)) continue;
      const buf = await download(i);
      const r = await rate(buf);
      const score = (r.corners >= 3 ? 1000 : 0) + Math.min(r.edge, SIZE) - rank;
      if (!best || score > best.score) best = { ...r, score, buf, i };
    }
    if (!best) { missing.push(id); continue; }
    if (best.corners < 3) opaque.push(id);
    const out = await sharp(best.buf, { pages: 1 }).trim({ threshold: 1 }).resize({ width: SIZE, height: SIZE, fit: 'inside', withoutEnlargement: true }).webp({ quality: 90, alphaQuality: 100 }).toBuffer({ resolveWithObject: true });
    writeFileSync(`public/assets/items/${id}.webp`, out.data);
    images[id] = {
      file: `assets/items/${id}.webp`, width: out.info.width, height: out.info.height, originalWidth: best.width, originalHeight: best.height,
      originalUrl: best.i.url, filePage: `https://bee-swarm-simulator.fandom.com/wiki/${encodeURIComponent(best.i.title.replace(/ /g, '_'))}`, uploader: best.i.user, uploaded: best.i.timestamp.slice(0, 10),
    };
  }
}));
const sorted = Object.fromEntries(Object.entries(images).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync('src/data/images.json', `${JSON.stringify(sorted, null, 1)}\n`);
writeFileSync('src/data/items.json', `${JSON.stringify(raw.map(({ imageCandidates, ...i }) => ({ ...i, image: sorted[i.id]?.file ?? null })), null, 1)}\n`);
writeFileSync('wiki-cache/image-report.json', JSON.stringify({ missing, opaque }, null, 1));
console.log(`${Object.keys(sorted).length} images, missing: ${missing.join(', ') || 'none'}\nno transparent background: ${opaque.join(', ') || 'none'}`);
