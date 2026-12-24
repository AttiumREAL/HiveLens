import type { Counts, CurrencyId, Recipe } from '../types';
import type { Db } from '../data';

/** Largest quantity accepted for one goal. Keeps every item count well inside exact integer range. */
export const MAX_QTY = 10_000_000;

export interface Want { item: string; qty: number }
export interface Options {
  /** Owned items to use up. Each unit is only ever spent once. */ inventory?: Counts;
  /** Items to obtain rather than craft. */ direct?: Iterable<string>;
  /** Recipe id per item, for items with alternatives. */ recipeChoice?: Record<string, string>;
  /** Let owned copies of a goal item count toward the goal. */ ownedGoals?: boolean;
}
export interface Job {
  item: string; recipe: Recipe; /** Units wanted from this job. */ needed: number; batches: number; made: number; leftover: number;
  /** 1 = needs only raw materials. */ stage: number; isGoal: boolean;
}
export interface Line { item: string; required: number; owned: number; missing: number }
export interface Result {
  /** Raw (or obtained directly) items, after stock of intermediates is used. */ raw: Line[];
  /** Crafted items that feed other recipes. */ intermediate: Line[];
  /** Immediate ingredients of the goals. */ direct: Line[];
  /** Dependencies first. */ jobs: Job[];
  currencies: Partial<Record<CurrencyId, bigint>>;
  /** True when a currency total is only a lower bound. */ minimum: CurrencyId[];
  notes: string[]; leftovers: Counts; remaining: Counts;
  /** Items cut off because their recipe loops back on itself. */ cycles: string[];
  /** A count went past exact integer range. */ overflow: boolean;
}

export function parseQty(input: unknown, max = MAX_QTY): number | null {
  const n = typeof input === 'string' ? Number(input.replace(/[,\s_]/g, '')) : Number(input);
  if (input === '' || input === null || input === undefined || !Number.isFinite(n) || n < 1) return null;
  return Math.min(Math.floor(n), max);
}

export function recipeFor(db: Db, item: string, opts: Pick<Options, 'recipeChoice'> = {}): Recipe | null {
  const list = db.recipes.get(item);
  if (!list?.length) return null;
  return list.find((r) => r.id === opts.recipeChoice?.[item]) ?? list[0];
}

/** Goals first, raw materials last, so all demand for an item is known before it is expanded. */
function order(db: Db, roots: string[], direct: Set<string>, opts: Options) {
  const isRoot = new Set(roots);
  const state = new Map<string, 1 | 2>();
  const out: string[] = [];
  const cycles = new Set<string>();
  const visit = (id: string) => {
    if (state.get(id) === 2) return;
    if (state.get(id) === 1) { cycles.add(id); return; }
    state.set(id, 1);
    const r = direct.has(id) && !isRoot.has(id) ? null : recipeFor(db, id, opts);
    // Visited backwards so the reversed result keeps ingredients in recipe order.
    for (const i of [...(r?.ingredients ?? [])].reverse()) visit(i.item);
    state.set(id, 2);
    out.push(id);
  };
  for (const r of [...roots].reverse()) visit(r);
  return { sorted: out.reverse(), cycles };
}

const squareSum = (n: bigint) => (n * (n + 1n) * (2n * n + 1n)) / 6n;

export function calculate(db: Db, wants: Want[], opts: Options = {}): Result {
  const direct = new Set(opts.direct ?? []);
  const goals: Counts = {};
  for (const w of wants) {
    const q = Number.isFinite(w.qty) ? Math.floor(w.qty) : 0;
    if (q > 0 && db.items.has(w.item)) goals[w.item] = (goals[w.item] ?? 0) + q;
  }
  const { sorted, cycles } = order(db, Object.keys(goals), direct, opts);
  const stock: Counts = { ...opts.inventory };
  const demand: Counts = {}; // from recipes only
  const lines = new Map<string, Line>();
  const directLines: Counts = {};
  const jobs: Job[] = [];
  const currencies: Result['currencies'] = {};
  const minimum = new Set<CurrencyId>();
  const notes = new Set<string>();
  const leftovers: Counts = {};
  let overflow = false;
  const plus = (o: Counts, k: string, q: number) => {
    o[k] = (o[k] ?? 0) + q;
    if (!Number.isSafeInteger(o[k])) overflow = true;
  };

  for (const id of sorted) {
    const goal = goals[id] ?? 0;
    const need = demand[id] ?? 0;
    if (!goal && !need) continue;
    // A goal is always crafted, even if the item is normally obtained directly.
    const recipe = !cycles.has(id) && (goal || !direct.has(id)) ? recipeFor(db, id, opts) : null;
    // Goals without a recipe are things to collect, so owned copies always count.
    const usable = need + (opts.ownedGoals || !recipe ? goal : 0);
    const owned = Math.max(0, Math.floor(stock[id] ?? 0));
    const use = Math.min(owned, usable);
    if (use) stock[id] = owned - use;
    const short = goal + need - use;
    const required = recipe ? need || goal : need + goal;
    const have = Math.min(owned, required);
    lines.set(id, { item: id, required, owned: have, missing: required - have });
    if (!recipe || !short) continue;
    const viaRecipe = direct.has(id) ? goal - (opts.ownedGoals ? Math.max(0, use - need) : 0) : short;
    if (viaRecipe <= 0) continue;
    const batches = Math.ceil(viaRecipe / recipe.output);
    const made = batches * recipe.output;
    if (made > viaRecipe) leftovers[id] = made - viaRecipe;
    jobs.push({ item: id, recipe, needed: viaRecipe, batches, made, leftover: made - viaRecipe, stage: 0, isGoal: goal > 0 });
    for (const i of recipe.ingredients) {
      plus(demand, i.item, i.qty * batches);
      if (goal) plus(directLines, i.item, i.qty * Math.ceil(goal / recipe.output));
    }
    for (const [c, q] of Object.entries(recipe.currencies) as [CurrencyId, number][]) {
      const scaled = recipe.scaling?.type === 'square' && c === 'honey';
      currencies[c] = (currencies[c] ?? 0n) + BigInt(q) * (scaled ? squareSum(BigInt(batches)) : BigInt(batches));
      if (recipe.scaling?.type === 'min' && c === 'honey' && batches > 1) minimum.add(c);
    }
    if (recipe.scaling && batches > 0) notes.add(recipe.scaling.note);
  }

  jobs.reverse();
  const stage = new Map<string, number>();
  for (const j of jobs) {
    j.stage = 1 + Math.max(0, ...j.recipe.ingredients.map((i) => stage.get(i.item) ?? 0));
    stage.set(j.item, j.stage);
  }
  const crafted = new Set(jobs.filter((j) => !direct.has(j.item)).map((j) => j.item));
  const raw: Line[] = [];
  const intermediate: Line[] = [];
  for (const [id, l] of lines) {
    if (!demand[id]) { if (goals[id] && (cycles.has(id) || !recipeFor(db, id, opts))) raw.push(l); continue; }
    const craftHere = crafted.has(id) || (!direct.has(id) && !cycles.has(id) && !!recipeFor(db, id, opts));
    (craftHere ? intermediate : raw).push(l);
  }
  return {
    raw, intermediate, jobs, currencies, minimum: [...minimum], notes: [...notes], leftovers, remaining: stock, cycles: [...cycles], overflow,
    direct: Object.entries(directLines).map(([item, required]) => {
      const owned = Math.min(required, Math.max(0, Math.floor(opts.inventory?.[item] ?? 0)));
      return { item, required, owned, missing: required - owned };
    }),
  };
}

export interface TreeNode { path: string; item: string; qty: number; recipe: Recipe | null; direct: boolean; cycle: boolean; children: TreeNode[] }

/** Per-branch breakdown for display. Branches are independent; `calculate` gives the combined totals. */
export function tree(db: Db, item: string, qty: number, opts: Options = {}, path = item, seen: string[] = []): TreeNode {
  const cycle = seen.includes(item);
  const direct = seen.length > 0 && new Set(opts.direct ?? []).has(item);
  const recipe = cycle ? null : recipeFor(db, item, opts);
  const batches = recipe ? Math.ceil(qty / recipe.output) : 0;
  return {
    path, item, qty, recipe, direct, cycle,
    children: recipe && !direct ? recipe.ingredients.map((i) => tree(db, i.item, i.qty * batches, opts, `${path}/${i.item}`, [...seen, item])) : [],
  };
}

export interface MaxResult { max: number; capped: boolean; blockers: Line[]; currencyBlockers: { currency: CurrencyId; required: bigint; owned: number }[] }

/** Most units of `item` the inventory can produce, and what stops one more. */
export function maxCraftable(db: Db, item: string, inventory: Counts, opts: Omit<Options, 'inventory'> = {}, currencyItem: (c: CurrencyId) => string = (c) => c): MaxResult {
  const none: MaxResult = { max: 0, capped: false, blockers: [], currencyBlockers: [] };
  if (!recipeFor(db, item, opts)) return none;
  // Copies already owned are not something you can craft from.
  const stock = { ...inventory, [item]: 0 };
  const attempt = (n: number) => {
    const r = calculate(db, [{ item, qty: n }], { ...opts, inventory: stock, ownedGoals: false });
    const blockers = r.raw.filter((l) => l.missing > 0);
    // Currencies only limit the result once the player has recorded a balance for them.
    const currencyBlockers = (Object.entries(r.currencies) as [CurrencyId, bigint][])
      .map(([currency, required]) => ({ currency, required, owned: inventory[currencyItem(currency)] ?? -1 }))
      .filter((c) => c.owned >= 0 && BigInt(Math.floor(c.owned)) < c.required);
    return { ok: !blockers.length && !currencyBlockers.length, blockers, currencyBlockers };
  };
  const limited = calculate(db, [{ item, qty: 1 }], opts);
  const anyLimit = limited.raw.length > 0 || Object.keys(limited.currencies).some((c) => inventory[currencyItem(c as CurrencyId)] !== undefined);
  if (!anyLimit) return { ...none, max: MAX_QTY, capped: true };
  let lo = 0;
  let hi = 1;
  while (hi <= MAX_QTY && attempt(hi).ok) { lo = hi; hi *= 2; }
  if (hi > MAX_QTY && attempt(MAX_QTY).ok) return { ...none, max: MAX_QTY, capped: true };
  hi = Math.min(hi, MAX_QTY);
  while (hi - lo > 1) { const mid = Math.floor((lo + hi) / 2); if (attempt(mid).ok) lo = mid; else hi = mid; }
  const next = attempt(lo + 1);
  return { max: lo, capped: false, blockers: next.blockers, currencyBlockers: next.currencyBlockers };
}

/** Stock after crafting, or the list of what is short. */
export function craft(recipe: Recipe, qty: number, inventory: Counts): { inventory: Counts } | { short: Line[] } {
  const batches = Math.ceil(qty / recipe.output);
  const short = recipe.ingredients.map((i) => {
    const required = i.qty * batches;
    const owned = Math.min(required, inventory[i.item] ?? 0);
    return { item: i.item, required, owned, missing: required - owned };
  }).filter((l) => l.missing > 0);
  if (short.length) return { short };
  const next = { ...inventory };
  for (const i of recipe.ingredients) next[i.item] -= i.qty * batches;
  next[recipe.item] = (next[recipe.item] ?? 0) + batches * recipe.output;
  return { inventory: next };
}
