import { describe, expect, it } from 'vitest';
import { db } from '../../src/data';
import pictures from '../../src/data/guide-images.json';
import { COLOURS, DISPUTED, KEEP, ROUTE, VIDEOS, stagesFor, type Stage } from '../../src/guide/content';
import { sanitize } from '../../src/storage/schema';

const art = pictures as Record<string, { file: string; originalUrl: string }>;
const bought = (s: Stage) => s.parts.flatMap((p) => [...(p.buy ?? []), ...(p.pick?.items.map(([i]) => i) ?? [])]);
const steps = (s: Stage) => s.parts.flatMap((p) => p.todo);

describe('guide', () => {
  it('has the same four stages for every hive colour', () => {
    for (const c of COLOURS) expect(stagesFor(c).map((s) => s.name)).toEqual(['New Beginnings', 'Early game', 'Mid game', 'Late game']);
    expect(new Set(COLOURS.map((c) => stagesFor(c)[0])).size).toBe(1);
  });
  it('shows only pictures that are known (the page test loads every file)', () => {
    const used = COLOURS.flatMap((c) => [...ROUTE[c].map((r) => r.pic), ...stagesFor(c).flatMap((s) => [s.pic, ...bought(s), ...(s.skip ?? []).map((k) => k.item), ...steps(s).flatMap((x) => x.pics), ...s.parts.flatMap((p) => p.flow?.columns.flat().map((x) => x.pic) ?? []), ...(s.hive?.groups.flatMap((g) => g.pics) ?? [])])]);
    expect([...new Set(used)].filter((id) => !(db.items.get(id)?.image ?? art[id]?.file))).toEqual([]);
    expect(KEEP.filter(([id]) => !db.items.has(id))).toEqual([]);
    for (const a of Object.values(art)) expect(a.originalUrl).toMatch(/^https:\/\/static\.wikia\.nocookie\.net\/bee-swarm-simulator\//);
  });
  it.each(COLOURS)('%s: sends the player only to things with a known price, never twice, never to something it advises against', (c) => {
    const buy = stagesFor(c).flatMap(bought);
    expect(buy.filter((b) => !db.recipes.get(b)?.length)).toEqual([]);
    expect(buy.filter((b, i) => buy.indexOf(b) !== i)).toEqual([]);
    expect(stagesFor(c).flatMap((s) => s.skip ?? []).filter((k) => buy.includes(k.item)).map((k) => k.item)).toEqual([]);
  });
  it.each(COLOURS)('%s: gives every step in a stage its own name to save ticks under', (c) => {
    for (const s of stagesFor(c)) expect(new Set(steps(s).map((x) => x.id)).size).toBe(steps(s).length);
  });
  it('leads each colour to its own tool, and red and white through level 20 first', () => {
    const all = (c: (typeof COLOURS)[number]) => stagesFor(c).slice(1).flatMap(bought);
    expect(all('blue')).toContain('tide-popper'); expect(all('red')).toContain('dark-scythe'); expect(all('white')).toContain('gummyballer');
    expect(all('red')).not.toContain('tide-popper'); expect(all('blue')).not.toContain('dark-scythe');
    for (const c of ['red', 'white'] as const) expect(stagesFor(c)[2].note).toMatch(/blue until level 20/);
    expect(DISPUTED.length).toBeGreaterThan(0); expect(new Set(VIDEOS.map((v) => v.id)).size).toBe(11);
  });
  it('states numbers that match the recipe data', () => {
    const need = (item: string, part: string) => db.recipes.get(item)![0].ingredients.find((i) => i.item === part)?.qty;
    expect(need('diamond-mask', 'diamond-egg')).toBe(5);
    expect(need('vicious-bee-egg', 'stinger')).toBe(250);
    expect(need('vicious-bee-egg', 'stinger')! + need('cobalt-guard', 'stinger')! + need('crimson-guard', 'stinger')!).toBe(450);
    expect(need('petal-belt', 'star-jelly')).toBe(25);
    expect(need('glitter', 'moon-charm')).toBe(25);
    expect(['red', 'blue', 'white', 'glitched'].map((c) => need('digital-bee', `${c}-drive`))).toEqual([5, 5, 5, 5]);
    const tickets = (id: string) => db.items.get(id)!.purchases.find((p) => p.currency === 'ticket')?.amount;
    expect(tickets('tabby-bee-egg')).toBe(500); expect(tickets('cobalt-bee-egg')).toBe(250); expect(tickets('crimson-bee-egg')).toBe(250); expect(tickets('diamond-egg')).toBe(400);
    expect(['tabby', 'photon', 'festive', 'puppy', 'cobalt', 'crimson'].reduce((n, b) => n + tickets(`${b}-bee-egg`)!, 0)).toBe(2500);
  });
  it('keeps ticks, and starts empty for data saved by older versions', () => {
    expect(sanitize({}).guide).toEqual({ stage: '', colour: 'mixed', done: [] });
    expect(sanitize({ guide: { stage: 'mid', colour: 'red', done: ['mid/star', 'mid/star', 7] } }).guide).toEqual({ stage: 'mid', colour: 'red', done: ['mid/star'] });
    expect(sanitize({ guide: { colour: 'green' } }).guide.colour).toBe('mixed');
  });
});
