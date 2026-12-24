/** The overlay's tab and panel. Also drawn in Settings as the live preview. */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { AppState } from '../types';
import { buildSections, progressOf, rowKey, setHave, sortRows, toggleRow, type Row, type Scope } from '../checklist/model';
import { Bar, Check, I, NumField, Pic } from '../components/base';
import { RawList } from '../components/ChecklistView';
import { db, getItem } from '../data';
import { activePlan } from '../state/actions';
import { update, useApp } from '../state/store';
import { full, pct, percent } from '../utils/format';
import type { DesktopConfig } from './config';
import type { ScanRecord } from './scans';
import type { Live } from './state';

export type OverlayConfig = DesktopConfig['overlay'];
/** '' is the whole plan, 'current' the calculator's item, anything else one goal. */
export function goalScope(s: AppState, goal: string): { scope: Scope; qty: number; title: string } {
  const plan = activePlan(s);
  const g = plan.goals.find((x) => x.id === goal && !x.done);
  if (g) return { scope: { kind: 'goal', plan: plan.id, goal: g.id }, qty: 1, title: `${getItem(g.item).name} ×${full(g.qty)}` };
  if (goal === 'current' || !plan.goals.some((x) => !x.done)) return { scope: { kind: 'quick', item: s.current.item }, qty: s.current.qty, title: `${getItem(s.current.item).name} ×${full(s.current.qty)}` };
  return { scope: { kind: 'combined', plan: plan.id }, qty: 1, title: plan.name };
}
export const ago = (t: number, now = Date.now()) => { const m = Math.floor((now - t) / 60_000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : new Date(t).toLocaleDateString(); };
const overall = (s: AppState, goal: string) => { const g = goalScope(s, goal); return progressOf(buildSections(db, s, g.scope, 'process', g.qty)).overall; };

export function OverlayTab({ c, onOpen, onDrag, onHover }: { c: OverlayConfig; onOpen: () => void; onDrag?: () => void; onHover?: () => void }) {
  const s = useApp();
  const value = useMemo(() => overall(s, c.goal), [s, c.goal]);
  const from = useRef<[number, number] | null>(null);
  const dragged = useRef(false);
  const flat = c.edge === 'top' || c.edge === 'bottom';
  const label = c.label === 'plan' ? 'PLAN' : c.label === 'bss' ? 'BSS' : c.label === 'custom' ? c.custom || 'PLAN' : c.label === 'progress' ? pct(Math.floor(value)) : '';
  return (
    <button type="button" className={`otab ${c.edge}${flat ? ' flat' : ''}${c.comb ? ' comb' : ''}`} style={{ opacity: c.tabOpacity / 100 }} aria-label={`Open the checklist, ${pct(value)} done`} title="Open the checklist. Drag to move."
      onPointerDown={(e) => { from.current = [e.screenX, e.screenY]; dragged.current = false; }} onPointerUp={() => { from.current = null; }}
      onPointerMove={(e) => { if (from.current && !c.lock && !dragged.current && Math.hypot(e.screenX - from.current[0], e.screenY - from.current[1]) > 5) { dragged.current = true; from.current = null; onDrag?.(); } }}
      onPointerEnter={() => { if (c.expandOn === 'hover') onHover?.(); }} onClick={() => { if (!dragged.current) onOpen(); dragged.current = false; }}>
      <img src="/icons/logo.svg" alt="" width={18} height={18} draggable={false} />
      {label && <b>{label}</b>}
      {c.showProgress && <span className="oprog" aria-hidden="true"><span style={flat ? { width: `${value}%` } : { height: `${value}%` }} /></span>}
    </button>
  );
}

function Line({ row, scope, c, onEdit }: { row: Row; scope: Scope; c: OverlayConfig; onEdit: (on: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const item = getItem(row.item);
  const left = row.required - row.have;
  return (
    <li className={`oline${row.done ? ' done' : ''}`}>
      <div className="omain">
        <Check checked={row.done} partial={row.have > 0} label={`${item.name}, ${full(row.have)} of ${full(row.required)}`} onChange={() => update((x) => toggleRow(x, scope, row), 'check entry')} />
        <Pic id={row.item} size={c.iconSize} tip={false} />
        <div className="grow">
          <span className="oname" title={item.name}>{row.role === 'craft' ? <button type="button" className="name" title={`${item.name}: show raw materials`} aria-expanded={open} onClick={() => setOpen(!open)}>{item.name}<I n="right" size={11} /></button> : item.name}</span>
          {!c.compact && <Bar value={percent(row.have, row.required)} label={item.name} />}
        </div>
        <span className="oamount" onPointerDown={(e) => { if ((e.target as Element).matches('input')) onEdit(true); }}><NumField value={row.have} label={`${item.name} collected`} onCommit={(n) => update((x) => setHave(x, scope, row, n), 'edit amount', `have-${rowKey(row)}`)} /><span>/{full(row.required)}</span>{!c.compact && <small>{left > 0 ? `${full(left)} left` : 'Done'}</small>}</span>
      </div>
      {open && <RawList row={row} scope={scope} size={18} />}
    </li>
  );
}

export const LiveDot = ({ live }: { live: Live }) => <i className={`livedot ${live.state}`} title={live.state === 'watching' ? 'Live tracking: reading pickups and honey' : live.state === 'waiting' ? 'Live tracking waits until Roblox is in front' : 'Live tracking is off'} />;

export interface PanelActions { set: (p: Partial<OverlayConfig>) => void; collapse: () => void; detach: () => void; planner: (hash: string) => void; scan: () => void; edit: (on: boolean) => void; drag?: () => void; resize?: () => void }
export function OverlayPanel({ c, scans, scanning, live, act }: { c: OverlayConfig; scans: ScanRecord[]; scanning: boolean; live: Live; act: PanelActions }) {
  const s = useApp();
  const plan = activePlan(s);
  const g = goalScope(s, c.goal);
  const key = JSON.stringify(g.scope);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- key stands for the scope
  const sections = useMemo(() => buildSections(db, s, g.scope, c.view, g.qty), [s, key, g.qty, c.view]);
  const value = useMemo(() => overall(s, c.goal), [s, c.goal]);
  const [tools, setTools] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 60_000); return () => clearInterval(t); }, []);
  const open = plan.goals.filter((x) => !x.done);
  const last = scans[0];
  const shown = sections.map((x) => ({ ...x, rows: sortRows(x.rows, 'recipe', db).filter((r) => !c.missing || !r.done) })).filter((x) => x.rows.length);
  return (
    <div className={`opanel ${c.edge}${c.borders ? '' : ' plain'}${c.shadow ? ' raised' : ''}${c.comb ? ' comb' : ''}${c.compact ? ' tight' : ''}`} style={{ '--ofs': `${c.fontSize}px`, '--or': `${c.radius}px`, '--ospeed': `${c.speed}ms` } as CSSProperties}>
      <header onPointerDown={(e) => { if (!c.lock && e.button === 0 && !(e.target as Element).closest('button, select')) act.drag?.(); }}>
        <button type="button" className="ghost sq" aria-label="Collapse" title="Collapse" onClick={act.collapse}><I n={c.edge === 'left' ? 'left' : 'right'} size={15} /></button>
        <select aria-label="Goal" value={open.some((x) => x.id === c.goal) || c.goal === 'current' ? c.goal : open.length ? '' : 'current'} onChange={(e) => act.set({ goal: e.target.value })}>
          {open.length > 0 && <option value="">{plan.name}: all goals</option>}{open.map((x) => <option key={x.id} value={x.id}>{getItem(x.item).name} ×{full(x.qty)}</option>)}<option value="current">Calculator: {getItem(s.current.item).name} ×{full(s.current.qty)}</option>
        </select>
        <button type="button" className={`ghost sq${tools ? ' on' : ''}`} aria-expanded={tools} aria-label="Options" title="Options" onClick={() => setTools(!tools)}><I n="menu" size={15} /></button>
      </header>
      <div className="ototal"><b>{pct(value)}</b><Bar value={value} label="Overall progress" /></div>
      {tools && <div className="otools">
        <select aria-label="List" value={c.view} onChange={(e) => act.set({ view: e.target.value as OverlayConfig['view'] })}><option value="direct">Materials</option><option value="raw">Raw materials</option><option value="process">Step by step</option></select><button type="button" aria-pressed={c.missing} title="Missing items only" onClick={() => act.set({ missing: !c.missing })}>Missing</button><span className="grow" />
        <button type="button" className={`ghost sq${c.pinned ? ' on' : ''}`} aria-pressed={c.pinned} aria-label="Pin open" title="Pin open: do not collapse by itself" onClick={() => act.set({ pinned: !c.pinned })}><I n="pin" size={14} fill={c.pinned} /></button><button type="button" className="ghost sq" disabled={scanning} aria-label="Update inventory" title="Update materials from your inventory" onClick={act.scan}><I n="scan" size={15} /></button><button type="button" className="ghost sq" aria-label="Open full planner" title="Open full planner" onClick={() => act.planner('')}><I n="max" size={14} /></button><button type="button" className="ghost sq" aria-label="Overlay settings" title="Overlay settings" onClick={() => act.planner('#/settings/overlay')}><I n="gear" size={15} /></button><button type="button" className="ghost sq" aria-label="Remove from Roblox" title="Remove from Roblox" onClick={act.detach}><I n="close" size={15} /></button>
      </div>}
      <div className="olist">{shown.length ? shown.map((x) => <section key={x.id}>{shown.length > 1 && <h3>{x.title.replace(/^Stage \d+: /, '')}</h3>}<ul>{x.rows.map((r) => <Line key={rowKey(r)} row={r} scope={g.scope} c={c} onEdit={act.edit} />)}</ul></section>) : <p className="dim onone">{sections.some((x) => x.rows.length) ? 'Nothing is missing.' : 'This goal needs no materials.'}</p>}</div>
      <footer><LiveDot live={live} /><span>{live.state === 'watching' ? (live.recent.length ? `+${full(live.recent[0].n)} ${getItem(live.recent[0].item).name}` : 'Live') : last && `Scanned ${ago(last.at)}`}</span>{!c.lock && <span className="ogrip" title="Drag to resize" onPointerDown={() => act.resize?.()} />}</footer>
    </div>
  );
}
