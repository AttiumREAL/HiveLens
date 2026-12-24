import { describe, expect, it } from 'vitest';
import type { AppState } from '../../src/types';
import { buildSections, honeyLine, markCrafted, rawRows, setHave, stockFor, type Row, type Scope } from '../../src/checklist/model';
import { calculate } from '../../src/calculator/engine';
import { db } from '../../src/data';
import { defaultState, sanitize } from '../../src/storage/schema';

const state = (goals: [string, number][], inventory = {}, sync = true): AppState => {
  const s = defaultState();
  return { ...s, inventory, settings: { ...s.settings, syncChecklist: sync }, plans: [{ ...s.plans[0], id: 'p', goals: goals.map(([item, qty], i) => ({ id: `g${i}`, item, qty, priority: 'normal' as const })) }], activePlan: 'p' };
};
const all: Scope = { kind: 'combined', plan: 'p' };
const rows = (s: AppState, scope = all) => buildSections(db, s, scope, 'direct').flatMap((x) => x.rows);
const find = (l: Row[], id: string) => l.find((r) => r.item === id)!;

describe('materials first', () => {
  it('lists what the recipe names, then the craft itself', () => {
    expect(rows(state([['glue', 2]])).map((r) => [r.item, r.required, r.role])).toEqual([['gumdrops', 100, 'craft'], ['royal-jelly', 20, 'raw'], ['glue', 2, 'final']].sort((a, b) => rows(state([['glue', 2]])).findIndex((r) => r.item === a[0]) - rows(state([['glue', 2]])).findIndex((r) => r.item === b[0])));
  });
  it('opens a material into its raw materials, for the part still missing', () => {
    const s = state([['glue', 2]], { gumdrops: 60, pineapple: 50 });
    const raw = rawRows(db, s, all, find(rows(s), 'gumdrops'));
    expect(raw.map((r) => [r.item, r.have, r.required])).toEqual([['pineapple', 50, 120], ['strawberry', 0, 120], ['blueberry', 0, 120]]);
    expect(setHave(s, all, raw[0], 80).inventory).toEqual({ gumdrops: 60, pineapple: 80 });
  });
  it('keeps separate counts when checklists are not linked', () => {
    let s = state([['glue', 2]], { pineapple: 999 }, false);
    s = setHave(s, all, rawRows(db, s, all, find(rows(s), 'gumdrops'))[0], 7);
    expect([s.inventory.pineapple, rawRows(db, s, all, find(rows(s), 'gumdrops'))[0].have]).toEqual([999, 7]);
  });
  it('replaces the old default once and then keeps the choice', () => {
    expect(sanitize({ prefs: { mode: 'process' } }).prefs.mode).toBe('direct');
    expect(sanitize({ prefs: { v: 2, mode: 'process' } }).prefs.mode).toBe('process');
  });
});

describe('honey counts towards the item', () => {
  const one = calculate(db, [{ item: 'basic-boots', qty: 1 }]);
  it('is a line of its own', () => {
    expect(honeyLine(one, { honey: 1000 })).toEqual({ item: 'honey', required: 4400, owned: 1000, missing: 3400 });
    expect(honeyLine(calculate(db, [{ item: 'glue', qty: 1 }]))).toBeNull();
    for (const mode of ['direct', 'raw', 'process'] as const) expect(find(buildSections(db, state([['basic-boots', 1]], { honey: 1000 }), all, mode).flatMap((x) => x.rows), 'honey'), mode).toMatchObject({ have: 1000, required: 4400, done: false });
    expect(find(rows(state([['basic-boots', 1]], { honey: 85458433 })), 'honey').done).toBe(true);
  });
  it('the craft is ready only when the honey is there as well', () => {
    const ready = (honey: number) => buildSections(db, state([['basic-boots', 1]], { 'sunflower-seed': 3, blueberry: 3, honey }), all, 'process').at(-1)!.status;
    expect([ready(4399), ready(4400)]).toEqual(['waiting', 'ready']);
  });
  it('goes to the first goal before the next one', () => {
    const s = state([['basic-boots', 1], ['backpack', 1]], { honey: 5000 });
    expect(stockFor(db, s, { kind: 'goal', plan: 'p', goal: 'g1' }).honey).toBe(600);
  });
  it('is paid when a craft is marked, and only from a known balance', () => {
    const pay = (honey: object) => { const s = state([['basic-boots', 1]], { 'sunflower-seed': 3, blueberry: 3, ...honey }); return markCrafted(db, s, all, find(rows(s), 'basic-boots'), 1)!.inventory; };
    expect(pay({ honey: 5000 })).toEqual({ honey: 600, 'basic-boots': 1 });
    expect(pay({})).toEqual({ 'basic-boots': 1 });
  });
});
