import { beforeEach, describe, expect, it } from 'vitest';
import { buildSections, editEntry, getChecklist, markCrafted, progressOf, remainingWants, resetChecklist, setAll, setHave, sortRows, stockFor, toggleRow, type Row, type Scope } from '../../src/checklist/model';
import { db } from '../../src/data';
import { defaultState, sanitize } from '../../src/storage/schema';
import { fromGame, getState, init, redo, undo, update } from '../../src/state/store';
import type { AppState, Goal } from '../../src/types';

const goal = (id: string, item: string, qty: number, p: Partial<Goal> = {}): Goal => ({ id, item, qty, priority: 'normal', ...p });
const withGoals = (goals: Goal[], inventory = {}, sync = false): AppState => {
  const s = defaultState();
  return { ...s, inventory, settings: { ...s.settings, syncChecklist: sync }, plans: [{ ...s.plans[0], id: 'p', goals }], activePlan: 'p' };
};
const g1: Scope = { kind: 'goal', plan: 'p', goal: 'g1' };
const g2: Scope = { kind: 'goal', plan: 'p', goal: 'g2' };
const all: Scope = { kind: 'combined', plan: 'p' };
const find = (s: AppState, scope: Scope, item: string, role?: Row['role']) => buildSections(db, s, scope, 'process').flatMap((x) => x.rows).find((r) => r.item === item && (!role || r.role === role))!;

describe('independent checklist', () => {
  let s: AppState;
  beforeEach(() => { s = withGoals([goal('g1', 'glue', 10), goal('g2', 'red-extract', 5)]); });

  it('lays out stages like the worked example', () => {
    const sec = buildSections(db, s, g1, 'process');
    expect(sec.map((x) => [x.title, x.status, x.rows.map((r) => [r.item, r.required])])).toEqual([
      ['Stage 1: Collect raw materials', 'ready', [['royal-jelly', 100], ['pineapple', 1500], ['strawberry', 1500], ['blueberry', 1500]]],
      ['Stage 2: Craft basic ingredients', 'waiting', [['gumdrops', 500]]],
      ['Stage 3: Craft final item', 'waiting', [['glue', 10]]],
    ].map(([a, b, c]) => [a, b, expect.arrayContaining(c as unknown[])]));
  });
  it('checks, unchecks and restores the partial amount', () => {
    s = setHave(s, g1, find(s, g1, 'blueberry'), 850);
    expect(find(s, g1, 'blueberry')).toMatchObject({ have: 850, done: false });
    s = toggleRow(s, g1, find(s, g1, 'blueberry'));
    expect(find(s, g1, 'blueberry')).toMatchObject({ have: 1500, done: true });
    s = toggleRow(s, g1, find(s, g1, 'blueberry'));
    expect(find(s, g1, 'blueberry')).toMatchObject({ have: 850, done: false });
  });
  it('completes automatically at the target', () => {
    s = setHave(s, g1, find(s, g1, 'royal-jelly'), 100);
    expect(find(s, g1, 'royal-jelly').done).toBe(true);
  });
  it('reopens when the target grows and stays done when it shrinks', () => {
    s = toggleRow(s, g1, find(s, g1, 'royal-jelly'));
    const grow = (qty: number) => ({ ...s, plans: [{ ...s.plans[0], goals: [goal('g1', 'glue', qty), s.plans[0].goals[1]] }] });
    expect(find(grow(20), g1, 'royal-jelly')).toMatchObject({ have: 100, required: 200, done: false });
    expect(find(grow(5), g1, 'royal-jelly')).toMatchObject({ have: 50, required: 50, done: true });
  });
  it('keeps every checklist separate', () => {
    s = toggleRow(s, g1, find(s, g1, 'royal-jelly'));
    expect(find(s, g2, 'royal-jelly').have).toBe(0);
    expect(find(s, all, 'royal-jelly')).toMatchObject({ have: 0, required: 150 });
    expect(find(s, { kind: 'quick', item: 'glue' }, 'royal-jelly').have).toBe(0);
  });
  it('does not assume intermediates are crafted once raws are collected', () => {
    s = setAll(s, g1, buildSections(db, s, g1, 'raw').flatMap((x) => x.rows), true);
    expect(find(s, g1, 'gumdrops').have).toBe(0);
    const sec = buildSections(db, s, g1, 'process');
    expect(sec.map((x) => x.status)).toEqual(['done', 'ready', 'waiting']);
    const p = progressOf(sec);
    expect(p).toMatchObject({ done: 4, total: 6, collected: 100, crafted: 0 });
  });
  it('checks and unchecks everything, keeping partial amounts', () => {
    s = setHave(s, g1, find(s, g1, 'blueberry'), 10);
    const rows = () => buildSections(db, s, g1, 'process').flatMap((x) => x.rows);
    s = setAll(s, g1, rows(), true);
    expect(rows().every((r) => r.done)).toBe(true);
    s = setAll(s, g1, rows(), false);
    expect(rows().map((r) => r.have).sort()).toEqual([0, 0, 0, 0, 0, 10].sort());
  });
  it('reset clears counts but keeps notes and pins', () => {
    s = editEntry(toggleRow(s, g1, find(s, g1, 'blueberry')), g1, find(s, g1, 'blueberry'), { note: 'farm blue field', pinned: true });
    s = toggleRow(s, g1, find(s, g1, 'royal-jelly'));
    s = resetChecklist(s, g1);
    expect(getChecklist(s, g1).entries).toEqual({ blueberry: { have: 0, note: 'farm blue field', pinned: true } });
    expect(sortRows(buildSections(db, s, g1, 'raw')[0].rows, 'name', db)[0].item).toBe('blueberry');
  });
  it('ignores the inventory', () => {
    expect(find({ ...s, inventory: { gumdrops: 500 } }, g1, 'pineapple')).toMatchObject({ required: 1500, have: 0 });
  });
  it('tracks an item that is both a goal and an ingredient separately', () => {
    s = withGoals([goal('g1', 'glue', 1), goal('g2', 'gumdrops', 7)]);
    expect(find(s, all, 'gumdrops', 'craft').required).toBe(50);
    expect(find(s, all, 'gumdrops', 'final').required).toBe(7);
    s = toggleRow(s, all, find(s, all, 'gumdrops', 'craft'));
    expect(find(s, all, 'gumdrops', 'final').have).toBe(0);
  });
});

describe('inventory-synced checklist', () => {
  it('shares stock between goals without counting it twice', () => {
    const s = withGoals([goal('g1', 'glue', 10), goal('g2', 'red-extract', 5)], { 'royal-jelly': 120 }, true);
    expect(find(s, g1, 'royal-jelly').have).toBe(100);
    expect(find(s, g2, 'royal-jelly').have).toBe(20);
    expect(find(s, all, 'royal-jelly')).toMatchObject({ have: 120, required: 150 });
  });
  it('gives stock to the high priority goal first', () => {
    const s = withGoals([goal('g1', 'glue', 10), goal('g2', 'red-extract', 5, { priority: 'high' })], { 'royal-jelly': 120 }, true);
    expect(find(s, g2, 'royal-jelly').have).toBe(50);
    expect(find(s, g1, 'royal-jelly').have).toBe(70);
  });
  it('edits write to the inventory and leave other goals’ share alone', () => {
    let s = withGoals([goal('g1', 'glue', 10), goal('g2', 'red-extract', 5)], { 'royal-jelly': 120 }, true);
    s = setHave(s, g2, find(s, g2, 'royal-jelly'), 45);
    expect(s.inventory['royal-jelly']).toBe(145);
    expect(find(s, g1, 'royal-jelly').have).toBe(100);
  });
  it('owned intermediates lower the raw requirement', () => {
    expect(find(withGoals([goal('g1', 'glue', 2)], { gumdrops: 40 }, true), g1, 'pineapple').required).toBe(180);
  });
  it('mark as crafted spends ingredients once and does not ask for them again', () => {
    let s = withGoals([goal('g1', 'glue', 2)], { 'royal-jelly': 20, pineapple: 300, strawberry: 300, blueberry: 300 }, true);
    expect(markCrafted(db, s, g1, find(s, g1, 'glue'), 2)).toBeNull();
    s = markCrafted(db, s, g1, find(s, g1, 'gumdrops'), 100)!;
    expect(s.inventory).toEqual({ 'royal-jelly': 20, gumdrops: 100 });
    expect(buildSections(db, s, g1, 'process').at(-1)!.status).toBe('ready');
    s = markCrafted(db, s, g1, find(s, g1, 'glue'), 2)!;
    expect(s.inventory).toEqual({ glue: 2 });
    const sec = buildSections(db, s, g1, 'process');
    expect(sec.flatMap((x) => x.rows)).toEqual([expect.objectContaining({ item: 'glue', required: 2, have: 2, done: true })]);
    expect(progressOf(sec)).toMatchObject({ done: 1, total: 1, overall: 100 });
  });
});

describe('plan totals', () => {
  it('drops crafted units and finished goals', () => {
    let s = withGoals([goal('g1', 'glue', 10), goal('g2', 'glue', 5), goal('g3', 'oil', 1, { done: true })]);
    s = setHave(s, g1, find(s, g1, 'glue', 'final'), 4);
    expect(remainingWants(s.plans[0])).toEqual([{ item: 'glue', qty: 11 }]);
    expect(stockFor(db, { ...s, inventory: { 'royal-jelly': 70 } }, g2)['royal-jelly']).toBe(10);
  });
});

describe('storage', () => {
  it('repairs damaged data instead of trusting it', () => {
    const s = sanitize({ settings: { theme: 'neon', dailyHours: 99 }, current: { item: 'nope', qty: -4 }, inventory: { glue: 5.9, nope: 3, oil: -1, enzymes: 'x' }, plans: [{ name: 'A', goals: [{ item: 'glue', qty: '3' }, { item: 'zzz', qty: 1 }] }, null, 7], favourites: ['glue', 'glue', 'x'] });
    expect(s.settings).toMatchObject({ theme: 'dark', dailyHours: 24 });
    expect(s.current).toMatchObject({ item: 'glue', qty: 1 });
    expect(s.inventory).toEqual({ glue: 5 });
    expect(s.plans).toHaveLength(1);
    expect(s.plans[0].goals).toHaveLength(1);
    expect(s.favourites).toEqual(['glue']);
  });
  it('round-trips a full state', () => {
    let s = withGoals([goal('g1', 'glue', 10, { note: 'n', priority: 'high' })], { glue: 3 });
    s = editEntry(toggleRow(setHave(s, g1, find(s, g1, 'blueberry'), 9), g1, find(s, g1, 'blueberry')), g1, find(s, g1, 'glue', 'final'), { note: 'x' });
    expect(sanitize(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });
  it('saves, undoes and redoes', async () => {
    // Stands in for the native side, which keeps the data in a file.
    const mem: Record<string, unknown> = {};
    const invoke = async (cmd: string, a: { values: object }) => { if (cmd === 'store_all') return structuredClone(mem); if (cmd === 'store_set') Object.assign(mem, structuredClone(a.values)); return 1; };
    Object.assign(globalThis, { window: { __TAURI_INTERNALS__: { invoke, transformCallback: () => 1 } } });
    await init();
    update((s) => ({ ...s, inventory: { glue: 5 } }), 'edit inventory');
    update((s) => ({ ...s, inventory: { glue: 9 } }), 'edit inventory');
    expect(mem.inventory).toEqual({ glue: 9 });
    expect(undo()).toBe('edit inventory');
    expect(getState().inventory).toEqual({ glue: 5 });
    redo();
    expect(getState().inventory).toEqual({ glue: 9 });
    undo(); undo();
    expect(getState().inventory).toEqual({});
    expect(undo()).toBeNull();
    // What the game reports is no step of its own, and undoing an edit does not take it back.
    update((s) => ({ ...s, inventory: { glue: 5 } }), 'edit inventory');
    fromGame((c) => ({ ...c, treat: (c.treat ?? 0) + 3, honey: 900 }));
    expect(getState().inventory).toEqual({ glue: 5, treat: 3, honey: 900 });
    expect(undo()).toBe('edit inventory');
    expect(getState().inventory).toEqual({ treat: 3, honey: 900 });
    fromGame(() => ({}));
    expect(undo()).toBeNull();
    await init();
    expect(getState().inventory).toEqual({});
  });
});
