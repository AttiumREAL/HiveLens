// Prepares what the inventory scanner compares against: every known inventory name, and small copies of the item pictures.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
const items = JSON.parse(readFileSync('src/data/items.json'));
const curated = JSON.parse(readFileSync('scripts/data/curated.json'));
mkdirSync('scanner/data', { recursive: true });
// Inventory entries the planner does not track. Knowing them stops the scanner from mistaking one for a similar name.
const extra = curated.scannerExtraNames.filter((n) => !items.some((i) => i.name.toLowerCase() === n.toLowerCase()));
writeFileSync('scanner/data/items.json', JSON.stringify([...items.map((i) => ({ id: i.id, names: [...new Set([i.name, i.plural].filter(Boolean))] })), ...extra.map((n) => ({ id: null, names: [n] }))]));
const S = 40;
const out = [];
for (const i of items) {
  const { data, info } = await sharp(`public/${i.image}`).resize(S, S, { fit: 'inside' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const id = Buffer.from(i.id);
  out.push(Buffer.from([id.length]), id, Buffer.from([info.width, info.height]), data);
}
writeFileSync('scanner/data/icons.bin', Buffer.concat(out));
console.log(`${items.length} items, ${extra.length} other names, ${out.reduce((n, b) => n + b.length, 0)} bytes of pictures`);
