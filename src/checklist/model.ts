import type { AppState, Checklist, CheckMode, CheckSort, Counts, Goal, Plan } from '../types';
import type { Db } from '../data';
import { calculate, craft, recipeFor, type Job, type Line, type Options, type Result, type Want } from '../calculator/engine';
import { cleanCounts } from '../storage/schema';
import { percent } from '../utils/format';

/** Where a checklist's counts live. */
export type Scope = { kind: 'quick'; item: string } | { kind: 'goal'; plan: string; goal: string } | { kind: 'combined'; plan: string };
export interface Row { item: string; required: number; have: number; done: boolean; note?: string; pinned?: boolean; role: 'raw' | 'craft' | 'final' }
export type StageStatus = 'done' | 'ready' | 'waiting';
export interface Section { id: string; title: string; rows: Row[]; status: StageStatus }
export interface Progress { done: number; total: number; overall: number; collected: number; crafted: number }

const EMPTY: Checklist = { entries: {} };
/** The honey all crafts together cost, as one more thing to collect. Null when they cost none. */
export function honeyLine(r: Pick<Result, 'currencies'>, stock: Counts = {}): Line | null {
  const required = Number(r.currencies.honey ?? 0n);
  if (!required) return null;
  const owned = Math.min(required, stock.honey ?? 0);
  return { item: 'honey', required, owned, missing: required - owned };
}
export const withHoney = (lines: Line[], r: Pick<Result, 'currencies'>, stock?: Counts): Line[] => { const h = lines.some((l) => l.item === 'honey') ? null : honeyLine(r, stock); return h ? [...lines, h] : lines; };
/** What the recipe itself still asks for, as the shop in the game shows it. A missing Moon Charm is a Moon Charm, not its ingredients. */
export const missingLines = (r: Result, stock?: Counts): Line[] => {
  const goals = r.raw.filter((l) => !r.direct.some((d) => d.item === l.item) && !r.jobs.some((j) => j.recipe.ingredients.some((i) => i.item === l.item)));
  return withHoney([...r.direct, ...goals], r, stock).filter((l) => l.missing > 0);
};
export const optionsOf = (s: AppState, inventory?: Counts): Options => ({ direct: s.direct, recipeChoice: s.recipeChoice, ownedGoals: s.settings.ownedGoals, inventory });

const RANK = { high: 0, normal: 1, low: 2 } as const;
export const byPriority = (goals: Goal[]) => goals.map((g, i) => [g, i] as const).sort((a, b) => RANK[a[0].priority] - RANK[b[0].priority] || a[1] - b[1]).map(([g]) => g);
export const openGoals = (p: Plan) => p.goals.filter((g) => !g.done);

export function scopeWants(s: AppState, scope: Scope, quickQty = 1): Want[] {
  if (scope.kind === 'quick') return [{ item: scope.item, qty: quickQty }];
  const plan = s.plans.find((p) => p.id === scope.plan);
  if (!plan) return [];
  return scope.kind === 'goal' ? plan.goals.filter((g) => g.id === scope.goal) : openGoals(plan);
}
export function getChecklist(s: AppState, scope: Scope): Checklist {
  if (scope.kind === 'quick') return s.quick[scope.item] ?? EMPTY;
  return s.plans.find((p) => p.id === scope.plan)?.checklists[scope.kind === 'goal' ? scope.goal : 'combined'] ?? EMPTY;
}
function putChecklist(s: AppState, scope: Scope, c: Checklist): AppState {
  if (scope.kind === 'quick') return { ...s, quick: { ...s.quick, [scope.item]: c } };
  const key = scope.kind === 'goal' ? scope.goal : 'combined';
  return { ...s, plans: s.plans.map((p) => (p.id === scope.plan ? { ...p, updatedAt: Date.now(), checklists: { ...p.checklists, [key]: c } } : p)) };
}

const finalHave = (c: Checklist | undefined, item: string) => c?.entries[finalKey(item)]?.have ?? 0;
const left = (g: Goal, plan: Plan) => Math.max(0, g.qty - finalHave(plan.checklists[g.id], g.item));

/** What a plan still has to craft: open goals minus the units already ticked off as crafted. */
export function remainingWants(plan: Plan): Want[] {
  const goals = openGoals(plan);
  const totals: Counts = {};
  for (const g of goals) totals[g.item] = (totals[g.item] ?? 0) + g.qty;
  return Object.entries(totals).map(([item, qty]) => {
    const perGoal = goals.filter((g) => g.item === item).reduce((t, g) => t + g.qty - left(g, plan), 0);
    return { item, qty: Math.max(0, qty - Math.max(perGoal, finalHave(plan.checklists.combined, item))) };
  });
}

/** Stock left for this goal once more important goals have taken what they need. */
export function stockFor(db: Db, s: AppState, scope: Scope): Counts {
  if (scope.kind !== 'goal') return s.inventory;
  const plan = s.plans.find((p) => p.id === scope.plan);
  let stock = s.inventory;
  for (const g of byPriority(plan ? openGoals(plan) : [])) {
    if (g.id === scope.goal) break;
    const r = calculate(db, [{ item: g.item, qty: left(g, plan!) }], optionsOf(s, stock));
    stock = { ...r.remaining, ...(stock.honey !== undefined && { honey: Math.max(0, stock.honey - Number(r.currencies.honey ?? 0n)) }) };
  }
  return stock;
}

/**
 * Synced checklists follow the inventory, so units already crafted no longer ask for ingredients.
 * Independent ones ignore it and always list the full requirement.
 */
export function checklistResult(db: Db, s: AppState, scope: Scope, quickQty = 1): Result {
  const wants = scopeWants(s, scope, quickQty);
  if (!s.settings.syncChecklist) return calculate(db, wants, optionsOf(s));
  const c = getChecklist(s, scope);
  const plan = scope.kind === 'combined' ? s.plans.find((p) => p.id === scope.plan) : undefined;
  const open = plan ? remainingWants(plan) : wants.map((w) => ({ item: w.item, qty: Math.max(0, w.qty - finalHave(c, w.item)) }));
  return calculate(db, open, optionsOf(s, stockFor(db, s, scope)));
}

const STAGE_NAMES = ['Collect raw materials', 'Craft basic ingredients', 'Craft intermediate ingredients', 'Craft advanced ingredients'];

export function buildSections(db: Db, s: AppState, scope: Scope, mode: CheckMode, quickQty = 1): Section[] {
  const result = checklistResult(db, s, scope, quickQty);
  const list = getChecklist(s, scope);
  const synced = s.settings.syncChecklist;
  const row = (item: string, required: number, role: Row['role'], owned = 0): Row => {
    const e = list.entries[item];
    const have = Math.min(required, synced ? owned : e?.have ?? 0);
    return { item, required, have, done: have >= required, note: e?.note, pinned: e?.pinned, role };
  };
  const stock = synced ? stockFor(db, s, scope) : {};
  const honey = withHoney([], result, stock).map((l) => row(l.item, l.required, 'raw', l.owned));
  const raw = [...result.raw.map((l) => row(l.item, l.required, 'raw', l.owned)), ...(result.raw.some((l) => l.item === 'honey') ? [] : honey)];
  const middle = result.intermediate.map((l) => row(l.item, l.required, 'craft', l.owned));
  const single = (id: string, title: string, rows: Row[]): Section[] => (rows.length ? [{ id, title, rows, status: rows.every((r) => r.done) ? 'done' : 'ready' }] : []);
  const have = new Map([...raw, ...middle].map((r) => [r.item, r]));
  // Final crafts come from the goals themselves, so they stay listed after their ingredients are used up.
  const totals: Counts = {};
  for (const w of scopeWants(s, scope, quickQty)) if (recipeFor(db, w.item, s)) totals[w.item] = (totals[w.item] ?? 0) + w.qty;
  const finals = Object.entries(totals).map(([item, required]) => {
    const e = list.entries[finalKey(item)];
    const got = Math.min(required, e?.have ?? 0);
    return { item, required, have: got, done: got >= required, note: e?.note, pinned: e?.pinned, role: 'final' as const };
  });
  if (mode === 'direct' || mode === 'missing') {
    // What the goals ask for themselves. Goals without a recipe are things to collect.
    const own = result.raw.filter((l) => !result.direct.some((d) => d.item === l.item) && scopeWants(s, scope, quickQty).some((w) => w.item === l.item));
    const rows = [...result.direct.map((l) => row(l.item, l.required, have.get(l.item)?.role ?? (recipeFor(db, l.item, s) && !s.direct.includes(l.item) ? 'craft' : 'raw'), l.owned)), ...own.map((l) => row(l.item, l.required, 'raw', l.owned)), ...(own.some((l) => l.item === 'honey') ? [] : honey)];
    if (mode === 'missing') return single('missing', 'Still missing', rows.filter((r) => !r.done));
    return [...single('direct', 'Materials', rows), ...(finals.length ? [{ id: 'direct-final', title: 'Craft', rows: finals, status: status(finals, result.jobs, new Map([...have, ...rows.map((r) => [r.item, r] as const)])) }] : [])];
  }
  if (mode === 'raw') return single('raw', 'Raw materials', raw);
  if (mode === 'intermediate') return single('intermediate', 'Intermediate materials', middle);

  const stageOf = new Map(result.jobs.map((j) => [j.item, j.stage]));
  const sections: Section[] = single('stage-raw', '', raw);
  const levels = [...new Set(middle.map((r) => stageOf.get(r.item) ?? 1))].sort((a, b) => a - b);
  for (const level of levels) {
    const rows = middle.filter((r) => (stageOf.get(r.item) ?? 1) === level);
    sections.push({ id: `stage-${level}`, title: STAGE_NAMES[Math.min(levels.indexOf(level) + 1, 3)], rows, status: status(rows, result.jobs, have) });
  }
  if (finals.length) sections.push({ id: 'stage-final', title: finals.length > 1 ? 'Craft final items' : 'Craft final item', rows: finals, status: status(finals, result.jobs, have) });
  return sections.map((x, i) => ({ ...x, title: `Stage ${i + 1}: ${x.title || STAGE_NAMES[0]}` }));
}
/** The raw materials behind one crafted entry, for what is still missing of it. */
export function rawRows(db: Db, s: AppState, scope: Scope, row: Row): Row[] {
  const synced = s.settings.syncChecklist;
  const stock = synced ? { ...stockFor(db, s, scope), [row.item]: 0 } : undefined;
  const r = calculate(db, [{ item: row.item, qty: row.required - row.have || row.required }], optionsOf(s, stock));
  const entries = getChecklist(s, scope).entries;
  return withHoney(r.raw, r, stock).map((l) => { const have = synced ? l.owned : Math.min(l.required, entries[l.item]?.have ?? 0); return { item: l.item, required: l.required, have, done: have >= l.required, role: 'raw' }; });
}
/** Final crafts are stored apart from ingredient counts of the same item. */
export const finalKey = (item: string) => `${item}@final`;
export const rowKey = (r: Pick<Row, 'item' | 'role'>) => (r.role === 'final' ? finalKey(r.item) : r.item);

function status(rows: Row[], jobs: Job[], have: Map<string, Row>): StageStatus {
  if (rows.every((r) => r.done)) return 'done';
  const open = rows.filter((r) => !r.done).map((r) => jobs.find((j) => j.item === r.item));
  return open.every((j) => j?.recipe.ingredients.every((i) => have.get(i.item)?.done ?? true) && (!j.recipe.currencies.honey || (have.get('honey')?.done ?? true))) ? 'ready' : 'waiting';
}

export function sortRows(rows: Row[], sort: CheckSort, db: Db): Row[] {
  const name = (r: Row) => db.items.get(r.item)?.name ?? r.item;
  const cmp: Record<CheckSort, (a: Row, b: Row) => number> = {
    recipe: () => 0, name: (a, b) => name(a).localeCompare(name(b)), quantity: (a, b) => b.required - a.required,
    category: (a, b) => (db.items.get(a.item)?.category ?? '').localeCompare(db.items.get(b.item)?.category ?? '') || name(a).localeCompare(name(b)),
    completion: (a, b) => b.have / b.required - a.have / a.required,
  };
  return [...rows].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || cmp[sort](a, b));
}

/** Entries done, plus separate averages for collecting and crafting so they are never mixed up. */
export function progressOf(sections: Section[]): Progress {
  const rows = sections.flatMap((s) => s.rows);
  const mean = (l: Row[]) => (l.length ? l.reduce((t, r) => t + percent(r.have, r.required), 0) / l.length : 100);
  return { done: rows.filter((r) => r.done).length, total: rows.length, overall: rows.length ? mean(rows) : 0, collected: mean(rows.filter((r) => r.role === 'raw')), crafted: mean(rows.filter((r) => r.role !== 'raw')) };
}

/** Sets how many of one entry are done. In synced mode the inventory is the record, so that changes instead. */
export function setHave(s: AppState, scope: Scope, row: Row, value: number, remember = false): AppState {
  const have = Math.max(0, Math.floor(value));
  if (s.settings.syncChecklist && row.role !== 'final') return { ...s, inventory: cleanCounts({ ...s.inventory, [row.item]: Math.max(0, (s.inventory[row.item] ?? 0) - row.have + have) }) };
  const c = getChecklist(s, scope);
  const key = rowKey(row);
  const { prev: _drop, ...old } = c.entries[key] ?? { have: 0 };
  return putChecklist(s, scope, { ...c, entries: { ...c.entries, [key]: { ...old, have, ...(remember && { prev: row.have }) } } });
}
/** Checking fills the entry; unchecking goes back to the partial count it had before. */
export function toggleRow(s: AppState, scope: Scope, row: Row): AppState {
  if (!row.done) return setHave(s, scope, row, row.required, true);
  const prev = getChecklist(s, scope).entries[rowKey(row)]?.prev;
  return setHave(s, scope, row, prev !== undefined && prev < row.required ? prev : 0);
}
export const setAll = (s: AppState, scope: Scope, rows: Row[], checked: boolean) => rows.filter((r) => r.done !== checked).reduce((st, r) => (checked ? setHave(st, scope, r, r.required, true) : toggleRow(st, scope, r)), s);
export function editEntry(s: AppState, scope: Scope, row: Row, p: { note?: string; pinned?: boolean }): AppState {
  const c = getChecklist(s, scope);
  const key = rowKey(row);
  return putChecklist(s, scope, { ...c, entries: { ...c.entries, [key]: { ...(c.entries[key] ?? { have: 0 }), ...p } } });
}
/** Clears counts but keeps notes and pins. */
export function resetChecklist(s: AppState, scope: Scope): AppState {
  const c = getChecklist(s, scope);
  return putChecklist(s, scope, { ...c, entries: Object.fromEntries(Object.entries(c.entries).filter(([, e]) => e.note || e.pinned).map(([k, { prev: _p, ...e }]) => [k, { ...e, have: 0 }])) });
}

/** Spends the ingredients and adds the crafted items to the inventory. Returns null when stock is short. */
export function markCrafted(db: Db, s: AppState, scope: Scope, row: Row, qty: number): AppState | null {
  const recipe = recipeFor(db, row.item, s);
  if (!recipe || qty < 1) return null;
  const r = craft(recipe, qty, s.inventory);
  if ('short' in r) return null;
  // Honey is only paid from a balance that is known. Prices that rise with every purchase are left to the next reading.
  const cost = recipe.scaling ? 0 : (recipe.currencies.honey ?? 0) * Math.ceil(qty / recipe.output);
  let next: AppState = { ...s, inventory: cleanCounts({ ...r.inventory, ...(cost && r.inventory.honey && { honey: Math.max(0, r.inventory.honey - cost) }) }) };
  // Synced ingredient rows already read the new stock. Everything else records the craft itself.
  if (!s.settings.syncChecklist || row.role === 'final') next = setHave(next, scope, row, Math.min(row.required, row.have + qty));
  return next;
}
