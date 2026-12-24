import type { Item } from '../types';
import { allItems, CATEGORY_LABEL, db, FILTERS } from '../data';

const fold = (s: string) => s.toLowerCase().replace(/['’.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const index = allItems.map((item) => {
  const name = fold(item.name);
  const words = name.split(' ');
  return { item, name, words, aliases: item.aliases.map(fold), initials: words.map((w) => w[0]).join(''), category: fold(CATEGORY_LABEL[item.category]) };
});

/** Edit distance counting swapped neighbours as one, stopping early once past `max`. */
export function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let two: number[] = [];
  let one = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(one[j] + 1, row[j - 1] + 1, one[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], two[j - 2] + 1);
    }
    if (Math.min(...row) > max) return max + 1;
    [two, one] = [one, row];
  }
  return one[b.length];
}
const slack = (w: string) => (w.length >= 8 ? 2 : w.length >= 4 ? 1 : 0);
const near = (q: string, w: string) => distance(q, w, slack(q)) <= slack(q) || (w.length > q.length && distance(q, w.slice(0, q.length), slack(q)) <= slack(q));

function score(q: string, e: (typeof index)[number]): number {
  if (e.name === q) return 100;
  if (e.aliases.includes(q)) return 95;
  if (e.name.startsWith(q)) return 85;
  if (e.words.some((w) => w.startsWith(q))) return 78;
  if (q.length >= 2 && e.initials === q) return 72;
  if (e.aliases.some((a) => a.startsWith(q))) return 66;
  const parts = q.split(' ');
  if (parts.length > 1 && parts.every((p) => e.words.some((w) => w.startsWith(p)))) return 64;
  if (q.length >= 3 && e.name.includes(q)) return 58;
  if (q.length >= 3 && e.category.startsWith(q)) return 42;
  if (q.length >= 4 && (near(q, e.name) || parts.every((p) => e.words.some((w) => near(p, w))) || e.aliases.some((a) => near(q, a)))) return 36;
  return 0;
}

export interface Hit { item: Item; /** Set when the match is an item made with the searched material. */ via?: string }

/** Plain text matches names. "uses glue" (or "with", "needs", "uses:") lists items made with a material. */
export function search(query: string, limit = 40, favourites: string[] = []): Hit[] {
  const uses = query.match(/^\s*(?:uses?|with|needs?)\s*[: ]\s*(.+)$/i);
  const q = fold(uses?.[1] ?? query);
  if (!q) return [];
  const group = FILTERS.find((f) => f.id !== 'all' && fold(f.label) === q);
  const ranked = index
    .map((e) => ({ item: e.item, s: Math.max(score(q, e), !uses && group?.test(e.item) ? 50 : 0) }))
    .filter((x) => x.s > 0)
    .map((x) => ({ ...x, s: x.s + (favourites.includes(x.item.id) ? 3 : 0) + (db.recipes.get(x.item.id)?.[0].kind === 'blender' ? 2 : 0) - (x.item.removed ? 8 : 0) - (x.item.category === 'beequip' ? 2 : 0) }))
    .sort((a, b) => b.s - a.s || a.item.name.localeCompare(b.item.name));
  const makes = (item: Item): Hit[] => (db.usedIn.get(item.id) ?? []).map((r) => ({ item: db.items.get(r.item)!, via: item.name }));
  if (uses) return ranked[0] ? makes(ranked[0].item).slice(0, limit) : [];
  const hits: Hit[] = ranked.map(({ item }) => ({ item }));
  // After direct matches, add items that use the best match.
  if (ranked[0]?.s >= 85) for (const h of makes(ranked[0].item)) if (!hits.some((x) => x.item.id === h.item.id)) hits.push(h);
  return hits.slice(0, limit);
}
