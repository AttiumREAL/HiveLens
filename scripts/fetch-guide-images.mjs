// Downloads the wiki pictures of bees, bears and bosses that the guide shows, and records where each came from.
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { api } from './fetch-wiki-api.mjs';

const pages = JSON.parse(readFileSync('scripts/data/guide-images.json'));
mkdirSync('public/assets/guide', { recursive: true }); mkdirSync('wiki-cache/images', { recursive: true });
const info = {};
const files = [...new Set(Object.values(pages))];
for (let k = 0; k < files.length; k += 50) {
  const j = await api({ action: 'query', titles: files.slice(k, k + 50).map((f) => `File:${f}`).join('|'), prop: 'imageinfo', iiprop: 'url|size|mime|user|timestamp' });
  for (const p of j.query.pages) if (p.imageinfo) info[p.title.slice(5)] = p.imageinfo[0];
}
const cache = (i) => `wiki-cache/images/${createHash('sha1').update(i.url).digest('hex')}`;
const todo = Object.values(info).filter((i) => !existsSync(cache(i)));
if (todo.length) {
  writeFileSync('wiki-cache/curl.txt', todo.map((i) => `url = "${i.url}${i.url.includes('?') ? '&' : '?'}format=original"\noutput = "${cache(i)}"`).join('\n'));
  execFileSync('curl', ['-sS', '--fail-early', '--fail', '--rate', '1/s', '-A', 'BSSCraftingPlanner-db-updater/1.0', '-K', 'wiki-cache/curl.txt'], { stdio: 'inherit' });
}
const out = {};
for (const [id, file] of Object.entries(pages)) {
  const i = info[file];
  if (!i) { console.log('MISSING', id, file); process.exitCode = 1; continue; }
  const o = await sharp(readFileSync(cache(i)), { pages: 1 }).trim({ threshold: 1 }).resize({ width: 160, height: 160, fit: 'inside', withoutEnlargement: true }).webp({ quality: 86, alphaQuality: 100 }).toBuffer({ resolveWithObject: true });
  writeFileSync(`public/assets/guide/${id}.webp`, o.data);
  const s = await sharp(o.data).ensureAlpha().raw().toBuffer();
  out[id] = { file: `assets/guide/${id}.webp`, originalUrl: i.url, filePage: `https://bee-swarm-simulator.fandom.com/wiki/File:${encodeURIComponent(file.replace(/ /g, '_'))}`, uploader: i.user, uploaded: i.timestamp.slice(0, 10) };
  if (s[3] > 16) console.log('no transparent corner:', id);
}
writeFileSync('src/data/guide-images.json', `${JSON.stringify(out, null, 1)}\n`);
console.log(`${Object.keys(out).length} pictures`);
