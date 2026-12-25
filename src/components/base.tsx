import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { copyText } from '../platform';
import { CATEGORY_LABEL, db, getItem, hasRecipe } from '../data';
import { MAX_QTY, parseQty } from '../calculator/engine';
import { MAX_COUNT } from '../storage/schema';
import { full, num, pct, type Num } from '../utils/format';
import { useApp } from '../state/store';
import { openDetail, toast } from '../state/ui';

const PATHS = {
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM15.5 15.5 20 20', star: 'm12 3.8 2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8L12 3.8Z', right: 'm9 5 7 7-7 7', down: 'm5 9 7 7 7-7', left: 'm15 5-7 7 7 7',
  close: 'M6 6l12 12M18 6 6 18', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', check: 'm5 12.5 4.5 4.5L19 7.5', share: 'M12 15V4M8 7.5 12 4l4 3.500M5 12v7h14v-7', copy: 'M9 9h11v11H9zM15 9V4H4v11h5', image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-2.500 4 3.500M15.500 9.200h.01',
  undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3', redo: 'm15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3', home: 'm4 11 8-7 8 7v9h-5v-6H9v6H4z', grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', calc: 'M6 3h12v18H6zM9 7h6M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01',
  book: 'M12 6.500C10 5 7 4.500 4 5v13c3-.500 6 0 8 1.500 2-1.500 5-2 8-1.500V5c-3-.500-6 0-8 1.500ZM12 6.500v13', plan: 'M5 4v17M5 5h13l-3 4 3 4H5', list: 'M4 6.500 5.500 8 8 5M4 13.500 5.500 15 8 12M11 7h9M11 14h9M11 20h9M4 20h3', bag: 'M5 8h14l1 13H4zM9 8V6a3 3 0 0 1 6 0v2', cart: 'M3 4h3l2.500 11H18l2.500-8H7M9.500 19.500h.01M17 19.500h.01', clock: 'M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17ZM12 7.500V12l3 2',
  save: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6', gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M18.400 5.600l-2.100 2.100M7.700 16.300l-2.100 2.100', scale: 'M12 4v16M7 20h10M5 7h14M5 7l-2.500 7h5zM19 7l-2.500 7h5z', back: 'M20 12H5M11 6l-6 6 6 6',
  pin: 'M9 4h6l-1 6 3 3H7l3-3zM12 13v7', note: 'M5 4h14v11l-5 5H5zM14 20v-5h5', trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13', drag: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01', out: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6', hammer: 'm13 7 4 4M4 20l9-9M11 5l3-1.500 6 6-1.500 3-2.500-.500-4-4z', menu: 'M4 7h16M4 12h16M4 17h16', warn: 'M12 4 3 20h18zM12 10v4M12 17h.01', reverse: 'M4 8h13l-3-3M20 16H7l3 3', scan: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M7 12h10', folder: 'M4 6h6l2 2h8v11H4z', eye: 'M3 12s3.500-6 9-6 9 6 9 6-3.500 6-9 6-9-6-9-6ZM12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4', max: 'M5 5h14v14H5z', box: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8',
} as const;
export type IconName = keyof typeof PATHS;
export const I = ({ n, size = 18, fill }: { n: IconName; size?: number; fill?: boolean }) => (
  <svg className="i" width={size} height={size} viewBox="0 0 24 24" fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[n]} /></svg>
);

/** Wiki art, or a lettered cell when a picture is missing or fails to load. */
export function Pic({ id, size = 36, tip = true }: { id: string; size?: number; tip?: boolean }) {
  const [bad, setBad] = useState<string | null>(null);
  const item = getItem(id);
  return (
    <span className="pic" style={{ width: size, height: size }} data-tip={tip ? id : undefined}>
      {item.image && bad !== id ? <img src={`/${item.image}`} alt="" width={size} height={size} loading="lazy" draggable={false} onError={() => setBad(id)} /> : <span className="hex pic-none" style={{ fontSize: size * 0.42 }}>{item.name[0]}</span>}
    </span>
  );
}
/** Picture that opens the item's detail panel. */
export const PicButton = ({ id, size = 36 }: { id: string; size?: number }) => (
  <button type="button" className="pic-btn" onClick={() => openDetail(id)} aria-label={`About ${getItem(id).name}`} data-tip={id}><Pic id={id} size={size} tip={false} /></button>
);

/** One tooltip for the whole page, shown for whatever element has data-tip under the pointer or focus. */
export function TooltipLayer() {
  const [at, setAt] = useState<{ id: string; x: number; y: number; below: boolean } | null>(null);
  const s = useApp();
  useEffect(() => {
    let timer = 0;
    const show = (e: Event) => {
      clearTimeout(timer);
      const el = (e.target as Element | null)?.closest?.('[data-tip]');
      if (!el || (e.type === 'focusin' && !el.matches(':focus-visible'))) { setAt(null); return; }
      timer = window.setTimeout(() => {
        const r = el.getBoundingClientRect();
        const below = r.top < 170;
        setAt({ id: el.getAttribute('data-tip')!, x: Math.min(innerWidth - 138, Math.max(138, r.left + r.width / 2)), y: below ? r.bottom + 8 : r.top - 8, below });
      }, 220);
    };
    const hide = () => { clearTimeout(timer); setAt(null); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') hide(); };
    document.addEventListener('pointerover', show); document.addEventListener('focusin', show); document.addEventListener('scroll', hide, true); document.addEventListener('pointerdown', hide); document.addEventListener('keydown', key);
    return () => { clearTimeout(timer); document.removeEventListener('pointerover', show); document.removeEventListener('focusin', show); document.removeEventListener('scroll', hide, true); document.removeEventListener('pointerdown', hide); document.removeEventListener('keydown', key); };
  }, []);
  if (!at) return null;
  const item = getItem(at.id);
  const owned = s.inventory[at.id];
  const r = db.recipes.get(at.id)?.[0];
  return (
    <div className={`tip${at.below ? ' below' : ''}`} role="tooltip" style={{ left: at.x, top: at.y }}>
      <b>{item.name}</b> <span className="dim">{CATEGORY_LABEL[item.category]}</span>
      {item.description && <p>{item.description.length > 150 ? `${item.description.slice(0, 148).trimEnd()}…` : item.description}</p>}
      <p className="dim">{r ? (r.kind === 'blender' ? 'Crafted in the Blender' : `From ${r.station}`) : item.foundAt ? `Found: ${item.foundAt.split(', ').slice(0, 3).join(', ')}` : 'Not craftable'}{owned ? ` · You own ${full(owned)}` : ''}</p>
    </div>
  );
}

export const N = ({ v }: { v: Num }) => { const a = useApp().settings.abbreviate; const t = num(v, a); return <span className="num" title={t !== full(v) ? full(v) : undefined}>{t}</span>; };

export function Bar({ value, label }: { value: number; label: string }) {
  return <span className={`bar${value >= 100 ? ' full' : ''}`} role="progressbar" aria-label={label} aria-valuenow={Math.floor(value)} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${value > 0 ? Math.max(2, value) : 0}%` }} /></span>;
}
/** A cell that fills with honey. */
export function HoneyCell({ value, size = 92, label }: { value: number; size?: number; label: string }) {
  const id = useId();
  const pts = '50,2 93,26 93,74 50,98 7,74 7,26';
  const y = 98 - 0.96 * value;
  return (
    <div className="honeycell" role="img" aria-label={`${label}: ${pct(value)}`} style={{ width: size }}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <clipPath id={id}><polygon points={pts} /></clipPath>
        <polygon points={pts} className="hc-bg" />
        {value > 0 && <path clipPath={`url(#${id})`} className={value >= 100 ? 'hc-full' : 'hc-fill'} d={`M0 ${y} q12 ${value >= 100 ? 0 : -4} 25 0 t25 0 t25 0 t25 0 V100 H0 Z`} />}
        <polygon points={pts} className="hc-line" />
      </svg>
      <b>{pct(value)}</b>
    </div>
  );
}

/** Saves on every valid keystroke, so closing the window never loses a number. */
export function NumField({ value, onCommit, min = 0, max = MAX_COUNT, label, className = '' }: { value: number; onCommit: (n: number) => void; min?: number; max?: number; label: string; className?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const push = (t: string) => {
    if (t.trim() === '') { if (min === 0) onCommit(0); return; }
    const n = min === 0 && Number(t) === 0 ? 0 : parseQty(t, max);
    if (n !== null && n >= min) onCommit(n);
  };
  const step = (d: number) => { const n = Math.min(max, Math.max(min, value + d)); setDraft(null); onCommit(n); };
  return (
    <input
      className={`numfield ${className}`} inputMode="numeric" autoComplete="off" aria-label={label} value={draft ?? full(value)}
      onFocus={(e) => { const v = value ? String(value) : ''; setDraft(v); const el = e.currentTarget; setTimeout(() => { if (el.value === v) el.select(); }); }} onBlur={() => setDraft(null)}
      onChange={(e) => { const t = e.target.value.replace(/[^\d,]/g, ''); setDraft(t); push(t); }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); step((e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1)); }
      }}
    />
  );
}

const PRESETS = [1, 5, 10, 25, 50, 100, 250, 500, 1000];
export function Qty({ value, onChange, label = 'Quantity', presets = true }: { value: number; onChange: (n: number) => void; label?: string; presets?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const set = (n: number) => onChange(Math.min(MAX_QTY, Math.max(1, n)));
  return (
    <div className="qty" ref={box} role="group" aria-label={label}>
      <button type="button" onClick={(e) => set(value - (e.shiftKey ? 10 : 1))} disabled={value <= 1} aria-label="One less" title="Shift-click for 10"><I n="minus" size={15} /></button>
      <NumField value={value} onCommit={set} min={1} max={MAX_QTY} label={label} />
      <button type="button" onClick={(e) => set(value + (e.shiftKey ? 10 : 1))} disabled={value >= MAX_QTY} aria-label="One more" title="Shift-click for 10"><I n="plus" size={15} /></button>
      {presets && (
        <select aria-label="Quantity presets" value={PRESETS.includes(value) ? value : 'custom'} onChange={(e) => { if (e.target.value === 'custom') box.current?.querySelector('input')?.focus(); else set(Number(e.target.value)); }}>
          {PRESETS.map((p) => <option key={p} value={p}>×{full(p)}</option>)}
          <option value="custom">Custom</option>
        </select>
      )}
    </div>
  );
}

export function Check({ checked, partial, onChange, label }: { checked: boolean; partial?: boolean; onChange: () => void; label: string }) {
  return (
    <button type="button" role="checkbox" aria-checked={checked ? true : partial ? 'mixed' : false} aria-label={label} className={`check${checked ? ' on' : partial ? ' part' : ''}`} onClick={onChange}>
      <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path className="cell" d="M12 2.200 20.500 7v10L12 21.800 3.500 17V7z" />{checked ? <path className="mark" d="m8 12.200 2.800 2.800L16 9.500" /> : partial ? <path className="mark" d="M8.500 12h7" /> : null}</svg>
    </button>
  );
}
export const Switch = ({ on, onChange, children, hint }: { on: boolean; onChange: (v: boolean) => void; children: ReactNode; hint?: ReactNode }) => (
  <label className="switch"><input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} /><span className="track" aria-hidden="true" /><span><span>{children}</span>{hint && <small>{hint}</small>}</span></label>
);
export function Select<T extends string>({ value, onChange, options, label, showLabel }: { value: T; onChange: (v: T) => void; options: readonly (readonly [T, string])[]; label: string; showLabel?: boolean }) {
  const s = <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as T)}>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>;
  return showLabel ? <label className="labelled"><span>{label}</span>{s}</label> : s;
}
export function Tabs<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: readonly (readonly [T, string])[]; label: string }) {
  return (
    <div className="tabs" role="tablist" aria-label={label} onKeyDown={(e) => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      const i = (options.findIndex(([v]) => v === value) + d + options.length) % options.length;
      onChange(options[i][0]);
      (e.currentTarget.children[i] as HTMLElement).focus();
    }}>
      {options.map(([v, t]) => <button type="button" key={v} role="tab" aria-selected={v === value} tabIndex={v === value ? 0 : -1} onClick={() => onChange(v)}>{t}</button>)}
    </div>
  );
}
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => <div className="empty"><b>{title}</b>{children && <div>{children}</div>}</div>;

export function Panel({ title, side, children, id, open = true }: { title: string; side?: ReactNode; children: ReactNode; id?: string; open?: boolean }) {
  return <details className="panel" open={open} id={id}><summary><I n="right" size={14} /><h2>{title}</h2>{side && <span className="side">{side}</span>}</summary><div className="panel-body">{children}</div></details>;
}
/** A small menu for actions that are not needed often. */
export function More({ label = 'More', children }: { label?: string; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const close = () => { if (ref.current) ref.current.open = false; };
  useEffect(() => {
    const out = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) close(); };
    document.addEventListener('pointerdown', out);
    return () => document.removeEventListener('pointerdown', out);
  }, []);
  return (
    <details ref={ref} className="menu-wrap more" onKeyDown={(e) => { if (e.key === 'Escape' && ref.current?.open) { e.preventDefault(); e.stopPropagation(); close(); ref.current.querySelector('summary')?.focus(); } }}>
      <summary className="btn">{label}<I n="down" size={13} /></summary>
      <div className="menu" onClick={(e) => { if ((e.target as Element).closest('button, a, .btn')) close(); }}>{children}</div>
    </details>
  );
}
export async function copy(text: string, done: string) { if (await copyText(text)) toast(done); else toast('Copying was blocked by Windows.', 'bad'); }
export const CopyButton = ({ text, what }: { text: string; what: string }) => <button type="button" className="ghost sq" aria-label={`Copy ${what}`} title={`Copy ${what}`} onClick={() => void copy(text, `Copied ${text}`)}><I n="copy" size={15} /></button>;

/** Modal dialog built on the built-in focus trapping. */
export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (d && !d.open) { d.showModal(); d.querySelector<HTMLElement>('[data-focus]')?.focus(); } }, []);
  return (
    <dialog ref={ref} className={wide ? 'wide' : undefined} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog-in"><header><h2>{title}</h2><button type="button" className="ghost sq" aria-label="Close" onClick={onClose}><I n="close" /></button></header>{children}</div>
    </dialog>
  );
}
export const roleOf = (id: string) => (hasRecipe(id) ? 'craft' : 'raw');
