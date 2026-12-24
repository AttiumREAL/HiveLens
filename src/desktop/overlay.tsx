/** The window beside the game. */
import '@fontsource-variable/rubik/wght.css';
import '../styles/app.css';
import './desktop.css';
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Safe } from '../components/Overlays';
import { init, useApp } from '../state/store';
import { OverlayPanel, OverlayTab } from './Checklist';
import { applyLook } from './look';
import { native, on } from './native';
import { getDesktop, initDesktop, setConfig, useDesktop } from './state';

function Overlay() {
  const { settings } = useApp();
  const { config, status, scans, live } = useDesktop();
  const c = config.overlay;
  const [leaving, setLeaving] = useState(false);
  const typing = useRef(false);
  const timer = useRef(0);
  const still = settings.reducedMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;
  useEffect(() => { Object.assign(document.documentElement.dataset, { theme: settings.theme, density: 'compact', motion: settings.reducedMotion ? 'off' : 'on' }); applyLook(document.documentElement, c, { bg: c.bg, accent: c.accent }); }, [c, settings.theme, settings.reducedMotion]);
  useEffect(() => on('moved', (p) => setConfig('overlay', getDesktop().status.expanded ? p : { along: p.along, x: p.x, y: p.y })), []);
  useEffect(() => { if (!c.rememberGoal) setConfig('overlay', { goal: '' }); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once at start
  useEffect(() => { if (c.rememberExpanded && status.attached && c.expanded !== status.expanded) setConfig('overlay', { expanded: status.expanded }); }, [status.expanded]); // eslint-disable-line react-hooks/exhaustive-deps

  /** The game keeps the keyboard, except while a number is being edited here. */
  const edit = (on: boolean) => { if (typing.current === on) return; typing.current = on; if (!on) (document.activeElement as HTMLElement | null)?.blur(); void native.overlay({ typing: on }); };
  useEffect(() => {
    const down = (e: PointerEvent) => { if (typing.current && !(e.target as Element).matches('input')) edit(false); };
    const key = (e: KeyboardEvent) => { if (typing.current && (e.key === 'Enter' || e.key === 'Escape')) setTimeout(() => edit(false)); };
    const blur = () => { if (typing.current) setTimeout(() => { if (!document.hasFocus()) edit(false); }, 120); };
    document.addEventListener('pointerdown', down, true); document.addEventListener('keydown', key); addEventListener('blur', blur);
    return () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('keydown', key); removeEventListener('blur', blur); };
  }, []);

  const expand = () => { clearTimeout(timer.current); setLeaving(false); void native.overlay({ expanded: true }); };
  const collapse = () => { clearTimeout(timer.current); edit(false); setLeaving(true); setTimeout(() => { void native.overlay({ expanded: false }); setLeaving(false); }, still ? 0 : c.speed); };
  const leave = () => { clearTimeout(timer.current); if (c.autoCollapse && !c.pinned && status.expanded) timer.current = window.setTimeout(() => { if (!typing.current) collapse(); }, c.collapseDelay * 1000); };
  return (
    <div className={`oroot${leaving ? ' leaving' : ''}`} onPointerEnter={() => clearTimeout(timer.current)} onPointerLeave={leave}>
      {status.expanded
        ? <OverlayPanel c={c} scans={scans} scanning={status.scanning} live={live} act={{ set: (p) => setConfig('overlay', p), collapse, detach: () => void native.act('attach'), planner: (h) => void native.showPlanner(h), scan: () => void native.act('scan'), edit, drag: () => void native.drag(false), resize: () => void native.drag(true) }} />
        : <OverlayTab c={c} onOpen={expand} onHover={expand} onDrag={() => void native.drag(false)} />}
    </div>
  );
}
void init().then(initDesktop).then(() => createRoot(document.getElementById('root')!).render(<Safe><Overlay /></Safe>));
