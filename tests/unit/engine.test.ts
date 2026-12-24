import { describe, expect, it } from 'vitest';
import { calculate, craft, maxCraftable, parseQty, recipeFor, tree, MAX_QTY, type Options, type TreeNode } from '../../src/calculator/engine';
import { summarise } from '../../src/calculator/time';
import { allItems, db, isCraftable, makeDb } from '../../src/data';
import type { Item, Recipe } from '../../src/types';

const raws = (id: string, qty = 1, o: Options = {}) => Object.fromEntries(calculate(db, [{ item: id, qty }], o).raw.map((l) => [l.item, l.required]));
const missing = (id: string, qty: number, o: Options) => Object.fromEntries(calculate(db, [{ item: id, qty }], o).raw.map((l) => [l.item, l.missing]));
const recipe = (id: string) => Object.fromEntries(recipeFor(db, id)!.ingredients.map((i) => [i.item, i.qty]));
const pace = { offlineVoucher: false, dailyHours: 2, tickets: 0 };

/** Transcribed by hand from the user's Blender screenshots, independent of the wiki parser. */
const BLENDER: Record<string, Record<string, number>> = {
  'blue-extract': { 'royal-jelly': 10, blueberry: 50 },
  'red-extract': { 'royal-jelly': 10, strawberry: 50 },
  enzymes: { 'royal-jelly': 10, pineapple: 50 },
  oil: { 'royal-jelly': 10, 'sunflower-seed': 50 },
  glue: { 'royal-jelly': 10, gumdrops: 50 },
  gumdrops: { pineapple: 3, strawberry: 3, blueberry: 3 },
  'moon-charm': { 'royal-jelly': 1, pineapple: 5, gumdrops: 5 },
  glitter: { 'moon-charm': 25, 'magic-bean': 1 },
  'star-jelly': { 'royal-jelly': 100, glitter: 3 },
  'soft-wax': { honeysuckle: 5, oil: 1, enzymes: 1, 'royal-jelly': 10 },
  'hard-wax': { 'soft-wax': 3, enzymes: 3, bitterberry: 33, 'royal-jelly': 33 },
  'caustic-wax': { 'hard-wax': 5, enzymes: 5, neonberry: 25, 'royal-jelly': 5252 },
  'swirled-wax': { 'hard-wax': 3, 'soft-wax': 9, 'purple-potion': 6, 'royal-jelly': 3333 },
  'purple-potion': { neonberry: 3, 'red-extract': 3, 'blue-extract': 3, glue: 3 },
  'tropical-drink': { coconut: 10, enzymes: 2, oil: 2 },
  'field-dice': { 'soft-wax': 1, whirligig: 1, 'red-extract': 1, 'blue-extract': 1 },
  'smooth-dice': { 'field-dice': 3, 'soft-wax': 3, whirligig: 3, oil: 3 },
  'loaded-dice': { 'smooth-dice': 3, 'hard-wax': 3, oil: 3, glue: 1 },
  'super-smoothie': { neonberry: 3, 'star-jelly': 3, 'purple-potion': 3, 'tropical-drink': 6 },
  turpentine: { 'super-smoothie': 10, 'caustic-wax': 10, 'star-jelly': 100, honeysuckle: 1000 },
};
/** Raw totals by plain recursion over the hand-typed table, to check the engine against a second method. */
const naive = (id: string, qty: number, out: Record<string, number> = {}) => {
  if (!BLENDER[id]) out[id] = (out[id] ?? 0) + qty;
  else for (const [k, q] of Object.entries(BLENDER[id])) naive(k, q * qty, out);
  return out;
};

describe('Blender recipes', () => {
  it('has exactly the 20 documented recipes', () => {
    expect(allItems.filter((i) => recipeFor(db, i.id)?.kind === 'blender').map((i) => i.id).sort()).toEqual(Object.keys(BLENDER).sort());
  });
  it.each(Object.keys(BLENDER))('%s matches the screenshots and expands correctly', (id) => {
    expect(recipe(id)).toEqual(BLENDER[id]);
    for (const n of [1, 10, 1234]) expect(raws(id, n)).toEqual(naive(id, n));
  });
});

describe('worked examples', () => {
  it('1 and 10 Glue', () => {
    expect(raws('glue')).toEqual({ 'royal-jelly': 10, pineapple: 150, strawberry: 150, blueberry: 150 });
    expect(raws('glue', 10)).toEqual({ 'royal-jelly': 100, pineapple: 1500, strawberry: 1500, blueberry: 1500 });
  });
  it('late-game equipment', () => {
    expect(recipe('tide-popper')).toEqual({ 'blue-extract': 1500, stinger: 150, 'tropical-drink': 150, 'swirled-wax': 75, 'super-smoothie': 50, 'comforting-vial': 3 });
    expect(recipe('dark-scythe')).toEqual({ 'red-extract': 1500, stinger: 150, 'hard-wax': 100, 'caustic-wax': 50, 'super-smoothie': 50, 'invigorating-vial': 3 });
    expect(recipe('gummyballer')).toEqual({ glue: 1500, gumdrops: 2000, 'caustic-wax': 50, 'super-smoothie': 50, turpentine: 5, 'satisfying-vial': 3 });
    expect(recipe('gummy-boots')).toEqual({ glue: 500, glitter: 250, 'red-extract': 250, 'blue-extract': 250, 'satisfying-vial': 1, 'motivating-vial': 1 });
    expect(raws('gummy-boots')).toEqual({ pineapple: 200000, strawberry: 181250, blueberry: 181250, 'magic-bean': 250, 'royal-jelly': 16250, 'satisfying-vial': 1, 'motivating-vial': 1 });
    const r = calculate(db, [{ item: 'the-planter-of-plenty', qty: 1 }]);
    expect(r.currencies.honey).toBe(100_000_000_000_000n);
  });
  it('every recipe agrees with naive recursion over the database', () => {
    const walk = (id: string, q: number, out: Record<string, number>) => {
      const rec = recipeFor(db, id);
      if (!rec) out[id] = (out[id] ?? 0) + q; else for (const i of rec.ingredients) walk(i.item, i.qty * q, out);
      return out;
    };
    for (const i of allItems.filter((x) => isCraftable(x.id))) expect(raws(i.id, 7), i.name).toEqual(walk(i.id, 7, {}));
  });
});

describe('inventory', () => {
  it('uses owned intermediates before crafting: 40 of 100 Gumdrops owned leaves 60 to craft', () => {
    const r = calculate(db, [{ item: 'glue', qty: 2 }], { inventory: { gumdrops: 40 } });
    expect(r.intermediate).toEqual([{ item: 'gumdrops', required: 100, owned: 40, missing: 60 }]);
    expect(r.raw.find((l) => l.item === 'pineapple')!.required).toBe(180);
    expect(r.jobs.find((j) => j.item === 'gumdrops')!.made).toBe(60);
  });
  it('never spends the same unit twice across branches or goals', () => {
    const wants = [{ item: 'glue', qty: 1 }, { item: 'moon-charm', qty: 10 }];
    const r = calculate(db, wants, { inventory: { gumdrops: 60 } });
    expect(r.intermediate.find((l) => l.item === 'gumdrops')).toEqual({ item: 'gumdrops', required: 100, owned: 60, missing: 40 });
    expect(r.remaining.gumdrops).toBe(0);
    expect(r.raw.find((l) => l.item === 'pineapple')!.required).toBe(40 * 3 + 50);
  });
  it('deducts raw stock and reports the remainder', () => {
    expect(missing('glue', 10, { inventory: { 'royal-jelly': 65, strawberry: 9999 } })).toEqual({ 'royal-jelly': 35, pineapple: 1500, strawberry: 0, blueberry: 1500 });
    expect(calculate(db, [{ item: 'glue', qty: 10 }], { inventory: { strawberry: 9999 } }).remaining.strawberry).toBe(8499);
  });
  it('counts owned goal items only when asked', () => {
    expect(raws('glue', 10, { inventory: { glue: 4 } })['royal-jelly']).toBe(100);
    expect(raws('glue', 10, { inventory: { glue: 4 }, ownedGoals: true })['royal-jelly']).toBe(60);
  });
  it('uses an owned goal item for another goal that needs it', () => {
    const r = calculate(db, [{ item: 'glue', qty: 1 }, { item: 'purple-potion', qty: 1 }], { inventory: { glue: 3 } });
    expect(r.jobs.find((j) => j.item === 'glue')!.made).toBe(1);
  });
  it('treats a goal without a recipe as something to collect', () => {
    expect(calculate(db, [{ item: 'blueberry', qty: 100 }], { inventory: { blueberry: 30 } }).raw).toEqual([{ item: 'blueberry', required: 100, owned: 30, missing: 70 }]);
  });
});

describe('several goals', () => {
  it('merges shared ingredients', () => {
    const both = calculate(db, [{ item: 'glue', qty: 3 }, { item: 'red-extract', qty: 2 }]);
    expect(Object.fromEntries(both.raw.map((l) => [l.item, l.required]))).toEqual({ 'royal-jelly': 50, pineapple: 450, strawberry: 550, blueberry: 450 });
  });
  it('merges repeated goals and orders jobs dependencies-first', () => {
    const r = calculate(db, [{ item: 'turpentine', qty: 1 }, { item: 'glue', qty: 1 }, { item: 'glue', qty: 1 }]);
    const at = new Map(r.jobs.map((j, i) => [j.item, i]));
    for (const j of r.jobs) for (const i of j.recipe.ingredients) if (at.has(i.item)) expect(at.get(i.item)!).toBeLessThan(at.get(j.item)!);
    expect(r.jobs.at(-1)!.item).toBe('turpentine');
    expect(r.jobs.find((j) => j.item === 'glue')!.made).toBe(2 + 30 * 3);
  });
});

describe('obtain instead of craft', () => {
  it('stops at Gumdrops when they are obtained directly', () => {
    expect(raws('glue', 1, { direct: ['gumdrops'] })).toEqual({ 'royal-jelly': 10, gumdrops: 50 });
  });
  it('still crafts a goal that is normally obtained', () => {
    const r = calculate(db, [{ item: 'glue', qty: 1 }, { item: 'gumdrops', qty: 5 }], { direct: ['gumdrops'] });
    expect(Object.fromEntries(r.raw.map((l) => [l.item, l.required]))).toEqual({ 'royal-jelly': 10, gumdrops: 50, pineapple: 15, strawberry: 15, blueberry: 15 });
    expect(r.jobs.find((j) => j.item === 'gumdrops')!.made).toBe(5);
  });
});

const item = (id: string): Item => ({ ...allItems[0], id, name: id });
const rec = (id: string, output: number, ingredients: Record<string, number>, extra: Partial<Recipe> = {}): Recipe => ({ id, item: id, output, kind: 'blender', station: 'Blender', currencies: {}, sources: [], ingredients: Object.entries(ingredients).map(([k, qty]) => ({ item: k, qty })), ...extra });

describe('synthetic recipes', () => {
  it('handles batches and leftovers across branches', () => {
    const d = makeDb(['a', 'b', 'c', 'x'].map(item), [rec('a', 1, { b: 3, c: 1 }), rec('c', 1, { b: 3 }), rec('b', 4, { x: 5 })]);
    const r = calculate(d, [{ item: 'a', qty: 1 }]);
    expect(r.jobs.find((j) => j.item === 'b')).toMatchObject({ needed: 6, batches: 2, made: 8, leftover: 2 });
    expect(r.raw).toEqual([{ item: 'x', required: 10, owned: 0, missing: 10 }]);
    expect(r.leftovers).toEqual({ b: 2 });
  });
  it('survives circular recipes', () => {
    const d = makeDb(['a', 'b', 'x'].map(item), [rec('a', 1, { b: 1 }), rec('b', 1, { a: 1, x: 2 })]);
    const r = calculate(d, [{ item: 'a', qty: 1 }]);
    expect(r.cycles).toEqual(['a']);
    const deep = (n: TreeNode): number => 1 + Math.max(0, ...n.children.map(deep));
    expect(deep(tree(d, 'a', 1))).toBe(3);
  });
  it('switches between alternative recipes', () => {
    const d = makeDb(['a', 'x', 'y'].map(item), [rec('a', 1, { x: 1 }), { ...rec('a', 1, { y: 2 }), id: 'a2' }]);
    expect(calculate(d, [{ item: 'a', qty: 2 }]).raw[0].item).toBe('x');
    expect(calculate(d, [{ item: 'a', qty: 2 }], { recipeChoice: { a: 'a2' } }).raw).toEqual([{ item: 'y', required: 4, owned: 0, missing: 4 }]);
  });
  it('expands 60 levels', () => {
    const ids = Array.from({ length: 61 }, (_, i) => `n${i}`);
    const d = makeDb(ids.map(item), ids.slice(0, 60).map((id, i) => rec(id, 1, { [ids[i + 1]]: 1 })));
    expect(calculate(d, [{ item: 'n0', qty: 9 }]).raw[0].required).toBe(9);
  });
});

describe('quantities', () => {
  it('parses and rejects input', () => {
    expect(parseQty('1,500')).toBe(1500);
    expect(parseQty(' 12 ')).toBe(12);
    expect(parseQty('3.9')).toBe(3);
    for (const bad of ['', 'abc', '0', '-5', null, undefined, NaN, Infinity]) expect(parseQty(bad)).toBeNull();
    expect(parseQty('999999999999')).toBe(MAX_QTY);
  });
  it('ignores invalid goals', () => {
    expect(calculate(db, [{ item: 'glue', qty: -1 }, { item: 'nope', qty: 5 }, { item: 'glue', qty: NaN }]).jobs).toEqual([]);
  });
  it('stays exact at the largest accepted quantity', () => {
    for (const i of allItems.filter((x) => isCraftable(x.id))) {
      const one = calculate(db, [{ item: i.id, qty: 1 }]);
      const big = calculate(db, [{ item: i.id, qty: MAX_QTY }]);
      expect(big.overflow, i.name).toBe(false);
      for (const l of big.raw) expect(BigInt(l.required), i.name).toBe(BigInt(one.raw.find((x) => x.item === l.item)!.required) * BigInt(MAX_QTY));
    }
    expect(calculate(db, [{ item: 'the-planter-of-plenty', qty: MAX_QTY }]).currencies.honey).toBe(10n ** 21n);
  });
  it('adds rising drive prices', () => {
    expect(calculate(db, [{ item: 'red-drive', qty: 3 }]).currencies.honey).toBe(250_000n * (1n + 4n + 9n));
    expect(calculate(db, [{ item: 'glitched-drive', qty: 2 }]).minimum).toEqual(['honey']);
  });
});

describe('time and tickets', () => {
  it('10 Glue: 50m direct, plus 500 Gumdrops', () => {
    const t = summarise(calculate(db, [{ item: 'glue', qty: 10 }]), pace);
    expect(t.direct).toBe(50 * 60);
    expect(t.total).toBe((10 + 500) * 300);
    expect(t.tickets).toBe(10 + 50);
    expect(t.days).toBeCloseTo((510 * 300) / 3600 / 2);
  });
  it('rounds bulk ticket costs up and spends tickets where they save most', () => {
    expect(summarise(calculate(db, [{ item: 'gumdrops', qty: 11 }]), pace).tickets).toBe(2);
    const t = summarise(calculate(db, [{ item: 'glue', qty: 10 }]), { ...pace, tickets: 50 });
    expect(t.afterTickets).toBe(3000);
    expect(summarise(calculate(db, [{ item: 'glue', qty: 10 }]), { ...pace, tickets: 999 })).toMatchObject({ afterTickets: 0, ticketsSpent: 60 });
  });
  it('takes no Blender time for shop purchases', () => {
    expect(summarise(calculate(db, [{ item: 'helmet', qty: 1 }], { direct: ['moon-charm'] }), pace)).toMatchObject({ direct: 0, total: 0, days: null });
  });
  it('shrinks with owned intermediates', () => {
    expect(summarise(calculate(db, [{ item: 'glue', qty: 1 }], { inventory: { gumdrops: 50 } }), pace).total).toBe(300);
  });
});

describe('maximum craftable and crafting', () => {
  it('finds the limit and the blocker', () => {
    const m = maxCraftable(db, 'glue', { 'royal-jelly': 100, gumdrops: 120, pineapple: 90, strawberry: 1000, blueberry: 1000 });
    expect(m.max).toBe(3); // 120 owned + 30 craftable Gumdrops = 150
    expect(m.blockers).toEqual([{ item: 'pineapple', required: 240, owned: 90, missing: 150 }]);
  });
  it('agrees with brute force', () => {
    const inv = { 'royal-jelly': 777, pineapple: 2500, strawberry: 2100, blueberry: 1900, 'magic-bean': 2, 'moon-charm': 13 };
    let n = 0;
    while (calculate(db, [{ item: 'moon-charm', qty: n + 1 }], { inventory: { ...inv, 'moon-charm': 0 } }).raw.every((l) => !l.missing)) n++;
    expect(maxCraftable(db, 'moon-charm', inv).max).toBe(n);
  });
  it('is zero with nothing owned and limited by honey once recorded', () => {
    expect(maxCraftable(db, 'turpentine', {}).max).toBe(0);
    expect(maxCraftable(db, 'rake', { honey: 1700 }).max).toBe(2);
  });
  it('consumes ingredients and adds the output, or refuses', () => {
    const r = recipeFor(db, 'glue')!;
    expect(craft(r, 2, { 'royal-jelly': 25, gumdrops: 100, glue: 1 })).toEqual({ inventory: { 'royal-jelly': 5, gumdrops: 0, glue: 3 } });
    expect(craft(r, 2, { 'royal-jelly': 25 })).toEqual({ short: [{ item: 'gumdrops', required: 100, owned: 0, missing: 100 }] });
  });
});
