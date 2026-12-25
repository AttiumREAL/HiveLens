import { useEffect, useMemo } from 'react';
import type { CalcView } from '../../types';
import { calculate, maxCraftable, recipeFor } from '../../calculator/engine';
import { jobTickets, summarise } from '../../calculator/time';
import { missingLines, optionsOf, withHoney, type Scope } from '../../checklist/model';
import { ChecklistView } from '../../components/ChecklistView';
import { FavButton } from '../../components/ItemDetail';
import { ShareMenu } from '../../components/Share';
import { allPaths, Costs, Jobs, Lines, NameLink, TreeRow, treeKeys } from '../../components/recipe';
import { Bar, Empty, I, More, N, Panel, Pic, PicButton, Qty, Switch, Tabs } from '../../components/base';
import { CATEGORY_LABEL, CURRENCY, db, getItem, locations } from '../../data';
import { addGoal, chooseRecipe, saveCalc, setCurrent, setSettings } from '../../state/actions';
import { useApp } from '../../state/store';
import { openDetail } from '../../state/ui';
import { days, duration, full, pct, percent } from '../../utils/format';

const VIEWS: [CalcView, string][] = [['tree', 'Materials'], ['raw', 'Raw materials'], ['missing', 'Missing'], ['order', 'Crafting order'], ['direct', 'Plain list']];

export function CalculatorPage() {
  const s = useApp();
  const { item, qty, view, expanded } = s.current;
  const it = getItem(item);
  const recipes = db.recipes.get(item) ?? [];
  const recipe = recipeFor(db, item, s);
  const gross = useMemo(() => calculate(db, [{ item, qty }], optionsOf(s)), [s, item, qty]);
  const stock = s.settings.useInventory ? s.inventory : {};
  const net = useMemo(() => calculate(db, [{ item, qty }], optionsOf(s, stock)), [s, item, qty]); // eslint-disable-line react-hooks/exhaustive-deps
  const max = useMemo(() => maxCraftable(db, item, s.inventory, optionsOf(s), (c) => CURRENCY[c].item), [s, item]);
  const time = summarise(gross, s.settings);
  const after = summarise(net, s.settings);
  const toBuy = missingLines(net, stock);
  const missing = withHoney(net.raw, net, stock).filter((l) => l.missing > 0);
  const covered = gross.raw.length ? gross.raw.reduce((t, l) => t + percent(l.required - (missing.find((m) => m.item === l.item)?.missing ?? 0), l.required), 0) / gross.raw.length : 100;
  const paths = allPaths(item, s);
  const scope: Scope = { kind: 'quick', item };
  const place = recipe && locations[recipe.kind === 'blender' ? 'Blender' : recipe.station];
  useEffect(() => { if (location.hash.startsWith('#/calculator')) history.replaceState(null, '', `#/calculator/${item}/${qty}`); }, [item, qty]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).matches('input,textarea,select') || document.querySelector('dialog[open], .drawer')) return;
      if (/^[1-5]$/.test(e.key)) setCurrent({ view: VIEWS[Number(e.key) - 1][0] });
      if (e.key === 'e') setCurrent({ expanded: paths, view: 'tree' });
      if (e.key === 'c') setCurrent({ expanded: [] });
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [paths.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="with-rail">
      <div className="main-col">
        <div className="item-head">
          <span className="hexframe"><PicButton id={item} size={104} /></span>
          <div className="grow">
            <h1>{it.name}</h1>
            <p className="dim">{CATEGORY_LABEL[it.category]}{recipe ? ` · ${recipe.kind === 'blender' ? 'Blender' : recipe.station}` : ''}</p>
            {it.description && <p className="clamp">{it.description}</p>}
            <div className="actions">
              <Qty value={qty} onChange={(n) => setCurrent({ qty: n })} />
              <button type="button" className="primary" onClick={() => addGoal(item, qty)}><I n="plus" />Add to goals</button>
              <ShareMenu scope={scope} qty={qty} />
              <More><button type="button" onClick={() => openDetail(item)}>How to get it</button><button type="button" onClick={() => saveCalc(item, qty)}>Save this calculation</button></More>
              <FavButton id={item} />
            </div>
          </div>
        </div>
        {recipes.length > 1 && <label className="labelled"><span>Recipe</span><select value={recipe?.id} onChange={(e) => chooseRecipe(item, e.target.value)}>{recipes.map((r) => <option key={r.id} value={r.id}>{r.label ?? r.station}</option>)}</select></label>}
        {recipe?.requirement && <p className="hint">Requires {recipe.requirement}.</p>}
        {[...gross.notes, ...(gross.overflow ? ['These amounts are too large to be exact.'] : [])].map((n) => <p className="hint" key={n}>{n}</p>)}
        {!recipe ? <Empty title={`${it.name} has no recipe`}><p>It is collected or bought.</p><button type="button" onClick={() => openDetail(item)}>See how to get it</button></Empty> : (
          <>
            <Tabs label="Calculation view" value={view} onChange={(v) => setCurrent({ view: v })} options={VIEWS} />
            <div className="view">
              {view === 'tree' && <>
                <div className="toolbar"><button type="button" className="small" onClick={() => setCurrent({ expanded: paths })}>Expand all</button><button type="button" className="small" disabled={!expanded.length} onClick={() => setCurrent({ expanded: [] })}>Collapse all</button></div>
                {recipe.ingredients.length ? <ul className="tree root" onKeyDown={treeKeys}>{recipe.ingredients.map((i) => <TreeRow key={i.item} item={i.item} qty={i.qty * Math.ceil(qty / recipe.output)} path={`${item}/${i.item}`} />)}</ul> : <Empty title="No ingredients">Bought outright at {recipe.station}.</Empty>}
              </>}
              {view === 'direct' && (gross.direct.length ? <Lines lines={withHoney(gross.direct, gross)} /> : <Empty title="No ingredients">Bought outright at {recipe.station}.</Empty>)}
              {view === 'raw' && (gross.raw.length ? <><p className="dim">Everything to gather when nothing is crafted yet. Materials you normally find, like Moon Charms, are not broken down. Change that in Materials.</p><Lines lines={withHoney(gross.raw, gross)} /></> : <Empty title="No raw materials" />)}
              {view === 'missing' && <><Switch on={s.settings.useInventory} onChange={(v) => setSettings({ useInventory: v })}>Use my inventory</Switch>{toBuy.length ? <Lines lines={toBuy} show="missing" /> : <Empty title="You have everything">Your inventory covers everything.</Empty>}</>}
              {view === 'order' && <><p className="dim">Craft in this order. {s.settings.useInventory ? 'Items you own are already taken off.' : 'Inventory is not used.'}</p>{net.jobs.length ? <Jobs jobs={net.jobs} /> : <Empty title="Nothing left to craft" />}</>}
            </div>
            <Panel title="Checklist" open={false}><ChecklistView scope={scope} qty={qty} /></Panel>
          </>
        )}
        {(db.usedIn.get(item)?.length ?? 0) > 0 && <Panel title="Used in" open={false}><div className="ings">{db.usedIn.get(item)!.map((r) => <button type="button" key={r.id} data-tip={r.item} onClick={() => openDetail(r.item)}><Pic id={r.item} size={40} tip={false} /><b>{full(r.ingredients.find((i) => i.item === item)!.qty)}</b><small>{getItem(r.item).name}</small></button>)}</div></Panel>}
      </div>
      {recipe && (
        <aside className="rail" aria-label="Summary">
          <Panel title="Raw materials" open={false} side={<span className="dim">{gross.raw.length}</span>}>
            <ul className="mini">{gross.raw.map((l) => { const miss = missing.find((m) => m.item === l.item)?.missing ?? 0; return <li key={l.item}><PicButton id={l.item} size={26} /><NameLink id={l.item} /><span className={miss ? '' : 'good'}>{miss ? <N v={l.required} /> : <><I n="check" size={14} /><N v={l.required} /></>}</span></li>; })}</ul>
          </Panel>
          <Panel title="Inventory" open={false} side={<b>{pct(covered)}</b>}>
            <Bar value={covered} label="Covered by inventory" />
            <p className="dim">{missing.length ? `${missing.length} of ${withHoney(gross.raw, gross).length} still missing` : 'All raw materials covered'}</p>
            <p>You can craft <b>{max.capped ? `${full(max.max)} or more` : full(max.max)}</b> right now.</p>
            {(max.blockers.length > 0 || max.currencyBlockers.length > 0) && <p className="dim">For one more you need {[...max.blockers.map((b) => `${full(b.missing)} ${getItem(b.item).name}`), ...max.currencyBlockers.map((c) => `${full(c.required - BigInt(c.owned))} ${CURRENCY[c.currency].label}`)].slice(0, 4).join(', ')}{max.blockers.length + max.currencyBlockers.length > 4 ? ' and more' : ''}.</p>}
          </Panel>
          <Panel title="Time and cost" open={false} side={time.total > 0 && <span className="dim">{duration(time.total)}</span>}>
            <dl>
              {time.total > 0 && <><dt>Direct crafting</dt><dd>{time.direct ? duration(time.direct) : 'Instant'}</dd><dt>Total Blender time</dt><dd>{duration(time.total)}</dd>{after.total !== time.total && <><dt>After inventory</dt><dd>{duration(after.total)}</dd></>}<dt>Tickets to skip it all</dt><dd>{full(time.tickets)}</dd>{s.settings.tickets > 0 && <><dt>After {full(after.ticketsSpent)} tickets</dt><dd>{duration(after.afterTickets)}</dd></>}<dt>At your pace</dt><dd>{days(after.days)}</dd></>}
              {time.total === 0 && <><dt>Blender time</dt><dd>None</dd></>}
              <dt>Cost</dt><dd>{Object.keys(gross.currencies).length ? <Costs currencies={gross.currencies} minimum={gross.minimum} /> : 'Materials only'}</dd>
            </dl>
            {time.total > 0 && <details className="mini-steps"><summary>Time per item</summary><ul>{gross.jobs.filter((j) => jobTickets(j)).map((j) => <li key={j.item}><span>{getItem(j.item).name} ×{full(j.made)}</span><span>{duration(j.made * 300)}</span></li>)}</ul></details>}
            {time.total > 0 && <small className="dim">The Blender runs one job at a time. Pace assumes {s.settings.offlineVoucher ? 'it runs all day with the Offline Voucher' : `${s.settings.dailyHours} hours of play a day`}, and leaves out time spent gathering.</small>}
          </Panel>
          {place && <Panel title="Where to craft" open={false}><p>{place.where}.</p>{place.unlock && <p className="dim">Unlock: {place.unlock}</p>}</Panel>}
        </aside>
      )}
    </div>
  );
}
