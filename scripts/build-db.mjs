// Step 2 of the database workflow: turns wiki-cache/ into src/data/*.json and
// cross-checks every recipe against each wiki page that repeats it.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { loadItemData, clean, plain, costs, tables, templates, sections, cellItem, cellImage, splitTop } from './lib/wikitext.mjs';

const read = (p) => JSON.parse(readFileSync(p));
const itemData = loadItemData();
const articles = read('wiki-cache/articles.json');
const meta = read('wiki-cache/meta.json');
const curated = read('scripts/data/curated.json');
const problems = [];
const conflicts = [];
const overrides = [];
const text = (p) => articles[p]?.text ?? '';

const CURRENCY = { Honey: 'honey', Ticket: 'ticket', Cog: 'cog', Snowflake: 'snowflake', 'Gingerbread Bear': 'gingerbread', Robux: 'robux', Brick: 'brick' };
const TAB = {
  Tools: 'collector', Bags: 'container', 'Hats/Masks': 'mask', Guards: 'guard', Belts: 'belt', Boots: 'boots', Amulets: 'amulet', 'Glider Tools': 'accessory',
  Planters: 'planter', Sprinklers: 'sprinkler', 'Misc. Items': 'consumable', Dice: 'dice', 'Challenge Passes': 'pass', 'Bee Treats': 'treat', Drives: 'drive',
  'Nectar Vials': 'vial', Balloons: 'balloon', Waxes: 'wax', 'Eggs/Jelly': 'egg', Removed: 'removed',
};
const EQUIPMENT = new Set(['collector', 'container', 'mask', 'guard', 'belt', 'boots', 'amulet', 'accessory', 'planter', 'sprinkler']);
const SKIP = new Set(['Ornaments', 'Sprinkler', 'Sticker Book', 'Beequip Case', 'Nectar Vial']);
const CANON = { 'Supreme Saturator': 'The Supreme Saturator', 'Bubble Bee Man Mask': 'B.B.M. Mask', 'Mondo Bubble Bee Man Mask': 'Mondo B.B.M. Mask', Gumdrop: 'Gumdrops', 'Basic Bee Egg': 'Basic Egg' };
const canon = (n) => CANON[n?.trim()] ?? n?.trim();
const slug = (n) => n.toLowerCase().replace(/['’.]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// ---------------------------------------------------------------- wiki assertions
for (const group of ['items', 'locations', 'requirements', 'purchases', 'recipes', 'scaling']) {
  for (const [name, v] of Object.entries(curated[group])) for (const e of [v].flat()) {
    if (!text(e.page).includes(e.assert)) problems.push(`Curated ${group}/${name}: "${e.assert}" is no longer on "${e.page}"`);
  }
}

// ---------------------------------------------------------------- item index
const items = new Map();
const add = (name, patch) => {
  name = canon(name);
  const cur = items.get(name) ?? { id: slug(name), name, images: [] };
  const { images = [], ...rest } = patch;
  for (const i of images) if (i && !cur.images.includes(i)) cur.images.push(i);
  for (const [k, v] of Object.entries(rest)) if (v !== undefined && v !== '' && cur[k] === undefined) cur[k] = v;
  items.set(name, cur);
};
const recipeSources = {}; // name -> [{page, kind, map}]
const toMap = (list) => {
  const m = {};
  for (const c of list) if (c.name && c.qty) m[canon(c.name)] = (m[canon(c.name)] ?? 0) + c.qty;
  return m;
};
const source = (name, page, kind, map) => { if (Object.keys(map).length) (recipeSources[canon(name)] ??= []).push({ page, kind, map }); };

for (const tab of clean(text('Items')).split(/\n\|-\|\s*\n/)) {
  const label = tab.match(/^\s*([^\n=]+)=\s*$/m)?.[1]?.trim();
  if (!TAB[label]) continue;
  for (const t of tables(tab)) for (const r of t.rows) {
    const name = canon(cellItem(r[0]));
    if (!name || SKIP.has(name)) continue;
    add(name, { category: TAB[label], images: [cellImage(r[0])], indexDescription: plain((r[1] ?? '').split(/\n\s*\*/)[0]), sourceText: plain((r[3] ?? '').replace(/\n\*/g, ', ')) });
    const map = toMap(costs(r[2] ?? ''));
    if (label !== 'Removed' || name === 'Strange Goggles') source(name, 'Items', 'index', map);
  }
}
add('Honey', { category: 'currency', images: ['Honey.png'] });

for (const c of ['Ticket', 'Cog', 'Snowflake', 'Gingerbread Bear']) items.get(c).category = 'currency';
add('Brick', { category: 'currency' });

const SHOPS = Object.keys(articles).filter((k) => /\[\[Category:Shops\]\]/.test(text(k)) && k !== 'Shops' && !/^Bee Bear/.test(k));
const shopOf = {};
for (const shop of [...SHOPS, 'Mountain Top Shop']) {
  for (const t of tables(text(shop))) {
    const head = t.header.map((h) => plain(h));
    const cost = head.findIndex((h) => /^(initial )?cost$/i.test(h));
    const ticketCol = head.findIndex((h) => /^Tickets?$/.test(h));
    const first = /^picture$/i.test(head[0] ?? '') ? 1 : 0;
    for (const r of t.rows) {
      const name = canon(cellItem(r[first] ?? ''));
      if (!name || /^\d/.test(name)) continue;
      const img = cellImage(r[0] ?? '');
      if (cost > 0) {
        const map = toMap(costs(r[cost] ?? ''));
        if (!Object.keys(map).length) continue;
        if (!items.has(name) && !itemData[name] && !articles[name]) continue;
        if (!items.has(name)) add(name, { category: / Bee$/.test(name) ? 'bee' : 'other' });
        add(name, { images: [img] });
        if (!shopOf[name]) shopOf[name] = shop;
        source(name, shop, 'shop', map);
      } else if (shop === 'Ticket Tent' && ticketCol === 1 && / Bee Egg$/.test(name)) {
        const n = Number(plain(r[1]).match(/^\d+/)?.[0]);
        if (name === 'Gummy Bee Egg') continue; // "Removed" tab
        add(name, { category: 'egg', images: [img], indexDescription: plain(r[2] ?? '') });
        (curated.purchases[name] ??= []).push({ shop, currency: 'ticket', amount: n, per: 1, page: shop });
      }
    }
  }
}
for (const [n, s] of [['Demon Mask', 'Lava Obby'], ['Diamond Mask', 'Cloud Obby']]) shopOf[n] = s;

// Remaining articles in the item categories, including beequips.
const inCat = (k, c) => new RegExp(`\\[\\[Category:${c}[\\]|]`, 'i').test(text(k));
const INDEX_PAGES = new Set(['Items', 'Amulet', 'Bags', 'Tools', 'Treats', 'Waxes', 'Drives', 'Egg', 'Planter', 'Sprinklers', 'Beequip', 'Balloon', 'Nectar Vial', 'Sticker', 'Ornaments', 'Hive Slot', 'Present']);
const skipped = [];
for (const k of Object.keys(articles)) {
  if (/^#redirect/i.test(text(k)) || k.includes('/') || items.has(canon(k)) || INDEX_PAGES.has(k)) continue;
  if (inCat(k, 'Beequips')) add(k, { category: 'beequip' });
  else if (inCat(k, 'Items') || inCat(k, 'Inventory')) add(k, { category: 'other' });
}
add('Present', {});
// Items that only appear as text on another page.
for (const [name, c] of Object.entries(curated.items)) add(name, { category: c.category, images: [c.image], indexDescription: c.description });

// ---------------------------------------------------------------- blender
for (const t of tables(text('Blender'))) for (const r of t.rows) {
  source(cellItem(r[0]), 'Blender', 'blender', toMap(costs(r[1])));
  add(cellItem(r[0]), { images: [cellImage(r[0])] });
  shopOf[canon(cellItem(r[0]))] = 'Blender';
}

// ---------------------------------------------------------------- per-article details
const pageOf = (name) => {
  const link = itemData[name]?.link;
  if (link) return link.split('#');
  if (articles[name] && !/^#redirect/i.test(text(name))) return [name];
  const r = text(name).match(/^#redirect\s*\[\[([^\]|]+)/i)?.[1];
  return r ? r.split('#') : [null];
};
const INFOBOX = ['Consumables', 'Accessory', 'Bag', 'Tool', 'Planter', 'Sprinkler', 'Beequip', 'Infobox item'];
for (const it of items.values()) {
  const [page, anchor] = pageOf(it.name);
  it.page = page && articles[page] ? page : null;
  it.anchor = anchor ?? null;
  if (!it.page) continue;
  const body = text(it.page);
  const revision = articles[it.page];
  it.revision = { id: revision.revid, date: revision.timestamp.slice(0, 10) };
  const lead = it.anchor ? '' : plain(sections(clean(body))[0].body.replace(/\{\|[\s\S]*?\n\|\}/g, '')).split(/(?<=[.!?])\s+(?=[A-Z])/).filter((x) => !/not to be confused|this page is|redirect/i.test(x));
  if (lead.length) it.lead = lead[0].length < 60 && lead[1] ? `${lead[0]} ${lead[1]}` : lead[0];
  if (!it.anchor) {
    for (const box of INFOBOX) {
      const b = templates(clean(body), box)[0];
      if (!b) continue;
      const a = b.args;
      const img = (a.image ?? a.image1 ?? '').match(/(?:File:)?([^\[\]|{}<>\n]+?\.(?:png|jpe?g|gif|webp))/i)?.[1];
      it.images.unshift(...[img].filter(Boolean));
      it.infoDescription = plain(a.description ?? '').replace(/^["“]|["”]$/g, '');
      if (a.stats) it.stats = a.stats.split(/<br\s*\/?>|\n\*/i).map(plain).filter(Boolean);
      if (a.cap && /^\d+$/.test(a.cap.trim())) it.cap = Number(a.cap);
      break;
    }
    for (const t of tables(body)) {
      if (/^Crafting Ingredients/i.test(plain(t.header[0] ?? ''))) source(it.name, it.page, 'article', toMap(costs(t.rows[0]?.[0] ?? '')));
    }
  }
}

// ---------------------------------------------------------------- "Crafting Uses" tables on ingredient pages
const usesTotals = {};
for (const it of items.values()) {
  if (!it.page || it.anchor) continue;
  for (const s of sections(clean(text(it.page)))) {
    if (!/^(Crafting )?Uses$/i.test(s.title)) continue;
    const total = costs(s.body.match(/Total required for all single-purchase items:[^\n]*/)?.[0] ?? '')[0];
    if (total?.qty) usesTotals[it.name] = total.qty;
    for (const t of tables(s.body)) for (const r of t.rows) {
      const qty = Number(plain(r[0] ?? '').replace(/,/g, ''));
      const result = canon(cellItem(r[2] ?? ''));
      if (!qty || !items.has(result) || result === it.name) continue;
      source(result, it.page, 'uses', { ...toMap(costs(r[1])), [it.name]: qty });
    }
  }
}

// ---------------------------------------------------------------- recipes
const PRIORITY = { blender: 0, shop: 1, article: 2, index: 3, uses: 4 };
const NOT_RECIPES = new Set(['Gumdrops:index', 'Treat:index', 'Basic Egg:index', 'Moon Amulet:index', 'Star Amulet:index', 'Ant Amulet:index', 'Cog Amulet:index']);
const recipes = [];
const same = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());
let agreeing = 0;
for (const [name, list] of Object.entries(recipeSources)) {
  const it = items.get(name);
  if (!it) { problems.push(`Recipe for unknown item ${name}`); continue; }
  const usable = list.filter((s) => !NOT_RECIPES.has(`${name}:${s.kind}`)).sort((a, b) => PRIORITY[a.kind] - PRIORITY[b.kind]);
  // The value most pages agree on wins; ties go to the most direct source (PRIORITY order).
  const support = (s) => usable.filter((o) => same(o.map, s.map)).length;
  const preferred = usable[0];
  const main = preferred && usable.filter((s) => s.kind !== 'uses').reduce((best, s) => (support(s) > support(best) ? s : best), preferred);
  if (main && main !== preferred && !same(main.map, preferred.map)) overrides.push({ item: name, stalePage: preferred.page, usedPage: main.page, agreeing: support(main), stale: preferred.map, used: main.map });
  if (!main || main.kind === 'uses') continue;
  const keys = Object.keys(main.map);
  // Ticket-only entries in the index (eggs, passes, beans) are purchases, not recipes.
  if (keys.every((k) => k === 'Ticket')) continue;
  const checks = usable.filter((s) => s !== main).map((s) => ({ page: s.page, kind: s.kind, agrees: same(s.map, main.map), map: s.map }));
  const votes = checks.filter((c) => c.agrees).length;
  for (const c of checks.filter((x) => !x.agrees)) {
    const diff = [...new Set([...keys, ...Object.keys(c.map)])].filter((k) => main.map[k] !== c.map[k]).map((k) => `${k}: ${main.map[k] ?? 'none'} vs ${c.map[k] ?? 'none'}`);
    conflicts.push({ item: name, used: main.page, other: c.page, otherKind: c.kind, difference: diff, agreeingSources: votes + 1 });
  }
  if (votes) agreeing++;
  const ingredients = [];
  const currencies = {};
  for (const [k, q] of Object.entries(main.map)) {
    if (CURRENCY[k]) currencies[CURRENCY[k]] = q; else ingredients.push({ item: slug(canon(k)), qty: q });
  }
  const station = shopOf[name] ?? main.page;
  recipes.push({
    id: it.id, item: it.id, output: 1, kind: main.kind === 'blender' ? 'blender' : ingredients.length ? 'shop' : 'purchase', station,
    ingredients, currencies, scaling: curated.scaling[name] && { type: curated.scaling[name].type, note: curated.scaling[name].note },
    requirement: curated.requirements[name]?.text,
    sources: [main.page, ...checks.filter((c) => c.agrees).map((c) => c.page)].filter((v, i, a) => a.indexOf(v) === i),
  });
}
for (const [name, list] of Object.entries(curated.recipes)) list.forEach((r, i) => recipes.push({
  id: `${slug(name)}${list.length > 1 ? `-${slug(r.label)}` : ''}`, item: slug(name), label: r.label, output: 1, kind: r.kind, station: r.station,
  ingredients: Object.entries(r.ingredients ?? {}).map(([k, q]) => ({ item: slug(k), qty: q })), currencies: r.honey ? { honey: r.honey } : {}, requirement: r.unlock, sources: [r.page],
}));

// ---------------------------------------------------------------- acquisition
const CATS = [
  ['shop', /^(purchas|buy|also purchas)/i], ['mob', /^as (a|an) [\w\s]*drop from \[?mobs/i],
  ['craft', /\bblender\b|\bcraft(ing|ed)? it\b/i], ['token', /token (is |hidden|on |behind|under|at |in )|hidden .*token|claim(ed)? once/i],
  ['memory', /memory match/i], ['shrine', /wind shrine/i], ['dispenser', /dispenser|claimed using/i], ['planter', /planter/i], ['sprout', /sprout|magic bean/i],
  ['quest', /quest/i], ['sticker', /sticker stack|sticker-seeker|sticker printer/i],
  ['challenge', /ant challenge|robo bear|robo party|stick bug challenge|retro swarm|puffshroom|honeystorm|meteor/i],
  ['shop', /\bshop\b|ticket tent|purchas|\bbuy|robux|bee bear.s catalog/i], ['code', /\bcodes?\b/i],
  ['event', /beesmas|festive (gift|mark)|gift box|present|egg hunt/i],
  ['boss', /king beetle|tunnel bear|stump snail|coconut crab|mondo chick|commando chick|stick bug|vicious bee|windy bee|snowbear/i],
  ['mob', /\bmobs?\b|ladybug|beetle|spider|mantis|scorpion|werew|aphid|\bant(s)?\b|cog(mower|turret)|mechsquito|zombie|fireflies|frog/i],
  ['field', /field|patch|forest|flowers|leaves|sparkles|pollen/i], ['badge', /badge/i], ['ability', /cub buddy|gifted|ability|festive|bee/i],
];
const categorise = (t, heading) => {
  if (/token loc/i.test(heading)) return 'token';
  for (const [c, re] of CATS) if (re.test(t)) return c;
  return /quest/i.test(heading) ? 'quest' : 'other';
};
const RATE = /(~?\d+(?:\.\d+)?\s?%|\b1\/[\d,]+\b|\b1 in [\d,.]+(?: million)?\b)/;
const certainty = (t, cat) => {
  const random = RATE.test(t) || /\brare|chance|possib|random|\bmay\b|occasional|common|sometimes|potential|\bcan (drop|yield|spawn|appear|give)/i.test(t);
  if (/guarantee|always|every \d+/i.test(t)) return random ? 'mixed' : 'guaranteed';
  if (random) return 'chance';
  if (['shop', 'dispenser', 'craft', 'token'].includes(cat)) return 'guaranteed';
  return 'unspecified';
};
function bullets(body) {
  const out = [];
  const stack = [];
  for (const line of body.split('\n')) {
    const m = line.match(/^([*#:|]+)\s*(.*)$/);
    if (!m || /^\|/.test(m[1]) || !/[*#]/.test(m[1])) continue;
    const t = plain(m[2]);
    if (!t) continue;
    const depth = m[1].replace(/:/g, '').length;
    const node = { text: t, sub: [] };
    while (stack.length && stack.at(-1).depth >= depth) stack.pop();
    (stack.length ? stack.at(-1).node.sub : out).push(node);
    stack.push({ depth, node });
  }
  return out;
}
const flat = (nodes) => nodes.flatMap((n) => [n.text, ...flat(n.sub).map((s) => `– ${s}`)]);
const SEASONAL = /beesmas|bee bear.s catalog|\bpresents?\b to|gift box|samovar|stockings|onett.s lid art|robo party cake/i;
const acquisition = {};
for (const it of items.values()) {
  const methods = [];
  if (it.page) {
    let secs = sections(clean(text(it.page)));
    if (it.anchor) {
      const i = secs.findIndex((s) => s.title.toLowerCase() === it.anchor.toLowerCase());
      const end = i < 0 ? -1 : secs.findIndex((s, j) => j > i && s.level <= secs[i].level);
      secs = i < 0 ? [] : secs.slice(i, end < 0 ? undefined : end);
    }
    let from = -1;
    let old = 99;
    for (const s of secs) {
      if (from >= 0 && s.level <= from) from = -1;
      if (from < 0 && /(ways?|methods?)\b.*obtain|^obtain(ing|able)?$/i.test(s.title) && !/outdated/i.test(s.title)) from = s.level;
      if (from < 0) continue;
      if (s.level <= old) old = /outdated|unobtainable|previous/i.test(s.title) ? s.level : 99;
      const outdated = old !== 99;
      // Collapsed "Outdated" tables sometimes sit inside the main section without a heading.
      for (const b of bullets(s.body)) {
        const category = categorise(b.text, s.title);
        const all = [b.text, ...flat(b.sub)].join(' ');
        methods.push({ category, ...(SEASONAL.test(b.text) && !outdated && { seasonal: true }), text: b.text, ...(b.sub.length && { details: flat(b.sub) }), certainty: outdated ? 'outdated' : certainty(all, category), ...(!outdated && RATE.test(all) && { rate: all.match(RATE)[0] }) });
      }
      if (/\S/.test(s.body) && !bullets(s.body).length && !outdated && !/^\s*\{\|/.test(s.body.trim())) {
        const p = plain(s.body.replace(/\{\|[\s\S]*?\n\|\}/g, ''));
        if (p.length > 20) methods.push({ category: categorise(p, s.title), text: p.slice(0, 600), certainty: certainty(p, 'other') });
      }
    }
  }
  acquisition[it.id] = methods;
}

// ---------------------------------------------------------------- documented drops from the source's own page
const drops = {};
const pushDrop = (name, d) => {
  const it = items.get(canon(name));
  if (!it || it.category === 'currency') return;
  const l = (drops[it.id] ??= []);
  if (!l.some((x) => x.source === d.source && x.note === d.note && x.qty === d.qty)) l.push(d);
};
const expr = (t) => t.replace(/\{\{#expr:\s*([\d.*+\-/() ]+?)\s*round\s*(\d)\s*\}\}/g, (_, e, d) => String(Number(Function(`"use strict";return (${e})`)().toFixed(d))));
{
  const mm = expr(clean(text('Memory Match')));
  const parts = mm.split(/\{\{MemoryMatchInfobox/).slice(1);
  for (const p of parts) {
    const name = p.match(/\|\s*name\s*=\s*([^\n|]+)/)?.[1]?.trim();
    if (!name) continue;
    const seasonal = /winter|event|quest|retro|2x/i.test(name);
    for (const m of p.matchAll(/^\*\s*(.*?)\{\{Cost\|([^}|]+)\|?([^}|]*)[^}]*\}\}\s*(?:\((~?[\d.]+%)\))?/gm)) {
      pushDrop(m[2], { source: name, page: 'Memory Match', category: 'memory', qty: m[3] || null, rate: m[4] ?? null, note: m[4] ? 'Estimated chance per pair drawn' : '', certainty: 'chance', ...(seasonal && { seasonal: true }) });
    }
  }
}
const DROP_PAGES = Object.keys(articles).filter((k) => /\[\[Category:(Mobs|Bosses|Mini Bosses)\]\]/i.test(text(k)) || ['Ant Challenge', 'Robo Bear Challenge', 'Stick Bug Challenge', 'Puffshroom', 'Mythic Meteor Shower', 'Retro Swarm Challenge', 'Stick Nymph'].includes(k));
for (const page of DROP_PAGES) {
  if (/^#redirect/i.test(text(page)) || /\{\{RemovedContent/.test(text(page)) || page.includes('/')) continue;
  let from = -1;
  for (const s of sections(clean(text(page)))) {
    if (from >= 0 && s.level <= from) from = -1;
    if (from < 0 && /drops|rewards|loot/i.test(s.title) && !/outdated|removed/i.test(s.title)) from = s.level;
    if (from < 0 || /outdated|removed/i.test(s.title)) continue;
    let group = '';
    for (const line of s.body.split(/<br\s*\/?>|\n/)) {
      if (/guaranteed/i.test(line) && !/\{\{Cost/.test(line)) group = 'guaranteed';
      else if (/possible|common|rare|chance/i.test(line) && !/\{\{Cost/.test(line)) group = 'chance';
      const cs = costs(line);
      if (cs.length !== 1) { for (const c of cs) pushDrop(c.name, { source: page, page, category: 'mob', qty: c.qty ? String(c.qty) : null, rate: null, note: '', certainty: group || 'unspecified' }); continue; }
      const c = cs[0];
      const note = plain(line.slice(line.indexOf(c.raw) + c.raw.length)).replace(/^[\s\-–:]+/, '');
      const rate = note.match(RATE)?.[0] ?? null;
      pushDrop(c.name, { source: page, page, category: 'mob', qty: c.qty ? String(c.qty) : null, rate, note: note.length < 160 ? note : '', certainty: /guarantee/i.test(note) ? 'guaranteed' : rate || /rare|common|possible/i.test(note) ? 'chance' : group || 'unspecified', ...(/beesmas/i.test(note) && { seasonal: true }) });
    }
  }
}

// ---------------------------------------------------------------- aliases from wiki redirects
const aliasOf = {};
for (const [k, v] of Object.entries(articles)) {
  const r = v.text.match(/^#redirect\s*\[\[([^\]]+)\]\]/i)?.[1];
  if (!r) continue;
  const target = [...items.values()].find((i) => i.name === canon(r.split('|')[0]) || (r.includes('#') && canon(r.split('#')[1]) === i.name));
  if (target && target.name.toLowerCase() !== k.toLowerCase() && !items.has(canon(k))) (aliasOf[target.name] ??= []).push(k);
}

for (const [name, c] of Object.entries(curated.items)) {
  const it = items.get(name);
  Object.assign(it, { page: c.page, anchor: undefined, revision: { id: articles[c.page].revid, date: articles[c.page].timestamp?.slice(0, 10) } });
  if (c.method) acquisition[it.id] = [c.method];
}

// ---------------------------------------------------------------- emit
const used = new Set(recipes.flatMap((r) => r.ingredients.map((i) => i.item)));
const crafted = new Set(recipes.filter((r) => r.ingredients.length).map((r) => r.item));
const byId = new Map([...items.values()].map((i) => [i.id, i]));
for (const r of recipes) for (const i of r.ingredients) if (!byId.has(i.item)) problems.push(`${r.item} uses missing item ${i.item}`);
const removedPage = (it) => it.category === 'removed' || (it.page && !it.anchor && /\{\{(RemovedContent|Unobtainable)/i.test(text(it.page)));
const verified = meta.fetchedAt.slice(0, 10);
const out = [...items.values()].map((it) => {
  const equipment = EQUIPMENT.has(it.category);
  const purchases = (curated.purchases[it.name] ?? []).map(({ assert, ...p }) => p);
  return {
    id: it.id, name: it.name, plural: itemData[it.name]?.plural ?? it.name,
    aliases: [...new Set([...(curated.abbreviations[it.name] ?? []), ...(aliasOf[it.name] ?? []), ...(itemData[it.name]?.plural && itemData[it.name].plural !== it.name ? [itemData[it.name].plural] : [])])],
    category: it.category === 'removed' ? (it.name === 'Strange Goggles' ? 'mask' : 'other') : it.category ?? 'other', equipment: equipment || it.name === 'Strange Goggles',
    role: crafted.has(it.id) ? (used.has(it.id) ? 'intermediate' : 'final') : used.has(it.id) ? 'raw' : 'none',
    description: it.infoDescription || it.indexDescription || (it.lead?.length < 400 ? it.lead : '') || '', ...(it.stats?.length && { stats: it.stats }), ...(it.cap && { cap: it.cap }),
    ...(removedPage(it) && { removed: true }),
    purchases, foundAt: it.sourceText && !/^[-–\s]*$|^none$/i.test(it.sourceText) ? it.sourceText : undefined,
    wiki: it.page ? `https://bee-swarm-simulator.fandom.com/wiki/${encodeURIComponent((it.page).replace(/ /g, '_')).replace(/%2F/g, '/')}${it.anchor ? `#${it.anchor.replace(/ /g, '_')}` : ''}` : null,
    page: it.page, revision: it.revision ?? null, verified, imageCandidates: it.images,
  };
}).sort((a, b) => a.name.localeCompare(b.name));
const dup = out.map((i) => i.id).filter((v, i, a) => a.indexOf(v) !== i);
if (dup.length) problems.push(`Duplicate ids: ${dup}`);
const j = (p, d) => writeFileSync(p, `${JSON.stringify(d, null, 1)}\n`);
writeFileSync('wiki-cache/items-raw.json', JSON.stringify(out, null, 1));
recipes.sort((a, b) => a.id.localeCompare(b.id));
j('src/data/recipes.json', recipes);
j('src/data/acquisition.json', Object.fromEntries(out.map((i) => [i.id, { methods: acquisition[i.id] ?? [], drops: drops[i.id] ?? [] }])));
j('src/data/locations.json', Object.fromEntries(Object.entries(curated.locations).map(([k, { assert, ...v }]) => [k, v])));
j('wiki-cache/report.json', { conflicts, overrides, problems, usesTotals, agreeing, recipeCount: recipes.length, dropPages: DROP_PAGES, shops: SHOPS });
console.log(`${out.length} items, ${recipes.length} recipes (${agreeing} confirmed by a second page), ${conflicts.length} conflicts, ${problems.length} problems`);
for (const p of problems) console.log('PROBLEM', p);
for (const c of conflicts) console.log('CONFLICT', c.item, `[${c.used} vs ${c.other}/${c.otherKind}, ${c.agreeingSources} agree]`, c.difference.join('; '));
for (const o of overrides) console.log('OVERRIDE', o.item, `${o.stalePage} outvoted by ${o.agreeing} pages (used ${o.usedPage})`);
if (problems.length) process.exitCode = 1;
