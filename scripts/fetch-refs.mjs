// Downloads the wiki's in-game inventory screenshots, used to test the inventory scanner.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { api } from './fetch-wiki-api.mjs';
mkdirSync('wiki-cache/refs', { recursive: true });
const articles = JSON.parse(readFileSync('wiki-cache/articles.json'));
const names = new Set();
for (const v of Object.values(articles)) for (const m of v.text.matchAll(/(?:^|File:|=\s*|\[\[)([^\n|[\]=:]*inventor[^\n|[\]]*?\.(?:png|jpe?g|webp))/gim)) names.add(m[1].trim());
const found = [];
const list = [...names];
for (let k = 0; k < list.length; k += 50) {
  const j = await api({ action: 'query', titles: list.slice(k, k + 50).map((t) => `File:${t}`).join('|'), redirects: '1', prop: 'imageinfo', iiprop: 'url|size|user|timestamp' });
  for (const p of j.query.pages) if (p.imageinfo) found.push({ title: p.title, file: p.title.replace('File:', '').replace(/[^\w.]+/g, '_'), ...p.imageinfo[0] });
}
const todo = found.filter((f) => !existsSync(`wiki-cache/refs/${f.file}`));
if (todo.length) {
  writeFileSync('wiki-cache/refs.txt', todo.map((f) => `url = "${f.url}${f.url.includes('?') ? '&' : '?'}format=original"\noutput = "wiki-cache/refs/${f.file}"`).join('\n'));
  execFileSync('curl', ['-sS', '--fail-early', '--fail', '--rate', '8/s', '-A', 'BSSCraftingPlanner-db-updater/1.0', '-K', 'wiki-cache/refs.txt'], { stdio: 'inherit' });
}
writeFileSync('wiki-cache/refs.json', JSON.stringify(found, null, 1));
for (const f of found) console.log(f.file, `${f.width}x${f.height}`, f.timestamp.slice(0, 10));
