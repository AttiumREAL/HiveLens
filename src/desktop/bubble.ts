/** The speech bubble above the bee. Its window lets every click through and is hidden while the bee is quiet. */
import '@fontsource/source-sans-3/latin-700.css';
import './bubble.css';
import { FACE } from './chatter';
import { native, on, type Say } from './native';

const b = document.getElementById('bubble')!;
/** Drawn after the bees' own happy bubble in the game. */
const SMILE = '<svg viewBox="0 0 74 50" aria-hidden="true"><path d="M23 6V18M51 6V18" stroke="#16181c" stroke-width="9" stroke-linecap="round"/><path d="M20 9l5-3M48 9l5-3" stroke="#fff" stroke-width="2.500"/><path d="M28 31 37 40 46 31" fill="none" stroke="#16181c" stroke-width="5.500" stroke-linecap="round" stroke-linejoin="round"/><rect x="5" y="25" width="13" height="6" rx="3" fill="#f7a9a4"/><rect x="56" y="25" width="13" height="6" rx="3" fill="#f7a9a4"/></svg>';
function show(s: Say | null) {
  if (!s) { b.classList.add('bye'); return; }
  document.documentElement.classList.toggle('below', s.below);
  document.documentElement.classList.toggle('still', s.still || matchMedia('(prefers-reduced-motion: reduce)').matches);
  b.classList.remove('bye');
  b.hidden = false;
  if (s.text === FACE) b.innerHTML = SMILE; else b.textContent = s.text;
  // The bubble sits above the bee's middle as far as the window allows, and its tail always points at the bee.
  b.style.marginLeft = '0';
  const room = innerWidth - 12;
  const w = b.offsetWidth;
  const left = Math.max(0, Math.min(room - w, s.tail - 6 - w / 2));
  b.style.marginLeft = `${left}px`;
  b.style.setProperty('--tail', `${Math.max(20, Math.min(w - 20, s.tail - 6 - left))}px`);
  if (!s.moved) { b.style.animation = 'none'; void b.offsetWidth; b.style.animation = ''; }
}
on('say', show);
// The window is made for the first words, which were said before this page was ready.
void document.fonts.load('700 17px "Source Sans 3"').catch(() => undefined).then(() => native.said());
