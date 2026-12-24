import { expect, it } from 'vitest';
import { BEE } from '../../src/components/art';
import { beeIn, outfitOn } from '../../src/components/outfits';

it('picks the outfit by date, also over the end of the year', () => {
  const on = (m: number, d: number) => outfitOn(new Date(2027, m - 1, d));
  expect([on(11, 30), on(12, 1), on(12, 25), on(12, 28), on(12, 29), on(12, 31), on(1, 1), on(1, 2), on(1, 3)]).toEqual([null, 'christmas', 'christmas', 'christmas', 'newyear', 'newyear', 'newyear', 'newyear', null]);
  expect([on(3, 9), on(3, 10), on(3, 17), on(3, 18), on(10, 16), on(10, 17), on(10, 31), on(11, 1)]).toEqual([null, 'patrick', 'patrick', null, null, 'halloween', 'halloween', null]);
});
it('dresses the bee and keeps both wings and the face', () => {
  expect(beeIn(null)).toBe(BEE);
  const all = (['christmas', 'newyear', 'patrick', 'halloween'] as const).map(beeIn);
  expect(new Set([BEE, ...all]).size).toBe(5);
  for (const b of all) { for (const part of ['wing far', 'wing near', 'class="face"']) expect(b.split(part).length).toBe(2); expect(b.split('<g').length).toBe(b.split('</g>').length); }
  expect(beeIn('halloween')).not.toContain('class="eyes"');
});
