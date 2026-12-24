/** Opens the menu out of the bee, shows the loading screen, and folds the menu back again. */
import { native, on } from '../desktop/native';
import { getState } from '../state/store';

const el = (id: string) => document.getElementById(id)!;
const html = document.documentElement;
const still = () => getState().settings.reducedMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** The first opening shows the name for a moment, later ones go straight to the menu. */
const INTRO = 1000;

let run = 0;
let fresh = true;
let loaded: () => void;
const ready = new Promise<void>((ok) => { loaded = ok; });
type Spot = { x: number; y: number };
const middle = (): Spot => ({ x: innerWidth / 2, y: innerHeight * 0.42 });

/** Grows or shrinks a part as a circle around a point, which may lie outside the window. */
function circle(id: string, at: Spot, grow: boolean, ms: number, delay = 0) {
  const e = el(id);
  const y = at.y - e.getBoundingClientRect().top;
  const far = Math.hypot(Math.max(Math.abs(at.x), Math.abs(innerWidth - at.x)), Math.max(Math.abs(at.y), Math.abs(innerHeight - at.y)));
  // Starts where the window begins, so no time is lost when the bee is far away.
  const near = Math.hypot(Math.max(0, -at.x, at.x - innerWidth), Math.max(0, -at.y, at.y - innerHeight));
  const c = (r: number) => ({ clipPath: `circle(${r}px at ${at.x}px ${y}px)` });
  const a = e.animate(grow ? [c(near), c(far)] : [c(far), c(near)], { duration: ms, delay, easing: grow ? 'cubic-bezier(.3,.1,.2,1)' : 'cubic-bezier(.6,0,.8,.4)', fill: 'both' });
  // A window that Windows does not draw stops its animations, so time decides when it is over.
  return Promise.race([a.finished.catch(() => undefined), wait(ms + delay + 120)]);
}
const settle = () => { for (const id of ['root', 'splash', 'honey']) el(id).getAnimations().forEach((a) => a.cancel()); };
const show = () => { settle(); html.classList.remove('folded', 'staging'); if (fresh) { fresh = false; el('splash').hidden = true; el('splash').style.display = 'none'; } };

async function open(from: Spot) {
  const id = ++run;
  settle();
  if (still()) { await ready; if (id === run) show(); return; }
  html.classList.add('staging');
  html.classList.remove('folded');
  if (fresh) {
    let skip = () => {};
    const click = new Promise<void>((ok) => { skip = ok; });
    addEventListener('pointerdown', skip, { once: true });
    el('root').style.visibility = 'hidden';
    void circle('honey', from, true, 420);
    await circle('splash', from, true, 460, 130);
    await Promise.all([ready, Promise.race([wait(INTRO), click])]);
    removeEventListener('pointerdown', skip);
    el('root').style.visibility = '';
    if (id !== run) return;
    await circle('root', middle(), true, 480);
  } else {
    void circle('honey', from, true, 340);
    await circle('root', from, true, 400, 90);
  }
  if (id === run) show();
}
async function fold(to: Spot) {
  const id = ++run;
  if (!still()) {
    if (fresh) show();
    settle();
    html.classList.add('staging');
    void circle('root', to, false, 260);
    await circle('honey', to, false, 260, 80);
  }
  if (id !== run) return;
  html.classList.remove('staging');
  html.classList.add('folded');
  settle();
  await native.hideMenu();
}
on('menu', (m) => { if (m.side) html.dataset.dock = m.side; else delete html.dataset.dock; if (m.y !== null) html.style.setProperty('--dock', `${m.y}px`); const at = { x: m.x ?? 60, y: m.y ?? 60 }; void (m.open ? open(at) : fold(at)); });
// Whatever brings the window up, it must never stay empty.
addEventListener('focus', () => setTimeout(() => { if (html.classList.contains('folded') && document.hasFocus()) { ++run; if (fresh) void ready.then(show); else show(); } }, 500));

/** Called when the menu has been drawn. */
export async function start() {
  loaded();
  if (run) return;
  const open = await native.menuState();
  if (run) return;
  if (open === false) html.classList.add('folded');
  else { const id = ++run; if (!still()) { html.classList.add('staging'); await circle('root', middle(), true, 480); } if (id === run) show(); }
}
