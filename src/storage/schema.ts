import type { AppState, Checklist, Counts, Goal, Plan, Settings } from '../types';
import { MAX_QTY, parseQty } from '../calculator/engine';
import { db } from '../data';

export const uid = () => crypto.randomUUID().slice(0, 13);
/** Largest amount a player can record as owned or collected. */
export const MAX_COUNT = 1_000_000_000_000_000;

/** Has a Blender recipe, but players mostly find it: Night Memory Match, fireflies, quests. Can be switched per item. */
export const FOUND = ['moon-charm', 'glitter'];

export const newPlan = (name = 'My plan'): Plan => ({ id: uid(), name, goals: [], checklists: {}, createdAt: Date.now(), updatedAt: Date.now() });

export const defaultSettings: Settings = {
  theme: 'dark', density: 'cosy', reducedMotion: false, abbreviate: false, useInventory: true, syncChecklist: true, ownedGoals: false, offlineVoucher: false, dailyHours: 2, tickets: 0,
};
export function defaultState(): AppState {
  const plan = newPlan();
  return {
    version: 1, settings: { ...defaultSettings }, current: { item: 'glue', qty: 1, expanded: [], view: 'tree' },
    direct: [...FOUND], directV: 1, recipeChoice: {}, inventory: {}, favourites: [], recent: [], searches: [], saved: [], quick: {}, plans: [plan], activePlan: plan.id,
    prefs: { v: 2, mode: 'direct', sort: 'recipe', hideDone: false, collapseDone: false, collapsedStages: [] }, itemNotes: {}, guide: { stage: '', colour: 'mixed', done: [] },
  };
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.slice(0, max) : undefined);
const oneOf = <T extends string>(v: unknown, list: readonly T[], or: T): T => (list.includes(v as T) ? (v as T) : or);
const bool = (v: unknown, or: boolean) => (typeof v === 'boolean' ? v : or);
const number = (v: unknown, lo: number, hi: number, or: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or);
const known = (v: unknown): v is string => typeof v === 'string' && db.items.has(v);
const ids = (v: unknown, max: number) => [...new Set(arr(v).filter(known))].slice(0, max);

export function cleanCounts(v: unknown): Counts {
  const out: Counts = {};
  for (const [k, n] of Object.entries(obj(v))) if (known(k) && typeof n === 'number' && Number.isFinite(n) && n > 0) out[k] = Math.min(MAX_COUNT, Math.floor(n));
  return out;
}
export function cleanChecklist(v: unknown): Checklist {
  const entries: Checklist['entries'] = {};
  for (const [k, raw] of Object.entries(obj(obj(v).entries))) {
    // Final crafts use a suffixed key, see checklist/model.ts.
    if (!known(k.replace(/@final$/, ''))) continue;
    const e = obj(raw);
    entries[k] = { have: Math.floor(number(e.have, 0, MAX_COUNT, 0)), ...(typeof e.prev === 'number' && { prev: Math.floor(number(e.prev, 0, MAX_COUNT, 0)) }), ...(str(e.note) && { note: str(e.note, 500) }), ...(e.pinned === true && { pinned: true }) };
  }
  return { entries };
}
export function cleanGoal(v: unknown): Goal | null {
  const g = obj(v);
  const qty = parseQty(g.qty);
  if (!known(g.item) || !qty) return null;
  return { id: str(g.id, 40) ?? uid(), item: g.item, qty: Math.min(qty, MAX_QTY), priority: oneOf(g.priority, ['high', 'normal', 'low'] as const, 'normal'), ...(str(g.name) && { name: str(g.name, 80) }), ...(str(g.note) && { note: str(g.note, 500) }), ...(g.done === true && { done: true }) };
}
export function cleanPlan(v: unknown): Plan | null {
  const p = obj(v);
  const name = str(p.name, 80);
  if (!name || !Array.isArray(p.goals)) return null;
  const goals = p.goals.map(cleanGoal).filter((g): g is Goal => !!g).slice(0, 200);
  const lists = Object.entries(obj(p.checklists)).filter(([k]) => k === 'combined' || goals.some((g) => g.id === k)).map(([k, c]) => [k, cleanChecklist(c)] as const);
  return { id: str(p.id, 40) ?? uid(), name, goals, checklists: Object.fromEntries(lists), ...(p.archived === true && { archived: true }), createdAt: number(p.createdAt, 0, 1e14, Date.now()), updatedAt: number(p.updatedAt, 0, 1e14, Date.now()) };
}
export function cleanSettings(v: unknown): Settings {
  const s = obj(v);
  const d = defaultSettings;
  return {
    theme: oneOf(s.theme, ['dark', 'light', 'wiki'] as const, d.theme), density: oneOf(s.density, ['comfortable', 'cosy', 'compact'] as const, d.density),
    reducedMotion: bool(s.reducedMotion, d.reducedMotion), abbreviate: bool(s.abbreviate, d.abbreviate), useInventory: bool(s.useInventory, d.useInventory), syncChecklist: bool(s.syncChecklist, d.syncChecklist),
    ownedGoals: bool(s.ownedGoals, d.ownedGoals), offlineVoucher: bool(s.offlineVoucher, d.offlineVoucher), dailyHours: number(s.dailyHours, 0, 24, d.dailyHours), tickets: Math.floor(number(s.tickets, 0, 1e9, d.tickets)),
  };
}

/** Accepts anything that was stored or imported and returns a state the app can trust. */
export function sanitize(raw: unknown): AppState {
  const r = obj(raw);
  const d = defaultState();
  const plans = arr(r.plans).map(cleanPlan).filter((p): p is Plan => !!p);
  const c = obj(r.current);
  const p = obj(r.prefs);
  const usable = plans.length ? plans : d.plans;
  return {
    version: 1, settings: cleanSettings(r.settings),
    current: {
      item: known(c.item) ? c.item : d.current.item, qty: parseQty(c.qty) ?? 1, expanded: arr(c.expanded).filter((x): x is string => typeof x === 'string').slice(0, 500),
      view: oneOf(c.view, ['direct', 'tree', 'raw', 'missing', 'order'] as const, 'tree'),
    },
    // Older data has no directV: add the defaults once, then respect what the player switches.
    direct: r.directV === 1 ? ids(r.direct, 500) : ids([...FOUND, ...arr(r.direct)], 500), directV: 1,
    recipeChoice: Object.fromEntries(Object.entries(obj(r.recipeChoice)).filter(([k, v]) => db.recipes.get(k)?.some((x) => x.id === v))) as Record<string, string>,
    inventory: cleanCounts(r.inventory), favourites: ids(r.favourites, 500), recent: ids(r.recent, 24), searches: arr(r.searches).filter((s): s is string => typeof s === 'string').map((s) => s.slice(0, 60)).slice(0, 8),
    saved: arr(r.saved).map(obj).filter((s) => known(s.item) && parseQty(s.qty)).map((s) => ({ id: str(s.id, 40) ?? uid(), item: s.item as string, qty: parseQty(s.qty)!, name: str(s.name, 80) ?? '' })).slice(0, 100),
    quick: Object.fromEntries(Object.entries(obj(r.quick)).filter(([k]) => known(k)).map(([k, v]) => [k, cleanChecklist(v)])),
    plans: usable, activePlan: usable.some((x) => x.id === r.activePlan) ? (r.activePlan as string) : usable[0].id,
    prefs: {
      v: 2, mode: p.v === 2 ? oneOf(p.mode, ['direct', 'raw', 'intermediate', 'missing', 'process'] as const, 'direct') : 'direct', sort: oneOf(p.sort, ['recipe', 'name', 'quantity', 'category', 'completion'] as const, 'recipe'),
      hideDone: bool(p.hideDone, false), collapseDone: bool(p.collapseDone, false), collapsedStages: arr(p.collapsedStages).filter((x): x is string => typeof x === 'string').slice(0, 200),
    },
    itemNotes: Object.fromEntries(Object.entries(obj(r.itemNotes)).filter(([k, v]) => known(k) && typeof v === 'string' && v).map(([k, v]) => [k, (v as string).slice(0, 1000)])),
    guide: { stage: str(obj(r.guide).stage, 20) ?? '', colour: (['mixed', 'blue', 'red', 'white'] as const).find((c) => c === obj(r.guide).colour) ?? 'mixed', done: [...new Set(arr(obj(r.guide).done).filter((x): x is string => typeof x === 'string' && x.length < 60))].slice(0, 500) },
  };
}
