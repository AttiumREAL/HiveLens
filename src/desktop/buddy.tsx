/** The bee that opens and closes the menu. What it does always means something: see the title it shows. */
import '@fontsource-variable/rubik/wght.css';
import '../styles/app.css';
import './buddy.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { buildSections, progressOf } from '../checklist/model';
import { Pic } from '../components/base';
import { beeIn, outfitOn } from '../components/outfits';
import { Safe } from '../components/Overlays';
import { db, getItem } from '../data';
import { init, useApp } from '../state/store';
import { full } from '../utils/format';
import { next, key, readingTime, type Facts } from './chatter';
import { native, on } from './native';
import { getDesktop, initDesktop, setConfig, useDesktop } from './state';

const HEX = 'M50 5 89 27.500v45L50 95 11 72.500v-45z';
function Buddy() {
  const s = useApp();
  const { config, live, status, scans } = useDesktop();
  const [open, setOpen] = useState(false);
  const [flap, setFlap] = useState(false);
  const [pop, setPop] = useState<{ item: string; n: number; key: number } | null>(null);
  const [news, setNews] = useState<string | null>(null);
  useEffect(() => on('update-note', setNews), []);
  // HiveLens may run for days, so the date is looked at again now and then.
  const [outfit, setOutfit] = useState(() => outfitOn(new Date()));
  useEffect(() => { const t = setInterval(() => setOutfit(outfitOn(new Date())), 300_000); return () => clearInterval(t); }, []);
  const look = useMemo(() => ({ __html: beeIn(outfit) }), [outfit]);
  const press = useRef<{ x: number; y: number } | null>(null);
  const plan = s.plans.find((p) => p.id === s.activePlan) ?? s.plans[0];
  const goals = plan.goals.filter((g) => !g.done).length;
  const p = useMemo(() => (goals ? progressOf(buildSections(db, s, { kind: 'combined', plan: plan.id }, 'process')).overall : 0), [s, plan.id, goals]);
  // The first day with HiveLens: the age of its data folder or of the oldest scan. It is stored once and then kept.
  useEffect(() => { if (getDesktop().config.buddy.since) return; void native.about().then((a) => { const known = [a?.since, ...getDesktop().scans.map((x) => x.at)].filter((t) => t > 0); setConfig('buddy', { since: Math.min(Date.now(), ...known) }); }); }, []);
  const facts = useRef<Facts | null>(null);
  facts.current = { now: Date.now(), since: config.buddy.since, plan: plan.name, goals, percent: p, scans: scans.length, outfit };
  const { talk, met } = config.buddy;
  const quiet = status.scanning || !config.buddy.on;
  const still = s.settings.reducedMotion;
  const said = useRef<string[]>([]);
  useEffect(() => {
    if (quiet) { void native.quiet(); return; }
    let timer = 0;
    let busy = false;
    let gone = false;
    const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
    const speak = async () => {
      if (busy || !facts.current) return;
      busy = true;
      clearTimeout(timer);
      const t = next({ ...facts.current, now: Date.now() }, said.current);
      said.current = [...said.current, key(t)].slice(-45);
      for (const text of t) { if (gone) return; await native.say(text, still); await wait(readingTime(text)); }
      if (gone) return;
      await native.quiet();
      busy = false;
      later();
    };
    const between = (a: number, b: number) => (a + Math.random() * (b - a)) * 60_000;
    // Until it was clicked once, its first words are "Click me".
    const later = (first = false) => { if (!gone && met && talk !== 'off') timer = window.setTimeout(() => void speak(), first ? 12_000 : talk === 'often' ? between(0.75, 2) : between(4, 8)); };
    later(true);
    const off = on('bee-talk', () => void speak());
    return () => { gone = true; clearTimeout(timer); off(); void native.quiet(); };
  }, [quiet, talk, met, still]);
  useEffect(() => { void native.menuState().then((o) => setOpen(!!o)); return on('menu', (m) => { setOpen(m.open); if (m.open && !getDesktop().config.buddy.met) setConfig('buddy', { met: true }); }); }, []);
  useEffect(() => on('bee-moved', (at) => setConfig('buddy', { ...at, placed: true })), []);
  useEffect(() => on('live', ({ gains = [] }) => { const g = gains.at(-1); if (g) setPop({ item: g.id, n: g.n, key: Date.now() }); }), []);
  useEffect(() => { if (!pop) return; const t = setTimeout(() => setPop(null), 1800); return () => clearTimeout(t); }, [pop]);
  // A short flap now and then. A bee that moves all the time would cost the game frames.
  useEffect(() => { if (s.settings.reducedMotion) return; const t = setInterval(() => { setFlap(true); setTimeout(() => setFlap(false), 900); }, 9000); return () => clearInterval(t); }, [s.settings.reducedMotion]);
  const done = goals > 0 && p >= 100;
  const title = [open ? 'Close the menu' : 'Open the menu', goals > 0 && `${plan.name}: ${Math.floor(p)}% collected`, live.state === 'watching' && 'Counting pickups', news && `HiveLens ${news} is out`, 'Drag to move, right-click for more'].filter(Boolean).join('\n');
  return (
    <>
      <button type="button" className={`bee-button${open ? ' open' : ''}${flap || pop ? ' flap' : ''}${done ? ' complete' : ''}${pop ? ' hop' : ''}`} aria-label={open ? 'Close the menu' : 'Open the menu'} aria-expanded={open} title={title} disabled={status.scanning}
        onPointerDown={(e) => { if (e.button === 0) { press.current = { x: e.screenX, y: e.screenY }; e.currentTarget.setPointerCapture(e.pointerId); } }}
        onPointerMove={(e) => { const a = press.current; if (a && Math.hypot(e.screenX - a.x, e.screenY - a.y) > 4) { press.current = null; void native.buddyDrag(); } }}
        onPointerUp={() => { if (press.current) { press.current = null; void native.toggleMenu(); } }}
        onContextMenu={(e) => { e.preventDefault(); void native.buddyMenu(); }}>
        <svg viewBox="0 0 100 100" aria-hidden="true"><path className="glass-hex" d={HEX} /><path className="track" d={HEX} /><path className="ring" d={HEX} pathLength={100} strokeDasharray={`${goals ? Math.min(100, p) : 100} 100`} /></svg>
        <svg className="beepic" viewBox="0 60 400 220" aria-hidden="true" data-outfit={outfit ?? undefined} dangerouslySetInnerHTML={look} />
        {live.state === 'watching' && <i className="spark" />}
        {news && !pop && <span className="gained stay">New version</span>}
        {pop && <span key={pop.key} className="gained"><Pic id={pop.item} size={20} />+{full(pop.n)}<span className="sr"> {getItem(pop.item).name}</span></span>}
      </button>
      {!config.buddy.met && <span className="words">Click me to open HiveLens</span>}
    </>
  );
}
void init().then(initDesktop).then(() => createRoot(document.getElementById('root')!).render(<Safe><Buddy /></Safe>));
