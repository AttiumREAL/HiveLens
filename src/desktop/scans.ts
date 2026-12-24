/** What a scan means for the inventory. Pure functions, so every rule here is tested. */
import type { AppState, Counts } from '../types';
import { maxCraftable } from '../calculator/engine';
import { buildSections, openGoals, optionsOf } from '../checklist/model';
import { CURRENCY, isCraftable, type Db } from '../data';
import { cleanCounts, uid } from '../storage/schema';
import { full } from '../utils/format';
import type { Level, Merged, Outcome, ScanMode } from './native';

export interface ReviewRow { key: string; id: string | null; name: string; before: number; after: number | null; confidence: number; level: Level; why: string; crop?: string; apply: boolean; edited: boolean; text: string }
export interface Change { item: string; before: number; after: number; confidence: number; manual?: boolean }
export interface ScanRecord { id: string; at: number; ms: number; mode: ScanMode; complete: boolean; note: string; seen: number; captures: number; review: number; changes: Change[]; /** Whole inventory before and after. */ before: Counts; after: Counts; undone?: boolean; /** Only when the user chose to keep them. */ pictures?: Record<string, string> }
export const MAX_SCANS = 120;

/** Items without an amount are left out: a missing number is never taken as zero or one. */
export function reviewRows(items: Merged[], inventory: Counts): { rows: ReviewRow[]; untracked: string[]; noAmount: string[] } {
  const rows: ReviewRow[] = [];
  const untracked: string[] = [];
  const noAmount: string[] = [];
  items.forEach((m, i) => {
    if (m.partial && !m.id) return;
    if (m.no_quantity) { noAmount.push(m.name); return; }
    if (!m.id && m.quantity !== null && m.level === 'high') { untracked.push(`${m.name} ×${full(m.quantity)}`); return; }
    if (!m.id && !m.text && m.quantity === null) return;
    const before = m.id ? inventory[m.id] ?? 0 : 0;
    rows.push({ key: `${m.id ?? m.name}-${i}`, id: m.id, name: m.name || 'Unknown item', before, after: m.quantity, confidence: m.confidence, level: m.level, why: m.why, crop: m.crop, text: m.text, edited: false, apply: m.level === 'high' && !!m.id && m.quantity !== null });
  });
  // Rows that need a look come first.
  const rank = { failed: 0, review: 1, high: 2 };
  return { rows: rows.sort((a, b) => rank[a.level] - rank[b.level]), untracked, noAmount };
}
export const usable = (r: ReviewRow) => r.apply && !!r.id && r.after !== null;

/** Only rows that were read and accepted change. Everything else keeps its amount. */
export function applyRows(inventory: Counts, rows: ReviewRow[]): { inventory: Counts; changes: Change[] } {
  const next = { ...inventory };
  const changes: Change[] = [];
  for (const r of rows.filter(usable)) {
    const before = inventory[r.id!] ?? 0;
    if (before === r.after) continue;
    next[r.id!] = r.after!;
    changes.push({ item: r.id!, before, after: r.after!, confidence: r.confidence, ...(r.edited && { manual: true }) });
  }
  return { inventory: cleanCounts(next), changes };
}
export const record = (o: Outcome, rows: ReviewRow[], before: Counts, result: ReturnType<typeof applyRows>): ScanRecord => ({
  id: uid(), at: Date.now(), ms: o.ms, mode: o.mode, complete: o.complete, note: o.note, captures: o.captures, seen: rows.length, review: rows.filter((r) => r.level !== 'high').length, changes: result.changes, before, after: result.inventory,
});
/** Takes back only what this scan changed, so amounts edited since on other items stay. */
export function revert(inventory: Counts, s: ScanRecord): Counts {
  const next = { ...inventory };
  for (const c of s.changes) next[c.item] = c.before;
  return cleanCounts(next);
}

export interface Diff { item: string; from: number; to: number }
export const diff = (a: Counts, b: Counts): Diff[] => [...new Set([...Object.keys(a), ...Object.keys(b)])].map((item) => ({ item, from: a[item] ?? 0, to: b[item] ?? 0 })).filter((d) => d.from !== d.to).sort((x, y) => Math.abs(y.to - y.from) - Math.abs(x.to - x.from));

export function cleanScans(v: unknown): ScanRecord[] {
  if (!Array.isArray(v)) return [];
  return v.filter((s): s is ScanRecord => !!s && typeof s.id === 'string' && typeof s.at === 'number' && Array.isArray(s.changes)).map((s) => ({
    id: s.id, at: s.at, ms: Number(s.ms) || 0, mode: s.mode, complete: s.complete === true, note: String(s.note ?? ''), captures: Number(s.captures) || 0, seen: Number(s.seen) || 0, review: Number(s.review) || 0, before: cleanCounts(s.before), after: cleanCounts(s.after), ...(s.undone === true && { undone: true }), ...(s.pictures && typeof s.pictures === 'object' && { pictures: Object.fromEntries(Object.entries(s.pictures).filter(([, p]) => typeof p === 'string' && p.startsWith('data:image/png;base64,'))) }),
    changes: s.changes.filter((c) => c && typeof c.item === 'string' && Number.isFinite(c.before) && Number.isFinite(c.after)).map((c) => ({ item: c.item, before: c.before, after: c.after, confidence: Number(c.confidence) || 0, ...(c.manual === true && { manual: true }) })),
  })).slice(0, MAX_SCANS);
}
export function scansCsv(scans: ScanRecord[], name: (id: string) => string): string {
  const q = (t: string) => (/[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t);
  return ['date,mode,complete,item,before,after,difference,confidence,corrected', ...scans.flatMap((s) => s.changes.map((c) => [new Date(s.at).toISOString(), s.mode, s.complete, q(name(c.item)), c.before, c.after, c.after - c.before, c.confidence.toFixed(2), !!c.manual].join(',')))].join('\r\n');
}

export type NoticeKind = 'requirement' | 'goalReady' | 'allRaw' | 'craftable';
export interface Notice { kind: NoticeKind; item?: string; plan?: string }
const cur = (c: keyof typeof CURRENCY) => CURRENCY[c].item;
/** What became possible between two states of the active plan. */
export function notices(db: Db, a: AppState, b: AppState, craftable = true): Notice[] {
  const out: Notice[] = [];
  const plan = b.plans.find((p) => p.id === b.activePlan);
  if (a.inventory === b.inventory) return out;
  if (plan && a.plans.some((p) => p.id === plan.id)) {
    const scope = { kind: 'combined', plan: plan.id } as const;
    // Judged by the inventory even when checklists keep their own counts.
    const rows = (s: AppState) => buildSections(db, { ...s, settings: { ...s.settings, syncChecklist: true } }, scope, 'raw').flatMap((x) => x.rows);
    const [ra, rb] = [rows(a), rows(b)];
    const was = new Map(ra.map((r) => [r.item, r.done]));
    for (const r of rb) if (r.done && was.get(r.item) === false) out.push({ kind: 'requirement', item: r.item });
    const things = (l: typeof rb) => l.filter((r) => r.item !== 'honey');
    if (things(rb).length && things(rb).every((r) => r.done) && things(ra).some((r) => !r.done)) out.push({ kind: 'allRaw', plan: plan.name });
    for (const g of openGoals(plan)) {
      const can = (s: AppState) => maxCraftable(db, g.item, s.inventory, optionsOf(s), cur).max >= g.qty;
      if (can(b) && !can(a)) out.push({ kind: 'goalReady', item: g.item });
    }
  }
  if (!craftable) return out;
  const goals = new Set(plan ? openGoals(plan).map((g) => g.item) : []);
  for (const id of db.recipes.keys()) {
    if (goals.has(id) || !isCraftable(id)) continue;
    const can = (s: AppState) => maxCraftable(db, id, s.inventory, optionsOf(s), cur).max >= 1;
    if (can(b) && !can(a)) out.push({ kind: 'craftable', item: id });
  }
  return out;
}
export function noticeText(n: Notice[], name: (id: string) => string): Record<NoticeKind, string> {
  const list = (k: NoticeKind) => { const l = n.filter((x) => x.kind === k).map((x) => name(x.item!)); return l.length > 4 ? `${l.slice(0, 4).join(', ')} and ${l.length - 4} more` : l.join(', '); };
  return { requirement: list('requirement') && `Collected enough: ${list('requirement')}`, goalReady: list('goalReady') && `Ready to craft: ${list('goalReady')}`, allRaw: n.some((x) => x.kind === 'allRaw') ? `Every raw material for ${n.find((x) => x.kind === 'allRaw')!.plan} is collected` : '', craftable: list('craftable') && `You can now craft: ${list('craftable')}` };
}
