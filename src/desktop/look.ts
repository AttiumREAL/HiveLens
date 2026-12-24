import type { Look } from './config';

const NAMES = ['--bg', '--side', '--card', '--card2', '--comb'] as const;
const rgb = (hex: string) => { const h = hex.replace('#', ''); const f = h.length === 3 ? [...h].map((c) => c + c).join('') : h; return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16)); };
const mix = (a: string, b: string, t: number) => `#${rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
const light = (hex: string) => { const [r, g, b] = rgb(hex); return r * 0.3 + g * 0.59 + b * 0.11 > 140; };

/**
 * Makes backgrounds see-through while text and pictures stay solid.
 * Pop-ups such as menus and dialogs keep solid colours, see desktop.css.
 */
export function applyLook(el: HTMLElement, look: Look, own: { bg?: string; accent?: string } = {}) {
  for (const n of [...NAMES, '--line', '--text', '--dim', '--gold', '--part', '--on-gold']) el.style.removeProperty(n);
  const css = getComputedStyle(el);
  const base = Object.fromEntries([...NAMES, '--line', '--text', '--dim'].map((n) => [n, css.getPropertyValue(n).trim()]));
  if (own.bg) {
    const to = light(own.bg) ? '#000000' : '#ffffff';
    Object.assign(base, { '--bg': own.bg, '--side': own.bg, '--comb': mix(own.bg, to, 0.03), '--card': mix(own.bg, to, 0.06), '--card2': mix(own.bg, to, 0.12), '--line': mix(own.bg, to, 0.24), '--text': light(own.bg) ? '#1d1c18' : '#f6f4ea', '--dim': light(own.bg) ? '#55524a' : '#b3b8ae' });
  }
  const set = (n: string, hex: string, percent: number) => el.style.setProperty(n, percent >= 100 ? hex : `rgb(${rgb(hex).join(' ')} / ${percent}%)`);
  for (const n of NAMES) { el.style.setProperty(`${n}-solid`, base[n]); set(n, base[n], look.background); }
  set('--line', base['--line'], look.border);
  set('--text', base['--text'], look.text);
  set('--dim', base['--dim'], look.text);
  if (own.accent) { el.style.setProperty('--gold', own.accent); el.style.setProperty('--part', own.accent); el.style.setProperty('--on-gold', light(own.accent) ? '#1f1700' : '#ffffff'); }
  el.style.opacity = String(look.opacity / 100);
  // Text on a see-through background needs an outline to stay readable on any scene.
  el.dataset.glass = look.background < 60 ? 'on' : 'off';
}
