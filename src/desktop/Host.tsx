/** Everything around the planner page that only exists in the desktop program. */
import './desktop.css';
import { useEffect, useRef, useState } from 'react';
import { Dialog, Empty, I } from '../components/base';
import { getState, useApp } from '../state/store';
import { toast } from '../state/ui';
import { announce, receive, receiveLive, startScan, suggestGuided } from './actions';
import { applyLook } from './look';
import { errorText, native, on, type Win } from './native';
import { getDesktop, setConfig, setDesktop, useDesktop } from './state';
import { Updates } from './Updates';

export function WindowPicker({ onClose, why }: { onClose: () => void; why: 'none' | 'several' | 'choose' }) {
  const [list, setList] = useState<Win[] | null>(null);
  const [all, setAll] = useState(why === 'choose');
  const load = () => { setList(null); void native.windows().then(setList); };
  useEffect(load, []);
  const { apps } = useDesktop().config.overlay;
  const shown = (list ?? []).filter((w) => all || w.roblox);
  const pick = async (w: Win) => { try { await native.attach(w.hwnd); onClose(); } catch (e) { toast(errorText(e), 'bad'); load(); } };
  return (
    <Dialog title={why === 'several' ? 'Which Roblox window?' : 'Attach to a window'} onClose={onClose}>
      {list && !list.some((w) => w.roblox) && <p role="alert">Roblox wasn’t detected. Launch Roblox and try again.</p>}
      {list === null ? <p className="dim">Looking for windows…</p> : shown.length ? <ul className="lines winlist">{shown.map((w) => (
        <li key={w.hwnd}><span className="grow"><b>{w.title}</b><small>{w.exe}{w.width > 0 && `, ${w.width} × ${w.height}`}</small></span>
          {!w.roblox && w.exe && <button type="button" className="small" title="Treat this program as Roblox from now on, for example when the game runs in a remote or virtual computer" onClick={() => { setConfig('overlay', { apps: [...new Set([...apps, w.exe])] }); setTimeout(load, 200); }}>Always treat as Roblox</button>}
          <button type="button" className="small primary" onClick={() => void pick(w)}>Attach</button></li>
      ))}</ul> : <Empty title={all ? 'No windows are open' : 'No Roblox window is open'} />}
      <div className="actions end">{!all && <button type="button" onClick={() => setAll(true)}>Show every window</button>}<button type="button" onClick={load}>Look again</button></div>
      {all && <p className="dim">Use another window if you play in a virtual machine or over a remote connection. The overlay follows the window you choose.</p>}
    </Dialog>
  );
}

export default function Host() {
  const s = useApp();
  const { config, status, choose } = useDesktop();
  const w = config.window;
  // The bee opens, closes and moves the menu, so no title bar is needed.
  const bar = w.borderless && !config.buddy.on;
  const last = useRef(s);
  useEffect(() => {
    const off = [
      on('choose-window', (choose) => setDesktop({ choose })),
      on('goto', (hash) => { location.hash = hash; }),
      on('restore', () => { setConfig('window', { opacity: 100, background: 100, text: 100 }); setConfig('overlay', { opacity: 100, background: 100, text: 100, tabOpacity: 100 }); toast('Windows and clicks are back to normal'); }),
      on('action', (a) => {
        const c = getDesktop().config;
        if (a === 'scan') { if (!getDesktop().status.scanning) void startScan(); if (c.scan.start === 'auto' && !c.scan.autoAllowed) void native.showPlanner(); }
        if (a === 'top') setConfig('window', { alwaysOnTop: !c.window.alwaysOnTop });
        if (a === 'missing') setConfig('overlay', { missing: !c.overlay.missing });
      }),
      on('scan-progress', (progress) => setDesktop({ progress })),
      on('scan-done', receive),
      on('live', receiveLive),
      on('scan-failed', ({ text, cancelled, mode }) => { if (mode === 'auto' && !cancelled) { suggestGuided(text); return; } setDesktop({ progress: null, problem: cancelled ? null : text }); toast(text, cancelled ? 'ok' : 'bad'); if (!cancelled && !document.hasFocus()) void native.notify('Inventory scan stopped', text); }),
      on('target-closed', () => toast('The game window was closed. The overlay is detached.')),
    ];
    // Links to the wiki open in the user's own browser.
    const link = (e: MouseEvent) => { const a = (e.target as Element | null)?.closest?.('a[target=_blank]') as HTMLAnchorElement | null; if (a) { e.preventDefault(); void native.openUrl(a.href).catch((x) => toast(errorText(x), 'bad')); } };
    document.addEventListener('click', link);
    return () => { off.forEach((f) => f()); document.removeEventListener('click', link); };
  }, []);
  // Waits until typing has stopped, so half a number is never announced.
  useEffect(() => { const t = setTimeout(() => { const before = last.current; last.current = getState(); if (before.inventory !== s.inventory) announce(before, s); }, 900); return () => clearTimeout(t); }, [s]);
  useEffect(() => {
    const root = document.documentElement;
    // The theme attribute is set by another component, so wait until it is there.
    const id = requestAnimationFrame(() => applyLook(root, w));
    root.dataset.narrow = w.compact ? 'on' : 'off';
    root.dataset.borderless = bar ? 'on' : 'off';
    root.dataset.bee = w.borderless && config.buddy.on ? 'on' : 'off';
    return () => cancelAnimationFrame(id);
  }, [w, bar, config.buddy.on, s.settings.theme]);
  // Empty parts of the menu and the top row move it.
  useEffect(() => {
    if (!config.buddy.on) return;
    const empty = (e: Event) => { const t = e.target as Element; return !!t.closest('.top, nav.side') && !t.closest('button, a, input, select, summary, li, [role=listbox]'); };
    const down = (e: PointerEvent) => { if (e.button === 0 && empty(e)) void native.window('drag'); };
    const twice = (e: MouseEvent) => { if (empty(e)) void native.window('maximise'); };
    document.addEventListener('pointerdown', down); document.addEventListener('dblclick', twice);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('dblclick', twice); };
  }, [config.buddy.on]);
  return (
    <>
      <div className="bridge" aria-hidden="true" />
      {bar && (
        <div className="titlebar" onPointerDown={(e) => { if (e.button === 0 && !(e.target as Element).closest('button')) void native.window('drag'); }} onDoubleClick={() => void native.window('maximise')}>
          <img src="/icons/logo.svg" alt="" width={18} height={18} /><b>HiveLens</b><span className="grow" />
          <button type="button" className="ghost sq" aria-label="Minimise" onClick={() => void native.window('minimise')}><I n="minus" size={15} /></button><button type="button" className="ghost sq" aria-label="Maximise" onClick={() => void native.window('maximise')}><I n="max" size={13} /></button><button type="button" className="ghost sq" aria-label="Close window" onClick={() => void native.window('close')}><I n="close" size={15} /></button>
        </div>
      )}
      {status.clickThrough && <div className="notice" role="status"><I n="warn" size={16} />Click-through is on. Press {config.shortcuts.click || config.shortcuts.restore || 'the tray icon'} to click again{config.shortcuts.click || config.shortcuts.restore ? ', or use the tray icon' : ' and choose Restore'}.</div>}
      {status.fullscreen && <div className="notice" role="status"><I n="warn" size={16} />A full-screen program hides every overlay. Use windowed, maximised or borderless mode.</div>}
      <Updates />
      {choose && <WindowPicker why={choose} onClose={() => setDesktop({ choose: null })} />}
    </>
  );
}
