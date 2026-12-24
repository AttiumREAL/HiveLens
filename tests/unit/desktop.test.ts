import { describe, expect, it } from 'vitest';
import { cleanConfig, defaults, scanOptions, SHORTCUTS } from '../../src/desktop/config';
import { keysOf } from '../../src/desktop/controls';
import type { Merged, Outcome } from '../../src/desktop/native';
import { applyRows, cleanScans, diff, notices, noticeText, record, revert, reviewRows, scansCsv, usable } from '../../src/desktop/scans';
import { buildSections, setHave } from '../../src/checklist/model';
import { db } from '../../src/data';
import { defaultState, newPlan } from '../../src/storage/schema';
import type { AppState } from '../../src/types';

const read = (p: Partial<Merged>): Merged => ({ id: 'oil', name: 'Oil', text: 'Oil', quantity: 5, cap: null, no_quantity: false, partial: false, confidence: 0.95, level: 'high', why: '', rect: { x: 0, y: 0, w: 1, h: 1 }, seen: 1, conflict: false, ...p });
const outcome = (items: Merged[]): Outcome => ({ mode: 'assisted', ms: 1200, captures: 3, complete: false, note: 'n', items });
const withPlan = (item: string, qty: number, inventory = {}): AppState => { const s = defaultState(); const p = { ...newPlan(), goals: [{ id: 'g', item, qty, priority: 'normal' as const }] }; return { ...s, settings: { ...s.settings, syncChecklist: true }, inventory, plans: [p], activePlan: p.id }; };

describe('reviewing a scan', () => {
  it('uses sure readings and leaves doubtful ones off', () => {
    const { rows } = reviewRows([read({}), read({ id: 'glue', name: 'Glue', level: 'review', confidence: 0.6 }), read({ id: 'enzymes', name: 'Enzymes', quantity: null, level: 'failed', confidence: 0 })], {});
    expect(rows.map((r) => [r.id, usable(r)])).toEqual([['enzymes', false], ['glue', false], ['oil', true]]);
  });
  it('never invents an amount for items without one', () => {
    const r = reviewRows([read({ id: null, name: 'Sprinkler Builder', quantity: null, no_quantity: true }), read({ id: 'field-dice', name: 'Field Dice', quantity: null, partial: true, level: 'failed' })], { 'field-dice': 9 });
    expect(r.noAmount).toEqual(['Sprinkler Builder']);
    expect(applyRows({ 'field-dice': 9 }, r.rows)).toEqual({ inventory: { 'field-dice': 9 }, changes: [] });
  });
  it('keeps items that were not seen', () => {
    const { rows } = reviewRows([read({ quantity: 7 })], { oil: 5, glue: 12 });
    const r = applyRows({ oil: 5, glue: 12 }, rows);
    expect(r.inventory).toEqual({ oil: 7, glue: 12 });
    expect(r.changes).toEqual([{ item: 'oil', before: 5, after: 7, confidence: 0.95 }]);
  });
  it('stores a read zero as zero', () => { const { rows } = reviewRows([read({ quantity: 0 })], { oil: 5 }); expect(applyRows({ oil: 5 }, rows).inventory).toEqual({}); });
  it('marks corrected rows', () => { const { rows } = reviewRows([read({ level: 'failed', quantity: null })], {}); expect(applyRows({}, [{ ...rows[0], after: 8, apply: true, edited: true }]).changes[0].manual).toBe(true); });
  it('takes back only its own changes', () => {
    const before = { oil: 5, glue: 12 };
    const { rows } = reviewRows([read({ quantity: 7 })], before);
    const rec = record(outcome([]), rows, before, applyRows(before, rows));
    expect(revert({ oil: 7, glue: 20, enzymes: 1 }, rec)).toEqual({ oil: 5, glue: 20, enzymes: 1 });
  });
});

describe('scan history', () => {
  const rec = record(outcome([]), [], { oil: 1 }, { inventory: { oil: 3 }, changes: [{ item: 'oil', before: 1, after: 3, confidence: 0.9 }] });
  it('survives storage and drops rubbish', () => { expect(cleanScans(JSON.parse(JSON.stringify([rec, null, { id: 4 }, 'x'])))).toEqual([rec]); });
  it('lists differences, largest first', () => { expect(diff({ oil: 1, glue: 5 }, { oil: 3, enzymes: 40 })).toEqual([{ item: 'enzymes', from: 0, to: 40 }, { item: 'glue', from: 5, to: 0 }, { item: 'oil', from: 1, to: 3 }]); });
  it('exports a table', () => { expect(scansCsv([rec], () => 'Oil, "best"').split('\r\n')[1]).toMatch(/,assisted,false,"Oil, ""best""",1,3,2,0\.90,false$/); });
});

describe('checklists after a scan', () => {
  it('completes linked materials and reopens them when stock falls', () => {
    const a = withPlan('glue', 2);
    const need = buildSections(db, a, { kind: 'combined', plan: a.activePlan }, 'raw')[0].rows;
    const full = Object.fromEntries(need.map((r) => [r.item, r.required]));
    const rows = (s: AppState) => buildSections(db, s, { kind: 'combined', plan: s.activePlan }, 'raw')[0].rows;
    expect(rows({ ...a, inventory: full }).every((r) => r.done)).toBe(true);
    expect(rows({ ...a, inventory: { ...full, [need[0].item]: 0 } })[0].done).toBe(false);
  });
  it('does not treat less stock as a finished craft', () => {
    const a = withPlan('glue', 2, { glue: 0 });
    const final = (s: AppState) => buildSections(db, s, { kind: 'combined', plan: s.activePlan }, 'process').at(-1)!.rows[0];
    expect(final(a).role).toBe('final');
    expect(final({ ...a, inventory: {} }).have).toBe(0);
    const ticked = setHave(a, { kind: 'combined', plan: a.activePlan }, final(a), 1);
    expect(final({ ...ticked, inventory: { gumdrops: 500 } }).have).toBe(1);
  });
  it('announces what became possible, once', () => {
    const a = withPlan('glue', 1);
    const rows = buildSections(db, a, { kind: 'combined', plan: a.activePlan }, 'raw')[0].rows;
    const b = { ...a, inventory: Object.fromEntries(rows.map((r) => [r.item, r.required])) };
    const n = notices(db, a, b, false);
    expect(n.map((x) => x.kind).sort()).toEqual(['allRaw', 'goalReady', ...rows.map(() => 'requirement')].sort());
    expect(noticeText(n, (id) => id).goalReady).toBe('Ready to craft: glue');
    expect(notices(db, b, { ...b, inventory: { ...b.inventory, oil: 99 } }, false)).toEqual([]);
  });
});

describe('desktop settings', () => {
  it('repairs damaged values', () => {
    const c = cleanConfig({ window: { opacity: -5, scale: 'x' }, overlay: { edge: 'middle', background: 900, accent: 'red;}', bg: '#112233', apps: [1, 'vmconnect.exe'] }, scan: { threshold: 1, profiles: [{ id: 1 }] }, junk: 1 });
    expect([c.window.opacity, c.window.scale, c.overlay.edge, c.overlay.background, c.overlay.accent, c.overlay.bg, c.overlay.apps, c.scan.threshold, c.scan.profiles]).toEqual([10, 100, 'right', 100, '', '#112233', ['vmconnect.exe'], 50, []]);
    expect(cleanConfig(null)).toEqual(defaults());
  });
  it('has different original shortcuts', () => { expect(new Set(SHORTCUTS.map((s) => s[2])).size).toBe(SHORTCUTS.length); });
  it('starts with the automatic scan, which still asks once, and live tracking off', () => { const d = defaults(); expect([d.scan.start, d.scan.autoAllowed, d.live.on, d.overlay.view]).toEqual(['auto', false, false, 'direct']); });
  it('moves settings of older versions to the new defaults', () => { const c = cleanConfig({ scan: { mode: 'assisted', notches: 5 }, overlay: { raw: true, width: 400 } }); expect([c.scan.start, c.scan.notches, c.overlay.view, c.overlay.width]).toEqual(['auto', 5, 'direct', 400]); });
  it('scales a calibration to the window', () => {
    const b = { x: 0.1, y: 0.2, w: 0.3, h: 0.4 };
    const scan = { ...defaults().scan, profile: 'p', profiles: [{ id: 'p', name: 'p', width: 1000, height: 500, egg: [0.02, 0.05] as [number, number], panel: b }] };
    expect(scanOptions(scan, { width: 2000, height: 1000 })).toMatchObject({ egg: [40, 50], panel: { x: 200, y: 200, w: 600, h: 400 } });
    expect(scanOptions(scan, { width: 2000, height: 1000 }).manual).toBeUndefined();
  });
  it('reads key presses as shortcuts', () => {
    const k = (code: string, m = {}) => keysOf({ code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...m });
    expect([k('KeyP', { ctrlKey: true, altKey: true }), k('KeyP'), k('KeyP', { shiftKey: true }), k('F8'), k('ControlLeft', { ctrlKey: true })]).toEqual(['Ctrl+Alt+P', null, null, 'F8', null]);
  });
});
