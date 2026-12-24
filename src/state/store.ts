import { useSyncExternalStore } from 'react';
import type { AppState, Counts } from '../types';
import { onExternalChange, readAll, write } from '../platform';
import { defaultState, sanitize } from '../storage/schema';

/** Changes to these can be undone. View state, settings and history lists are not. */
const UNDOABLE = ['inventory', 'plans', 'activePlan', 'quick', 'direct', 'recipeChoice'] as const;
type Snapshot = Pick<AppState, (typeof UNDOABLE)[number]>;
const LIMIT = 100;

let state: AppState = defaultState();
let past: { label: string; snap: Snapshot }[] = [];
let future: { label: string; snap: Snapshot }[] = [];
let failed = false;
let lastKey: string | undefined;
let lastAt = 0;
const listeners = new Set<() => void>();
/** Same text for equal data, whatever order the storage returns the keys in. */
const canon = (v: unknown) => JSON.stringify(v, (_k, x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
const emit = () => listeners.forEach((l) => l());
const snap = (s: AppState): Snapshot => Object.fromEntries(UNDOABLE.map((k) => [k, s[k]])) as unknown as Snapshot;

function commit(next: AppState) {
  const prev = state;
  state = next;
  // Only changed top-level keys are written, so two open pages rarely collide.
  const changed = Object.fromEntries((Object.keys(next) as (keyof AppState)[]).filter((k) => next[k] !== prev[k]).map((k) => [k, next[k]]));
  if (Object.keys(changed).length) write(changed).then(() => { if (failed) { failed = false; emit(); } }, () => { failed = true; emit(); });
  emit();
}

export const getState = () => state;
export const saveFailed = () => failed;

/**
 * `label` names the change for undo; leave it out for changes that should not be undoable.
 * Changes with the same `key` in quick succession, such as typing a number, undo as one.
 */
export function update(fn: (s: AppState) => AppState, label?: string, key?: string) {
  const next = fn(state);
  if (next === state) return;
  if (label && UNDOABLE.some((k) => next[k] !== state[k])) {
    const typing = key !== undefined && key === lastKey && Date.now() - lastAt < 1500;
    if (!typing) past = [...past, { label, snap: snap(state) }].slice(-LIMIT);
    future = [];
    lastKey = key;
    lastAt = Date.now();
  }
  commit(next);
}
export const patch = (p: Partial<AppState>, label?: string) => update((s) => ({ ...s, ...p }), label);

/** Counts that come from the game. They are kept when an earlier change is undone, so they go into the undo steps too. */
export function fromGame(fn: (c: Counts) => Counts) {
  const inventory = fn(state.inventory);
  if (canon(inventory) === canon(state.inventory)) return;
  const keep = (l: typeof past) => l.map((x) => ({ ...x, snap: { ...x.snap, inventory: fn(x.snap.inventory) } }));
  past = keep(past);
  future = keep(future);
  commit({ ...state, inventory });
}

function step(from: typeof past, to: typeof past): string | null {
  const last = from.at(-1);
  if (!last) return null;
  from.pop();
  lastKey = undefined;
  to.push({ label: last.label, snap: snap(state) });
  past = [...past];
  future = [...future];
  commit({ ...state, ...last.snap });
  return last.label;
}
export const undo = () => step(past, future);
export const redo = () => step(future, past);
export const history = () => ({ undo: past.at(-1)?.label ?? null, redo: future.at(-1)?.label ?? null });

export async function init() {
  const raw = await readAll();
  state = sanitize(raw);
  if (!raw.version) await write(state as unknown as Record<string, unknown>).catch(() => { failed = true; });
  onExternalChange((values) => {
    const incoming = Object.entries(values).filter(([k, v]) => k in state && canon(v) !== canon(state[k as keyof AppState]));
    if (!incoming.length) return;
    const next = sanitize({ ...state, ...Object.fromEntries(incoming) });
    // Keep untouched slices identical so nothing is re-rendered or re-saved for no reason.
    const merged = { ...state } as Record<string, unknown>;
    for (const [k] of incoming) merged[k] = next[k as keyof AppState];
    if (incoming.some(([k]) => (UNDOABLE as readonly string[]).includes(k))) { past = [...past, { label: 'change made in the other window', snap: snap(state) }].slice(-LIMIT); future = []; }
    state = merged as unknown as AppState;
    emit();
  });
}

const subscribe = (l: () => void) => { listeners.add(l); return () => listeners.delete(l); };
export const useApp = () => useSyncExternalStore(subscribe, getState);
export const useSaveFailed = () => useSyncExternalStore(subscribe, saveFailed);
let cached = history();
export const useHistory = () => useSyncExternalStore(subscribe, () => {
  const h = history();
  if (h.undo !== cached.undo || h.redo !== cached.redo) cached = h;
  return cached;
});
