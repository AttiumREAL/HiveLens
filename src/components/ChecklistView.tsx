import { useMemo, useState } from 'react';
import type { CheckMode, CheckSort } from '../types';
import { recipeFor } from '../calculator/engine';
import { buildSections, editEntry, getChecklist, markCrafted, progressOf, rawRows, resetChecklist, rowKey, setAll, setHave, sortRows, toggleRow, type Row, type Scope } from '../checklist/model';
import { db, getItem } from '../data';
import { setPrefs, undoToast } from '../state/actions';
import { getState, redo, undo, update, useApp, useHistory } from '../state/store';
import { confirm, toast } from '../state/ui';
import { full, pct, percent } from '../utils/format';
import { Bar, Check, Empty, HoneyCell, I, More, N, NumField, PicButton, Select, Switch, Tabs } from './base';
import { NameLink } from './recipe';

/** The three lists most people need. The others are in the options. */
const MAIN_MODES: [CheckMode, string][] = [['direct', 'Materials'], ['raw', 'Raw materials'], ['process', 'Step by step']];
export const MODES: [CheckMode, string][] = [...MAIN_MODES, ['intermediate', 'Crafted materials only'], ['missing', 'Missing only']];
const SORTS: [CheckSort, string][] = [['recipe', 'Recipe order'], ['name', 'Name'], ['quantity', 'Quantity'], ['category', 'Category'], ['completion', 'Completion']];
const STATUS = { done: 'Done', ready: 'Ready', waiting: 'Waiting' } as const;

/** `quiet` leaves the buttons out until there is something to undo. */
export function Undo({ quiet }: { quiet?: boolean }) {
  const h = useHistory();
  if (quiet && !h.undo && !h.redo) return null;
  return <span className="group"><button type="button" className="ghost sq" disabled={!h.undo} aria-label="Undo" title={h.undo ? `Undo: ${h.undo}` : 'Nothing to undo'} onClick={() => undo()}><I n="undo" /></button><button type="button" className="ghost sq" disabled={!h.redo} aria-label="Redo" title={h.redo ? `Redo: ${h.redo}` : 'Nothing to redo'} onClick={() => redo()}><I n="redo" /></button></span>;
}

/** What a crafted material is made of, down to raw materials. */
export function RawList({ row, scope, size = 26 }: { row: Row; scope: Scope; size?: number }) {
  const s = useApp();
  return (
    <ul className="subrows" aria-label={`Raw materials for ${getItem(row.item).name}`}>{rawRows(db, s, scope, row).map((r) => {
      const name = getItem(r.item).name;
      return <li key={r.item} className={r.done ? 'done' : ''}><Check checked={r.done} partial={r.have > 0} label={`${name} for ${getItem(row.item).name}, ${full(r.have)} of ${full(r.required)}`} onChange={() => update((x) => toggleRow(x, scope, r), r.done ? 'uncheck entry' : 'check entry')} /><PicButton id={r.item} size={size} /><span className="grow">{name}</span><span className="amount">{full(r.have)}<span>/ <N v={r.required} /></span></span></li>;
    })}</ul>
  );
}

export function CheckRow({ row, scope }: { row: Row; scope: Scope }) {
  const [noting, setNoting] = useState(false);
  const [open, setOpen] = useState(false);
  const s = useApp();
  const name = getItem(row.item).name;
  const recipe = row.role !== 'raw' ? recipeFor(db, row.item, s) : null;
  const left = row.required - row.have;
  const craftNow = () => {
    const next = markCrafted(db, getState(), scope, row, left);
    if (next) { update(() => next, `craft ${name}`); undoToast(`Crafted ${full(left)} ${left === 1 ? name : getItem(row.item).plural}. Inventory updated.`); return; }
    const need = recipe!.ingredients.map((i) => ({ item: i.item, short: i.qty * Math.ceil(left / recipe!.output) - (getState().inventory[i.item] ?? 0) })).filter((x) => x.short > 0);
    toast(`Inventory is short: ${need.map((x) => `${full(x.short)} ${getItem(x.item).name}`).join(', ')}`, 'bad');
  };
  return (
    <li className={`crow${row.done ? ' done' : ''}${row.pinned ? ' pinned' : ''}`}>
      <Check checked={row.done} partial={row.have > 0} label={`${name}, ${full(row.have)} of ${full(row.required)}`} onChange={() => update((x) => toggleRow(x, scope, row), row.done ? 'uncheck entry' : 'check entry')} />
      <PicButton id={row.item} size={36} />
      <div className="grow">
        {row.role === 'craft' ? <button type="button" className="name fold" aria-expanded={open} title={open ? 'Hide raw materials' : 'Show raw materials'} onClick={() => setOpen(!open)}>{name}<I n="right" size={13} /></button> : <NameLink id={row.item} />}
        <Bar value={percent(row.have, row.required)} label={name} />
        {row.note && !noting && <small className="notetext">{row.note}</small>}
        {noting && <input className="noteinput" autoFocus aria-label={`Note on ${name}`} placeholder="Note" maxLength={500} value={row.note ?? ''} onChange={(e) => update((x) => editEntry(x, scope, row, { note: e.target.value || undefined }), 'edit note', `note-${rowKey(row)}`)} onBlur={() => setNoting(false)} onKeyDown={(e) => { if (e.key === 'Enter') setNoting(false); }} />}
      </div>
      <span className="amount"><NumField value={row.have} label={`${name} collected`} onCommit={(n) => update((x) => setHave(x, scope, row, n), 'edit amount', `have-${rowKey(row)}`)} /><span>/ <N v={row.required} /></span></span>
        <span className="rowtools">
          {recipe && !row.done && <button type="button" className="small" title="Takes the ingredients from your inventory and adds the finished items" onClick={craftNow}><I n="hammer" size={14} />Mark crafted</button>}
          <button type="button" className={`ghost sq${row.note ? ' on' : ''}`} aria-label={`Note on ${name}`} title="Note" onClick={() => setNoting(!noting)}><I n="note" size={15} /></button>
          <button type="button" className={`ghost sq${row.pinned ? ' on' : ''}`} aria-pressed={!!row.pinned} aria-label={`Pin ${name}`} title="Pin to top" onClick={() => update((x) => editEntry(x, scope, row, { pinned: !row.pinned || undefined }), 'pin entry')}><I n="pin" size={15} fill={row.pinned} /></button>
        </span>
      {open && <RawList row={row} scope={scope} />}
    </li>
  );
}

/** The materials alone, with their dropdowns. */
export function MaterialList({ scope }: { scope: Scope }) {
  const s = useApp();
  return <div className="checklist"><ul>{buildSections(db, s, scope, 'direct').flatMap((x) => x.rows).filter((r) => r.role !== 'final').map((r) => <CheckRow key={rowKey(r)} row={r} scope={scope} />)}</ul></div>;
}

export function ChecklistView({ scope, qty = 1 }: { scope: Scope; qty?: number }) {
  const s = useApp();
  const p = s.prefs;
  const mode = p.mode;
  const key = JSON.stringify(scope);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- key stands for scope
  const sections = useMemo(() => buildSections(db, s, scope, mode, qty), [s, key, mode, qty]);
  const process = useMemo(() => progressOf(buildSections(db, s, scope, 'process', qty)), [s, key, qty]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = sections.flatMap((x) => x.rows);
  const touched = Object.values(getChecklist(s, scope).entries).some((e) => e.have > 0);
  const fold = (id: string) => setPrefs({ collapsedStages: p.collapsedStages.includes(id) ? p.collapsedStages.filter((x) => x !== id) : [...p.collapsedStages, id] });
  const checkAll = <button type="button" className="small" disabled={!rows.some((r) => !r.done)} onClick={() => { update((x) => setAll(x, scope, rows, true), 'check all'); undoToast('All entries checked'); }}>Check all</button>;
  const uncheckAll = <button type="button" className="small" disabled={!rows.some((r) => r.done)} onClick={() => { update((x) => setAll(x, scope, rows, false), 'uncheck all'); undoToast('All entries unchecked'); }}>Uncheck all</button>;
  return (
    <div className="checklist">
        <div className="progress">
          <HoneyCell value={process.overall} label="Overall progress" />
          <div className="grow">
            <div className="stat"><span>Resources collected</span><b>{pct(process.collected)}</b><Bar value={process.collected} label="Resources collected" /></div>
            <div className="stat"><span>Crafting done</span><b>{pct(process.crafted)}</b><Bar value={process.crafted} label="Crafting done" /></div>
            <p>{rows.filter((r) => r.done).length} of {rows.length} on this list done</p>
          </div>
        </div>
      <div className="toolbar">
        <Tabs label="Checklist view" value={mode} onChange={(m) => setPrefs({ mode: m })} options={MAIN_MODES} />
        <span className="grow" />
          <More label="Options">
            <Select showLabel label="Checklist shows" value={mode} onChange={(m) => setPrefs({ mode: m })} options={MODES} />
            <Select showLabel label="Sort by" value={p.sort} onChange={(x) => setPrefs({ sort: x })} options={SORTS} />
            <Switch on={p.hideDone} onChange={(v) => setPrefs({ hideDone: v })}>Hide completed entries</Switch><Switch on={p.collapseDone} onChange={(v) => setPrefs({ collapseDone: v })}>Collapse completed stages</Switch>
            <hr />{checkAll}{uncheckAll}
            <button type="button" className="small" disabled={!touched} onClick={() => confirm({ title: 'Reset this checklist?', body: `Collected amounts go back to zero. Notes and pins stay.${s.settings.syncChecklist ? ' Your inventory is not changed.' : ''}`, action: 'Reset checklist', run: () => { update((x) => resetChecklist(x, scope), 'reset checklist'); undoToast('Checklist reset'); } })}>Reset</button>
            <small className="dim">{s.settings.syncChecklist ? 'Counts come from your inventory.' : 'Counts are separate from your inventory.'}</small>
          </More>
      </div>
      {!rows.length && <Empty title={mode === 'missing' ? 'Nothing is missing' : mode === 'intermediate' ? 'No intermediate crafts' : 'Nothing to collect'}>{mode === 'missing' ? 'Every entry on this checklist is complete.' : 'This selection needs no materials of this kind.'}</Empty>}
      {sections.map((sec) => {
        const list = sortRows(sec.rows, p.sort, db).filter((r) => !p.hideDone || !r.done);
        const done = sec.rows.filter((r) => r.done).length;
        const closed = p.collapsedStages.includes(sec.id) || (p.collapseDone && sec.status === 'done');
        return (
          <section key={sec.id} className={`stage ${sec.status}`}>
            <button type="button" className="stage-head" aria-expanded={!closed} onClick={() => fold(sec.id)}><I n="right" size={14} /><h3>{sec.title}</h3><span className={`tag ${sec.status === 'done' ? 'good' : sec.status === 'ready' ? 'craft' : ''}`}>{STATUS[sec.status]}</span><span className="dim">{done}/{sec.rows.length}</span></button>
            {!closed && <ul>{list.map((r) => <CheckRow key={rowKey(r)} row={r} scope={scope} />)}{!list.length && <li className="dim pad">All {sec.rows.length} completed entries are hidden.</li>}</ul>}
          </section>
        );
      })}
    </div>
  );
}
