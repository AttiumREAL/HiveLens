import type { AppState, Counts, Goal, HiveColour, Plan } from '../types';
import { MAX_QTY } from '../calculator/engine';
import { getItem, hasRecipe } from '../data';
import { cleanCounts, newPlan, uid } from '../storage/schema';
import { full } from '../utils/format';
import { getState, undo, update } from './store';
import { toast } from './ui';

const without = <T,>(l: T[], x: T) => l.filter((y) => y !== x);
export const activePlan = (s: AppState): Plan => s.plans.find((p) => p.id === s.activePlan) ?? s.plans[0];
export const undoToast = (text: string) => toast(text, 'ok', undo);

export const selectItem = (item: string, qty?: number) => update((s) => ({
  ...s, current: { ...s.current, item, qty: qty ?? s.current.qty, expanded: item === s.current.item ? s.current.expanded : [] }, recent: [item, ...without(s.recent, item)].slice(0, 24),
}));
export const viewed = (item: string) => update((s) => (s.recent[0] === item ? s : { ...s, recent: [item, ...without(s.recent, item)].slice(0, 24) }));
export const setCurrent = (p: Partial<AppState['current']>) => update((s) => ({ ...s, current: { ...s.current, ...p } }));
export const searched = (q: string) => { const t = q.trim(); if (t.length > 1) update((s) => ({ ...s, searches: [t, ...s.searches.filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, 8) })); };
export const toggleFavourite = (id: string) => update((s) => ({ ...s, favourites: s.favourites.includes(id) ? without(s.favourites, id) : [id, ...s.favourites] }));
export const setObtain = (id: string, direct: boolean) => update((s) => ({ ...s, direct: direct ? [...without(s.direct, id), id] : without(s.direct, id) }), 'change how an item is obtained');
export const chooseRecipe = (item: string, recipe: string) => update((s) => ({ ...s, recipeChoice: { ...s.recipeChoice, [item]: recipe } }), 'choose a recipe');
export const setOwned = (id: string, n: number) => update((s) => ({ ...s, inventory: cleanCounts({ ...s.inventory, [id]: n }) }), 'edit inventory', `own-${id}`);
export const setInventory = (inventory: Counts, label: string) => update((s) => ({ ...s, inventory: cleanCounts(inventory) }), label);
export const setSettings = (p: Partial<AppState['settings']>) => update((s) => ({ ...s, settings: { ...s.settings, ...p } }));
export const setPrefs = (p: Partial<AppState['prefs']>) => update((s) => ({ ...s, prefs: { ...s.prefs, ...p } }));
export const setItemNote = (id: string, note: string) => update((s) => { const { [id]: _old, ...rest } = s.itemNotes; return { ...s, itemNotes: note ? { ...rest, [id]: note.slice(0, 1000) } : rest }; });

export const editPlan = (id: string, fn: (p: Plan) => Plan, label: string, key?: string) => update((s) => ({ ...s, plans: s.plans.map((p) => (p.id === id ? { ...fn(p), updatedAt: Date.now() } : p)) }), label, key);
export const editGoal = (plan: string, goal: string, p: Partial<Goal>, label = 'edit goal') => editPlan(plan, (x) => ({ ...x, goals: x.goals.map((g) => (g.id === goal ? { ...g, ...p } : g)) }), label, `goal-${goal}-${Object.keys(p)}`);
export function addGoal(item: string, qty: number) {
  if (!hasRecipe(item) && !getItem(item).image) return;
  const plan = activePlan(getState());
  const same = plan.goals.find((g) => g.item === item && !g.done);
  if (!same && plan.goals.length >= 200) { toast('A plan can hold 200 goals. Start another plan to add more.', 'bad'); return; }
  editPlan(plan.id, (p) => ({ ...p, goals: same ? p.goals.map((g) => (g === same ? { ...g, qty: Math.min(MAX_QTY, g.qty + qty) } : g)) : [...p.goals, { id: uid(), item, qty, priority: 'normal' }] }), 'add goal');
  undoToast(same ? `${getItem(item).name} raised to ×${full(Math.min(MAX_QTY, same.qty + qty))} in ${plan.name}` : `${getItem(item).name} ×${full(qty)} added to ${plan.name}`);
}
/** Adds several items as one step, leaving out what the plan already has. */
export function addGoals(items: string[]) {
  const plan = activePlan(getState());
  const fresh = items.filter((i) => !plan.goals.some((g) => g.item === i && !g.done)).slice(0, 200 - plan.goals.length);
  if (!fresh.length) { toast('These are already in your goals'); return; }
  editPlan(plan.id, (p) => ({ ...p, goals: [...p.goals, ...fresh.map((item): Goal => ({ id: uid(), item, qty: 1, priority: 'normal' }))] }), 'add goals');
  undoToast(`${fresh.length === 1 ? getItem(fresh[0]).name : `${fresh.length} items`} added to ${plan.name}`);
}
export const openStage = (stage: string) => update((s) => (s.guide.stage === stage ? s : { ...s, guide: { ...s.guide, stage } }));
export const setGuideColour = (colour: HiveColour) => update((s) => ({ ...s, guide: { ...s.guide, colour } }));
export const tickGuide = (step: string) => update((s) => ({ ...s, guide: { ...s.guide, done: s.guide.done.includes(step) ? without(s.guide.done, step) : [...s.guide.done, step] } }));
export const removeGoal = (plan: string, goal: string) => {
  editPlan(plan, (p) => { const { [goal]: _gone, ...checklists } = p.checklists; return { ...p, goals: p.goals.filter((g) => g.id !== goal), checklists }; }, 'remove goal');
  undoToast('Goal removed');
};
export function createPlan(name: string, goals: Goal[] = []) {
  const p = { ...newPlan(name), goals };
  update((s) => ({ ...s, plans: [...s.plans, p], activePlan: p.id }), 'create plan');
}
export function insertPlan(p: Plan, inventory?: Counts) {
  update((s) => ({ ...s, plans: [...s.plans, p], activePlan: p.id, ...(inventory && { inventory }) }), 'import plan');
}
export function duplicatePlan(p: Plan) {
  const map = new Map(p.goals.map((g) => [g.id, uid()]));
  insertPlan({ ...p, id: uid(), name: `${p.name} (copy)`.slice(0, 80), archived: undefined, createdAt: Date.now(), updatedAt: Date.now(), goals: p.goals.map((g) => ({ ...g, id: map.get(g.id)! })), checklists: Object.fromEntries(Object.entries(p.checklists).map(([k, v]) => [map.get(k) ?? k, v])) });
}
/** There is always at least one usable plan. */
export function deletePlan(id: string) {
  update((s) => {
    const rest = s.plans.filter((p) => p.id !== id);
    const plans = rest.length ? rest : [newPlan()];
    return { ...s, plans, activePlan: plans.some((p) => p.id === s.activePlan) ? s.activePlan : (plans.find((p) => !p.archived) ?? plans[0]).id };
  }, 'delete plan');
  undoToast('Plan deleted');
}
export function archivePlan(id: string, archived: boolean) {
  update((s) => {
    let plans = s.plans.map((p) => (p.id === id ? { ...p, archived } : p));
    if (!plans.some((p) => !p.archived)) plans = [...plans, newPlan()];
    return { ...s, plans, activePlan: archived && s.activePlan === id ? plans.find((p) => !p.archived)!.id : s.activePlan };
  }, archived ? 'archive plan' : 'restore plan');
}
export const saveCalc = (item: string, qty: number) => { update((s) => ({ ...s, saved: [{ id: uid(), item, qty, name: '' }, ...s.saved.filter((x) => x.item !== item || x.qty !== qty)].slice(0, 100) })); toast('Calculation saved'); };
export const removeCalc = (id: string) => update((s) => ({ ...s, saved: s.saved.filter((x) => x.id !== id) }));
