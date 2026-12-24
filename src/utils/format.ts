export type Num = number | bigint;
const UNITS: [bigint, string][] = [[10n ** 18n, 'Qn'], [10n ** 15n, 'Qd'], [10n ** 12n, 'T'], [10n ** 9n, 'B'], [10n ** 6n, 'M'], [10n ** 3n, 'K']];

export const full = (n: Num) => n.toLocaleString('en-US');
export function short(n: Num): string {
  const b = BigInt(typeof n === 'number' ? Math.floor(n) : n);
  for (const [size, unit] of UNITS) {
    if (b < size) continue;
    const hundredths = (b * 100n) / size;
    return `${(Number(hundredths) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}${unit}`;
  }
  return full(b);
}
export const num = (n: Num, abbreviate = false) => (abbreviate && n >= 10_000 ? short(n) : full(n));

export function duration(seconds: number): string {
  if (!Number.isFinite(seconds)) return 'never';
  const m = Math.round(seconds / 60);
  if (m <= 0) return seconds > 0 ? '<1m' : '0m';
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  const parts = [d && `${full(d)}d`, h && `${h}h`, m % 60 && `${m % 60}m`].filter(Boolean);
  return parts.join(' ');
}
export function days(d: number | null): string {
  if (d === null) return 'None';
  if (!Number.isFinite(d)) return 'Never at 0 hours a day';
  if (d < 1) return 'Under a day';
  return `About ${d < 10 ? Math.round(d * 10) / 10 : full(Math.round(d))} ${d >= 0.95 && d < 1.05 ? 'day' : 'days'}`;
}
export const percent = (part: number, whole: number) => (whole <= 0 ? 100 : Math.min(100, (part / whole) * 100));
/** Never rounds an unfinished amount up to 100. */
export const pct = (p: number) => `${p >= 100 ? 100 : Math.min(99.9, Math.floor(p * 10) / 10)}%`;
