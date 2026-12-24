import { describe, expect, it } from 'vitest';
import { shareModel, filename } from '../../src/sharing/model';
import { shareText, splitDiscord, treeLines, DISCORD_LIMIT } from '../../src/sharing/text';
import { decodePlan, encodePlan, toShared } from '../../src/sharing/plan';
import { search } from '../../src/search/search';
import { defaultState } from '../../src/storage/schema';
import { allItems } from '../../src/data';
import { days, duration, pct, short } from '../../src/utils/format';
import type { AppState } from '../../src/types';

const s = defaultState();
const glue = shareModel(s, { kind: 'quick', item: 'glue' }, 10);
const big: AppState = { ...s, plans: [{ ...s.plans[0], id: 'p', name: 'Everything', goals: allItems.filter((i) => i.role === 'final').map((i, k) => ({ id: `g${k}`, item: i.id, qty: 3, priority: 'normal' })) }] };

describe('text', () => {
  it('emoji format', () => {
    expect(shareText(glue, ['direct', 'raw', 'time'], 'emoji')).toBe(`🐝 Bee Swarm Simulator
Glue ×10

📦 Crafting Requirements
• 100× Royal Jellies
• 500× Gumdrops

🌱 Total Raw Materials
• 100× Royal Jellies
• 1,500× Pineapples
• 1,500× Strawberries
• 1,500× Blueberries

⏱ Direct Crafting Time: 50m
⏱ Total Blender Time: 1d 18h 30m
🎟 Tickets to finish instantly: 60

Generated with HiveLens`);
  });
  it('plain format has no emoji or Markdown', () => {
    const t = shareText(glue, ['direct', 'raw', 'missing', 'tree', 'checklist', 'costs', 'time'], 'plain');
    expect(t).not.toMatch(/\p{Extended_Pictographic}|\*\*|^>|`/mu);
    expect(t).toContain('[ ] Royal Jelly  0 / 100');
  });
  it('Discord format', () => {
    const t = shareText(glue, ['direct', 'tree'], 'discord');
    expect(t).toContain('**📦 Crafting Requirements**\n> 100× Royal Jellies\n> 500× Gumdrops');
    expect(t).toContain('```\nGlue ×10\n├── Royal Jelly ×100\n└── Gumdrops ×500\n    ├── Pineapple ×1,500');
  });
  it('splits long Discord text within the limit without losing lines', () => {
    const text = shareText(shareModel(big, { kind: 'combined', plan: 'p' }), ['direct', 'raw', 'tree', 'checklist'], 'discord');
    const parts = splitDiscord(text);
    expect(parts.length).toBeGreaterThan(5);
    for (const p of parts) { expect(p.length).toBeLessThanOrEqual(DISCORD_LIMIT); expect((p.match(/```/g) ?? []).length % 2).toBe(0); }
    const words = (t: string) => t.replace(/```/g, '').split('\n').map((l) => l.trim()).filter(Boolean);
    expect(words(parts.join('\n'))).toEqual(words(text));
  });
  it('missing list respects the inventory', () => {
    const m = shareModel({ ...s, inventory: { 'royal-jelly': 60, gumdrops: 500 } }, { kind: 'quick', item: 'glue' }, 10);
    expect(shareText(m, ['missing'], 'emoji')).toContain('🔎 Still Missing\n• 40× Royal Jellies\n\nGenerated');
  });
  it('makes safe filenames', () => {
    expect(filename(glue, 'png')).toBe('glue-x10.png');
    expect(filename({ ...glue, title: '../..\\<>:"?' }, 'png')).toBe('crafting-plan.png');
    expect(treeLines(glue.trees[0])[0]).toBe('Glue ×10');
  });
});

describe('plan codes', () => {
  const plan = { ...big.plans[0], checklists: { combined: { entries: { glue: { have: 5 } } } } };
  it('round-trips and gets fresh ids', async () => {
    const r = await decodePlan(await encodePlan(toShared(plan, { progress: true, inventory: false }, { glue: 9 })));
    expect(r.plan.goals.map(({ item, qty }) => [item, qty])).toEqual(plan.goals.map(({ item, qty }) => [item, qty]));
    expect(r.plan.id).not.toBe(plan.id);
    expect(r.plan.checklists.combined.entries.glue.have).toBe(5);
    expect(r.inventory).toBeUndefined();
  });
  it('leaves out inventory and progress unless asked', () => {
    const t = toShared(plan, { progress: false, inventory: false }, { glue: 9 });
    expect(t.inventory).toBeUndefined();
    expect(t.plan.checklists).toEqual({});
    expect(toShared(plan, { progress: false, inventory: true }, { glue: 9 }).inventory).toEqual({ glue: 9 });
  });
  it('rejects bad input with a clear message', async () => {
    const code = await encodePlan(toShared(plan, { progress: false, inventory: false }, {}));
    await expect(decodePlan('')).rejects.toThrow('Paste a plan');
    await expect(decodePlan('hello')).rejects.toThrow('not a plan code');
    await expect(decodePlan('{"a":1}')).rejects.toThrow('not a HiveLens plan');
    await expect(decodePlan(code.slice(0, 60))).rejects.toThrow('incomplete or damaged');
    await expect(decodePlan(JSON.stringify({ format: 'bss-crafting-planner/plan', version: 1, plan: { name: 'x', goals: [{ item: 'nope', qty: 1 }] } }))).rejects.toThrow('None of the items');
    await expect(decodePlan(JSON.stringify({ format: 'bss-crafting-planner/plan', version: 2, plan: {} }))).rejects.toThrow('newer version');
  });
});

describe('search', () => {
  const top = (q: string, n = 1) => search(q).slice(0, n).map((h) => h.item.name);
  it.each([['RJ', 'Royal Jelly'], ['SS', 'Super Smoothie'], ['gummybal', 'Gummyballer'], ['turpintine', 'Turpentine'], ['strawbery', 'Strawberry'], ['PORCELAIN P', 'Porcelain Port-O-Hive'], ['dark syche', 'Dark Scythe'], ['bubble bee man mask', 'B.B.M. Mask'], ['tide', 'Tide Popper'], ['beekeepers mask', "Beekeeper's Mask"]])('%s finds %s', (q, name) => expect(top(q)[0]).toBe(name));
  it('blue and wax return families', () => {
    expect(top('blue', 8)).toContain('Blue Extract');
    expect(top('wax', 6).sort()).toEqual(expect.arrayContaining(['Caustic Wax', 'Hard Wax', 'Soft Wax', 'Swirled Wax']));
  });
  it('lists items made with a material', () => {
    expect(search('uses turpentine').map((h) => h.item.name).sort()).toEqual(['Coconut Belt', 'Gummyballer', 'Heat-Treated Planter', 'Hydroponic Planter', 'The Planter Of Plenty']);
    expect(search('turpentine').some((h) => h.item.name === 'Coconut Belt' && h.via === 'Turpentine')).toBe(true);
  });
  it('matches categories and rejects nonsense', () => {
    expect(search('guards').length).toBeGreaterThanOrEqual(12);
    expect(search('zzzzqq')).toEqual([]);
    expect(search('   ')).toEqual([]);
  });
});

describe('formatting', () => {
  it('durations, abbreviations and percentages', () => {
    expect([300, 5400, 189300, 0].map(duration)).toEqual(['5m', '1h 30m', '2d 4h 35m', '0m']);
    expect([999, 1500, 2_500_000_000_000, 10n ** 21n].map(short)).toEqual(['999', '1.5K', '2.5T', '1,000Qn']);
    expect(pct(99.99)).toBe('99.9%');
    expect(days(null)).toBe('None');
    expect(days(Infinity)).toContain('Never');
  });
});
