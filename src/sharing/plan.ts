import type { Counts, Plan } from '../types';
import { cleanCounts, cleanPlan, uid } from '../storage/schema';

const PREFIX = 'BSSP1:';
const FORMAT = 'bss-crafting-planner/plan';
/** Import limits, checked before and while unpacking. */
const MAX_INPUT = 2_000_000;

export interface SharedPlan { format: string; version: 1; plan: Plan; inventory?: Counts }

export function toShared(plan: Plan, include: { progress: boolean; inventory: boolean }, inventory: Counts): SharedPlan {
  return { format: FORMAT, version: 1, plan: { ...plan, checklists: include.progress ? plan.checklists : {} }, ...(include.inventory && { inventory }) };
}
export function fromShared(raw: unknown): { plan: Plan; inventory?: Counts; dropped: number } {
  const r = raw as Partial<SharedPlan> | null;
  if (!r || typeof r !== 'object' || r.format !== FORMAT) throw new Error('This is not a HiveLens plan.');
  if (r.version !== 1) throw new Error('This plan was made with a newer version. Update the planner to open it.');
  const plan = cleanPlan(r.plan);
  if (!plan) throw new Error('The plan data is damaged.');
  const dropped = (r.plan as Plan).goals.length - plan.goals.length;
  if (!plan.goals.length && dropped) throw new Error('None of the items in this plan are in the item database.');
  // Fresh ids, so importing twice never overwrites an existing plan.
  const map = new Map(plan.goals.map((g) => [g.id, uid()]));
  const checklists = Object.fromEntries(Object.entries(plan.checklists).map(([k, v]) => [map.get(k) ?? k, v]));
  return { plan: { ...plan, id: uid(), goals: plan.goals.map((g) => ({ ...g, id: map.get(g.id)! })), checklists }, dropped, ...(r.inventory && { inventory: cleanCounts(r.inventory) }) };
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream, limit = Infinity): Promise<Uint8Array> {
  const reader = new Blob([bytes as BlobPart]).stream().pipeThrough(stream as ReadableWritablePair<Uint8Array, BufferSource>).getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) { await reader.cancel(); throw new Error('This plan is too large to import.'); }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
export async function encodePlan(s: SharedPlan): Promise<string> {
  const bytes = await pipe(new TextEncoder().encode(JSON.stringify(s)), new CompressionStream('deflate-raw'));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return PREFIX + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
/** Reads either a plan code or exported JSON. */
export async function decodePlan(text: string) {
  const t = text.trim();
  if (!t) throw new Error('Paste a plan code or plan file first.');
  if (t.length > MAX_INPUT) throw new Error('This plan is too large to import.');
  let json = t;
  if (t.startsWith(PREFIX)) {
    try {
      const bin = atob(t.slice(PREFIX.length).replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/'));
      json = new TextDecoder().decode(await pipe(Uint8Array.from(bin, (c) => c.charCodeAt(0)), new DecompressionStream('deflate-raw'), MAX_INPUT));
    } catch (e) {
      throw new Error(e instanceof Error && /too large/.test(e.message) ? e.message : 'The plan code is incomplete or damaged. Copy it again in full.', { cause: e });
    }
  }
  let raw: unknown;
  try { raw = JSON.parse(json); } catch (e) { throw new Error('This is not a plan code or a plan file.', { cause: e }); }
  return fromShared(raw);
}
