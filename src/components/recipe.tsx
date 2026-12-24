import { useState, type ReactNode } from 'react';
import type { CurrencyId, Recipe } from '../types';
import { MAX_QTY, recipeFor, type Job, type Line } from '../calculator/engine';
import { BULK_TICKET_ITEMS, jobSeconds, jobTickets, SECONDS_PER_ITEM } from '../calculator/time';
import { CURRENCY, db, getItem, isCraftable } from '../data';
import { setCurrent, setObtain } from '../state/actions';
import { useApp } from '../state/store';
import { openDetail } from '../state/ui';
import { duration, full, percent } from '../utils/format';
import { Bar, CopyButton, I, N, NumField, Pic, PicButton } from './base';

export const NameLink = ({ id }: { id: string }) => <button type="button" className="name" onClick={() => openDetail(id)}>{getItem(id).name}</button>;

export function Costs({ currencies, minimum = [], times = 1 }: { currencies: Partial<Record<CurrencyId, number | bigint>>; minimum?: CurrencyId[]; times?: number }) {
  const list = (Object.entries(currencies) as [CurrencyId, number | bigint][]).filter(([, q]) => q > 0);
  if (!list.length) return null;
  return <span className="costs">{list.map(([c, q]) => <span key={c} title={CURRENCY[c].label}>{CURRENCY[c].item && <Pic id={CURRENCY[c].item} size={18} />}{minimum.includes(c) && 'at least '}<N v={BigInt(q) * BigInt(times)} /><span className="sr"> {CURRENCY[c].label}</span></span>)}</span>;
}

/** Material rows with required, owned and missing amounts. */
export function Lines({ lines, show = 'required', extra }: { lines: Line[]; show?: 'required' | 'missing'; extra?: (l: Line) => ReactNode }) {
  const inv = useApp().inventory;
  return (
    <ul className="lines">
      {lines.map((l) => {
        const own = show === 'missing' ? l.owned : Math.min(inv[l.item] ?? 0, l.required);
        const state = own >= l.required ? 'good' : own > 0 ? 'part' : '';
        return (
          <li key={l.item}>
            <PicButton id={l.item} />
            <span className="grow"><NameLink id={l.item} />{extra?.(l)}{(own > 0 || show === 'missing') && <><small className={state}>{own >= l.required ? 'Have enough' : `Have ${full(own)} of ${full(l.required)}`}</small><Bar value={percent(own, l.required)} label={`${getItem(l.item).name} owned`} /></>}</span>
            <strong className={show === 'missing' && l.missing ? 'bad' : ''}><N v={l[show]} /></strong>
            <CopyButton text={`${full(l[show])}× ${getItem(l.item).name}`} what={`${getItem(l.item).name} amount`} />
          </li>
        );
      })}
    </ul>
  );
}

export function RecipeCard({ recipe, qty = 1 }: { recipe: Recipe; qty?: number }) {
  const batches = Math.ceil(qty / recipe.output);
  return (
    <div className="recipe">
      <div className="recipe-head"><span>{recipe.kind === 'blender' ? 'Blender recipe' : recipe.kind === 'purchase' ? `Buy at ${recipe.station}` : recipe.station}{recipe.label ? ` · ${recipe.label}` : ''}</span><span className="dim">makes {full(batches * recipe.output)}</span></div>
      <div className="ings">{recipe.ingredients.map((i) => <button type="button" key={i.item} data-tip={i.item} onClick={() => openDetail(i.item)}><Pic id={i.item} size={40} tip={false} /><b>{full(i.qty * batches)}</b><small>{getItem(i.item).name}</small></button>)}</div>
      <Costs currencies={recipe.currencies} times={recipe.scaling?.type === 'square' ? 1 : batches} minimum={recipe.scaling?.type === 'min' ? ['honey'] : []} />
      {recipe.requirement && <small>Requires: {recipe.requirement}</small>}
      {recipe.scaling && <small>{recipe.scaling.note}</small>}
      {recipe.kind === 'blender' && <small>{duration(batches * recipe.output * SECONDS_PER_ITEM)} in the Blender, or {full(Math.ceil((batches * recipe.output) / (BULK_TICKET_ITEMS.has(recipe.item) ? 10 : 1)))} {batches === 1 ? 'ticket' : 'tickets'} to finish at once.</small>}
    </div>
  );
}

/** Every path that can be opened, used by Expand all. */
export function allPaths(item: string, opts: { direct: string[]; recipeChoice: Record<string, string> }, path = item, seen: string[] = []): string[] {
  const r = seen.includes(item) || (seen.length && opts.direct.includes(item)) ? null : recipeFor(db, item, opts);
  return r?.ingredients.length ? [path, ...r.ingredients.flatMap((i) => allPaths(i.item, opts, `${path}/${i.item}`, [...seen, item]))] : [];
}

/**
 * One ingredient that opens into its own recipe. The inspected amount only changes what is shown
 * underneath; the plan keeps using the required amount.
 */
export function TreeRow({ item, qty, path, lead, looking }: { item: string; qty: number; path: string; lead?: ReactNode; looking?: boolean }) {
  const s = useApp();
  const [mode, setMode] = useState<'required' | 'one' | 'custom'>('required');
  const [custom, setCustom] = useState(10);
  const above = path.split('/').slice(0, -1);
  const direct = above.length > 0 && s.direct.includes(item);
  const loop = above.includes(item);
  const recipe = loop ? null : recipeFor(db, item, s);
  const can = !!recipe?.ingredients.length;
  const open = s.current.expanded.includes(path) && can;
  const amount = mode === 'one' ? 1 : mode === 'custom' ? custom : qty;
  const toggle = () => setCurrent({ expanded: open ? s.current.expanded.filter((p) => p !== path) : [...s.current.expanded, path] });
  const batches = recipe ? Math.ceil(amount / recipe.output) : 0;
  const name = getItem(item).name;
  return (
    <li className={open ? 'open' : ''}>
      <div className="trow">
        {can ? <button type="button" className="chev" aria-expanded={open} aria-label={`${open ? 'Close' : 'Open'} ${name} recipe`} onClick={toggle}><I n="right" size={16} /></button> : <span className="chev none" />}
        {lead}
        <PicButton id={item} size={32} />
        <span className="grow"><NameLink id={item} />{direct ? <small>Obtaining directly</small> : loop ? <small className="bad">Loops back to an earlier step</small> : null}</span>
        {can && above.length > 0 && isCraftable(item) && <button type="button" className={`tag ${direct ? '' : 'craft'}`} aria-pressed={!direct} title={direct ? 'Obtained directly. Click to craft it instead.' : 'Crafted. Click to obtain it directly instead.'} onClick={() => setObtain(item, !direct)}>{direct ? 'Obtain' : 'Craft'}</button>}
        <strong className={looking ? 'look' : ''}><N v={qty} /></strong>
      </div>
      {open && recipe && (
        <div className="tbody">
          <div className="inspect">
            <label>Show recipe for <select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}><option value="one">1×</option><option value="required">Required (×{full(qty)})</option><option value="custom">Custom</option></select></label>
            {mode === 'custom' && <NumField value={custom} min={1} max={MAX_QTY} onCommit={setCustom} label={`Amount of ${name} to inspect`} />}
            <span className="dim">{recipe.kind === 'blender' ? `Blender · ${duration(batches * recipe.output * SECONDS_PER_ITEM)}` : recipe.station}</span>
            {recipe.scaling ? null : <Costs currencies={recipe.currencies} times={batches} />}
            {mode !== 'required' && <span className="look">Looking only. Totals still use ×{full(qty)}.</span>}
          </div>
          <ul className="tree">{recipe.ingredients.map((i) => <TreeRow key={i.item} item={i.item} qty={i.qty * batches} path={`${path}/${i.item}`} looking={looking || mode !== 'required'} />)}</ul>
        </div>
      )}
    </li>
  );
}
export function treeKeys(e: React.KeyboardEvent<HTMLElement>) {
  const t = e.target as HTMLElement;
  if (!t.matches('button.chev')) return;
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('button.chev')];
  const i = all.indexOf(t);
  const open = t.getAttribute('aria-expanded') === 'true';
  if (e.key === 'ArrowDown') all[i + 1]?.focus(); else if (e.key === 'ArrowUp') all[i - 1]?.focus();
  else if ((e.key === 'ArrowRight' && !open) || (e.key === 'ArrowLeft' && open)) t.click(); else return;
  e.preventDefault();
}

export function Jobs({ jobs }: { jobs: Job[] }) {
  return (
    <ol className="jobs">
      {jobs.map((j) => (
        <li key={j.item}>
          <PicButton id={j.item} />
          <span className="grow">
            <NameLink id={j.item} />
            <small>{j.recipe.ingredients.length ? `From ${j.recipe.ingredients.map((i) => `${full(i.qty * j.batches)} ${getItem(i.item).name}`).join(', ')}` : `Buy at ${j.recipe.station}`}</small>
            {j.recipe.output > 1 && <small>{full(j.batches)} {j.batches === 1 ? 'batch' : 'batches'} of {full(j.recipe.output)}{j.leftover ? `, ${full(j.leftover)} left over` : ''}</small>}
          </span>
          <span className="right"><strong><N v={j.made} /></strong><small>{jobSeconds(j) ? `${duration(jobSeconds(j))} or ${full(jobTickets(j))} ${jobTickets(j) === 1 ? 'ticket' : 'tickets'}` : `Step ${j.stage}`}</small></span>
        </li>
      ))}
    </ol>
  );
}
