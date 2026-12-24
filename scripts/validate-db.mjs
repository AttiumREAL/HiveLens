// Integrity checks for the bundled database. Exits non-zero on any error.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
const read = (p) => JSON.parse(readFileSync(p));
const items = read('src/data/items.json');
const recipes = read('src/data/recipes.json');
const acquisition = read('src/data/acquisition.json');
const locations = read('src/data/locations.json');
const images = read('src/data/images.json');
const errors = [];
const warnings = [];
const ids = new Set();
const names = new Set();
for (const i of items) {
  if (!i.id || !/^[a-z0-9-]+$/.test(i.id)) errors.push(`Bad or missing id: ${i.name}`);
  if (ids.has(i.id)) errors.push(`Duplicate id ${i.id}`);
  if (names.has(i.name.toLowerCase())) errors.push(`Duplicate name ${i.name}`);
  ids.add(i.id); names.add(i.name.toLowerCase());
  if (!i.image || !existsSync(`public/${i.image}`)) errors.push(`Missing image: ${i.name}`);
  if (!images[i.id]?.originalUrl?.startsWith('https://static.wikia.nocookie.net/bee-swarm-simulator/')) errors.push(`No original image URL: ${i.name}`);
  if (!i.wiki?.startsWith('https://bee-swarm-simulator.fandom.com/wiki/')) errors.push(`No wiki link: ${i.name}`);
  if (!i.revision?.id) errors.push(`No wiki revision: ${i.name}`);
  if (/\{\{|\]\]|\[\[|<br|'''/.test(JSON.stringify([i.description, i.stats, i.foundAt]))) errors.push(`Leftover markup in ${i.name}`);
  if (!acquisition[i.id]) errors.push(`No acquisition record: ${i.name}`);
  if (!i.description) warnings.push(`No description: ${i.name}`);
  const a = acquisition[i.id];
  if (a && !a.methods.length && !a.drops.length && !i.purchases.length && !recipes.some((r) => r.item === i.id) && !i.foundAt) warnings.push(`No acquisition info: ${i.name}`);
  for (const p of i.purchases) if (!(p.amount > 0) || !(p.per > 0)) errors.push(`Bad purchase price: ${i.name}`);
}
const recipeIds = new Set();
for (const r of recipes) {
  if (recipeIds.has(r.id)) errors.push(`Duplicate recipe ${r.id}`);
  recipeIds.add(r.id);
  if (!ids.has(r.item)) errors.push(`Recipe for unknown item ${r.item}`);
  if (!(Number.isInteger(r.output) && r.output > 0)) errors.push(`Bad output in ${r.id}`);
  if (!locations[r.station]) errors.push(`Unknown station "${r.station}" in ${r.id}`);
  if (!r.sources.length) errors.push(`No sources for ${r.id}`);
  if (r.kind !== 'purchase' && r.kind !== 'generator' && !r.ingredients.length) errors.push(`Empty recipe ${r.id}`);
  const seen = new Set();
  for (const { item, qty } of r.ingredients) {
    if (!ids.has(item)) errors.push(`${r.id} needs unknown item ${item}`);
    if (!Number.isInteger(qty) || qty <= 0) errors.push(`${r.id} has bad quantity for ${item}`);
    if (seen.has(item)) errors.push(`${r.id} lists ${item} twice`);
    seen.add(item);
  }
  for (const [c, q] of Object.entries(r.currencies)) if (!Number.isSafeInteger(q) || q < 0) errors.push(`${r.id} has bad ${c} cost`);
}
// Circular dependencies
const byItem = Map.groupBy(recipes, (r) => r.item);
const state = new Map();
const visit = (id, path) => {
  if (state.get(id) === 2) return;
  if (state.get(id) === 1) { errors.push(`Circular recipe: ${[...path, id].join(' > ')}`); return; }
  state.set(id, 1);
  for (const r of byItem.get(id) ?? []) for (const i of r.ingredients) visit(i.item, [...path, id]);
  state.set(id, 2);
};
for (const id of byItem.keys()) visit(id, []);
for (const f of readdirSync('public/assets/items')) if (!ids.has(f.replace('.webp', ''))) warnings.push(`Unused image ${f}`);
for (const [id, a] of Object.entries(acquisition)) for (const m of a.methods) if (/\{\{|\[\[|\]\]/.test(m.text)) errors.push(`Leftover markup in acquisition of ${id}: ${m.text.slice(0, 80)}`);
console.log(`${items.length} items, ${recipes.length} recipes, ${Object.keys(images).length} images: ${errors.length} errors, ${warnings.length} warnings`);
errors.forEach((e) => console.log('ERROR', e));
warnings.forEach((w) => console.log('warn', w));
process.exitCode = errors.length ? 1 : 0;
