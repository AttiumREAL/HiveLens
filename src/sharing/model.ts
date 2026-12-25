import type { AppState, CurrencyId, Item } from '../types';
import { calculate, tree, type Line, type TreeNode, type Want } from '../calculator/engine';
import { summarise, type TimeSummary } from '../calculator/time';
import { buildSections, missingLines, optionsOf, progressOf, remainingWants, scopeWants, stockFor, type Progress, type Scope, type Section } from '../checklist/model';
import { db, getItem } from '../data';

/** Everything the text and image exports need, worked out once. */
export interface ShareModel {
  title: string; wants: Want[]; direct: Line[]; raw: Line[]; missing: Line[]; trees: TreeNode[]; sections: Section[]; progress: Progress;
  time: TimeSummary; currencies: Partial<Record<CurrencyId, bigint>>; minimum: CurrencyId[]; hasBlender: boolean; notes: string[];
}

export function shareModel(s: AppState, scope: Scope, qty = 1, title?: string): ShareModel {
  const wants = scopeWants(s, scope, qty);
  const full = calculate(db, wants, optionsOf(s));
  const plan = scope.kind === 'combined' ? s.plans.find((p) => p.id === scope.plan) : undefined;
  const stock = stockFor(db, s, scope);
  const net = calculate(db, plan ? remainingWants(plan) : wants, optionsOf(s, stock));
  const sections = buildSections(db, s, scope, 'process', qty);
  return {
    title: title ?? (wants.length === 1 ? label(wants[0]) : plan?.name ?? 'Crafting plan'), wants, direct: full.direct, raw: full.raw, missing: missingLines(net, stock),
    trees: wants.map((w) => tree(db, w.item, w.qty, optionsOf(s))), sections, progress: progressOf(sections), time: summarise(full, s.settings), currencies: full.currencies, minimum: full.minimum,
    hasBlender: full.jobs.some((j) => j.recipe.kind === 'blender'), notes: full.notes,
  };
}
export const label = (w: Want) => `${getItem(w.item).name} ×${w.qty.toLocaleString('en-US')}`;
export const nameFor = (item: Item, qty: number) => (qty === 1 ? item.name : item.plural);
export const filename = (m: ShareModel, ext: string, part = '') => `${m.title.replace(/×/g, 'x').replace(/,/g, '').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'crafting-plan'}${part}.${ext}`;
