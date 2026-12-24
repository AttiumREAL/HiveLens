import { expect, it } from 'vitest';
import { everything, key, next, readingTime, shortDate, stats, type Facts } from '../../src/desktop/chatter';

const since = new Date(2026, 11, 24, 12).getTime();
const f = (x: Partial<Facts> = {}): Facts => ({ now: since + 365 * 86400_000, since, plan: 'My plan', goals: 1, percent: 65.4, scans: 12, outfit: null, ...x });
it('counts the time with HiveLens in days, hours and seconds', () => {
  expect(shortDate(since)).toBe('24/12/26');
  expect(stats(f())[0]).toEqual(['You’ve been using HiveLens since 24/12/26.', 'That is 365 days.', 'Or 8,760 hours.', 'Or 31,536,000 seconds! Not that I’m counting.']);
  expect(stats(f({ now: since + 86400_000 }))[0][1]).toBe('That is 1 day.');
  expect(stats(f({ now: since + 2 * 3600_000 }))[0][1]).toBe('That is 2 hours.');
});
it('says nothing about numbers that are not there', () => {
  expect(stats(f({ since: 0, goals: 0, scans: 1 }))).toEqual([]);
  expect(stats(f({ now: since + 60_000, goals: 0, scans: 0 }))).toEqual([]);
  expect(stats(f({ percent: 65.4 }))[2][0]).toBe('My plan is at 65%.');
  expect(stats(f({ percent: 100 }))[2][0]).toContain('100%');
});
it('does not repeat itself soon and brings up everything', () => {
  const said: string[] = []; const all = new Set<string>();
  let seed = 7; const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 3000; i++) { const t = next(f({ outfit: (['christmas', 'newyear', 'patrick', 'halloween', null] as const)[i % 5] }), said, random); if (t.length > 1 && !stats(f()).some((x) => key(x) === key(t))) expect(said.slice(-1)).not.toContain(key(t)); said.push(key(t)); if (said.length > 45) said.shift(); all.add(key(t)); }
  for (const t of everything) expect(all.has(key(t)), t.join(' ')).toBe(true);
});
it('keeps every bubble short enough to read', () => {
  for (const t of [...everything, ...stats(f())]) { expect(t.length).toBeLessThanOrEqual(4); for (const b of t) { expect(b.length, b).toBeLessThanOrEqual(62); expect(readingTime(b)).toBeGreaterThan(1500); } }
  expect(new Set(everything.map(key)).size).toBe(everything.length);
});
