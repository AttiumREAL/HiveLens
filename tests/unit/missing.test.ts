import { describe, expect, it } from 'vitest';
import { calculate } from '../../src/calculator/engine';
import { buildSections, missingLines, optionsOf } from '../../src/checklist/model';
import { db } from '../../src/data';
import { sanitize } from '../../src/storage/schema';

const item = 'porcelain-port-o-hive';
const inventory = { glitter: 3, 'soft-wax': 3, 'moon-charm': 4, honey: 162_802_283 };
const lines = (s: ReturnType<typeof sanitize>) => missingLines(calculate(db, [{ item, qty: 1 }], optionsOf(s, s.inventory)), s.inventory).map((l) => [l.item, l.owned, l.required]);

describe('missing materials', () => {
  it('says what the shop in the game says, not what the missing item is made of', () => {
    expect(lines(sanitize({ inventory }))).toEqual([['moon-charm', 4, 10], ['honey', 162_802_283, 250_000_000]]);
  });
  it('says the same when the player prefers to craft Moon Charms', () => {
    expect(lines(sanitize({ inventory, directV: 1, direct: [] }))).toEqual([['moon-charm', 4, 10], ['honey', 162_802_283, 250_000_000]]);
  });
  it('is the same list on the checklist', () => {
    const rows = buildSections(db, sanitize({ inventory }), { kind: 'quick', item }, 'missing').flatMap((x) => x.rows.map((r) => r.item));
    expect(rows).toEqual(['moon-charm', 'honey']);
  });
  it('lists nothing once everything is owned, and a goal without a recipe as itself', () => {
    expect(lines(sanitize({ inventory: { ...inventory, 'moon-charm': 10, honey: 250_000_000 } }))).toEqual([]);
    expect(missingLines(calculate(db, [{ item: 'blueberry', qty: 5 }], { inventory: { blueberry: 2 } })).map((l) => [l.item, l.missing])).toEqual([['blueberry', 3]]);
  });
});
describe('found items', () => {
  it('raw materials stop at Moon Charms and Glitter', () => {
    const raw = calculate(db, [{ item, qty: 1 }], optionsOf(sanitize({}))).raw.map((l) => l.item);
    expect(raw).toContain('moon-charm'); expect(raw).toContain('glitter'); expect(raw).not.toContain('magic-bean');
  });
  it('are added once to older data, and stay off when switched off', () => {
    expect(sanitize({ direct: ['glue'] }).direct).toEqual(['moon-charm', 'glitter', 'glue']);
    expect(sanitize({ ...sanitize({}), direct: ['glitter'] }).direct).toEqual(['glitter']);
  });
});
