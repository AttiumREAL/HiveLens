import { lazy, Suspense, useMemo, useState } from 'react';
import type { Counts, Item } from '../../types';
import { calculate, maxCraftable } from '../../calculator/engine';
import { summarise } from '../../calculator/time';
import { buildSections, optionsOf, progressOf, sortRows, type Scope } from '../../checklist/model';
import { CheckRow } from '../../components/ChecklistView';
import { FavButton } from '../../components/ItemDetail';
import { Costs, NameLink, RecipeCard } from '../../components/recipe';
import { SearchBox } from '../../components/SearchBox';
import { Bar, Dialog, Empty, HoneyCell, I, More, N, NumField, Pic, PicButton, Qty, Select, Switch, Tabs } from '../../components/base';
import { download } from '../../platform';
import { allItems, CATEGORY_LABEL, CURRENCY, db, FILTERS, getItem, hasRecipe, isCraftable } from '../../data';
import { search } from '../../search/search';
import { activePlan, addGoal, setInventory, setOwned, undoToast } from '../../state/actions';
import { patch, useApp } from '../../state/store';
import { confirm, openDetail, toast } from '../../state/ui';
import { cleanCounts } from '../../storage/schema';
import { duration, full, percent } from '../../utils/format';
import { calcFor, go } from '../route';
import { usePlanResult } from './Plans';

const GameCard = lazy(() => import('../../desktop/GameCard'));

export function Dashboard() {
  const s = useApp();
  const plan = activePlan(s);
  const scope: Scope = { kind: 'combined', plan: plan.id };
  const p = progressOf(buildSections(db, s, scope, 'process'));
  const open = plan.goals.filter((g) => !g.done);
  const rows = buildSections(db, s, scope, 'direct').flatMap((x) => x.rows);
  const things = rows.filter((r) => r.role !== 'final');
  return (
    <div className="narrow">
      {open.length ? (
        <>
          <div className="dash-hero"><HoneyCell value={p.overall} size={132} label={plan.name} /><div className="grow"><h1>{plan.name}</h1><p>{things.filter((r) => r.done).length} of {things.length} materials ready for {open.length === 1 ? `${getItem(open[0].item).name} ×${full(open[0].qty)}` : `${open.length} goals`}</p><div className="actions"><button type="button" className="primary" onClick={() => go('checklist')}>Open checklist</button><button type="button" onClick={() => go('plan')}>Edit goals</button></div></div></div>
          <Suspense><GameCard /></Suspense>
          <h2>Materials</h2>
          {things.length ? <><p className="dim">Click a crafted material to see its raw materials.</p><div className="checklist"><ul>{sortRows(rows, 'recipe', db).map((r) => <CheckRow key={r.item + r.role} row={r} scope={scope} />)}</ul></div></> : <Empty title="No materials needed">Mark the goals complete under Goals.</Empty>}
        </>
      ) : (
        <>
          <div className="dash-hero"><HoneyCell value={0} size={132} label="No plan yet" /><div className="grow"><h1>What are you crafting?</h1><p>Pick an item, choose how many you want, and add it to your goals.</p><SearchBox onPick={(id) => calcFor(id)} placeholder="Try “Gummyballer” or “RJ”" /><div className="actions"><button type="button" onClick={() => go('guide')}><I n="book" size={16} />Not sure? Follow the guide</button></div></div></div>
          <Suspense><GameCard /></Suspense>
          {s.recent.length > 0 && <><h2>Recently viewed</h2><Picks ids={s.recent} /></>}
          <h2>Blender recipes</h2>
          <Picks ids={allItems.filter((i) => db.recipes.get(i.id)?.[0].kind === 'blender').map((i) => i.id)} />
        </>
      )}
    </div>
  );
}
const Picks = ({ ids }: { ids: string[] }) => <div className="pics">{ids.slice(0, 20).map((id) => <button type="button" className="pic-btn" key={id} data-tip={id} aria-label={getItem(id).name} onClick={() => (hasRecipe(id) ? calcFor(id) : openDetail(id))}><Pic id={id} size={38} tip={false} /></button>)}</div>;

function Card({ item }: { item: Item }) {
  const owned = useApp().inventory[item.id];
  return <div className="card"><button type="button" className="card-main" data-tip={item.id} onClick={() => (hasRecipe(item.id) ? calcFor(item.id) : openDetail(item.id))}><Pic id={item.id} size={56} tip={false} /><b>{item.name}</b><small>{item.removed ? 'No longer obtainable' : isCraftable(item.id) ? 'Craftable' : CATEGORY_LABEL[item.category]}{owned ? ` · own ${full(owned)}` : ''}</small></button><FavButton id={item.id} /></div>;
}

export function ItemsPage({ arg }: { arg: string }) {
  const s = useApp();
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'name' | 'category' | 'used'>('category');
  const filter = FILTERS.find((f) => f.id === arg) ?? FILTERS[0];
  const list = useMemo(() => {
    if (q.trim()) return search(q, 500, s.favourites).map((h) => h.item).filter(filter.test);
    const by = { name: (a: Item, b: Item) => a.name.localeCompare(b.name), category: (a: Item, b: Item) => CATEGORY_LABEL[a.category].localeCompare(CATEGORY_LABEL[b.category]) || a.name.localeCompare(b.name), used: (a: Item, b: Item) => (db.usedIn.get(b.id)?.length ?? 0) - (db.usedIn.get(a.id)?.length ?? 0) || a.name.localeCompare(b.name) };
    return allItems.filter(filter.test).sort(by[sort]);
  }, [q, filter, sort, s.favourites]);
  return (
    <>
      <div className="page-head"><h1>{filter.label}</h1><span className="dim">{list.length} items</span></div>
      <div className="toolbar"><input type="search" className="filter" placeholder="Filter by name, category or “uses glue”" aria-label="Filter items" value={q} onChange={(e) => setQ(e.target.value)} />{!q && <Select label="Sort" value={sort} onChange={setSort} options={[['category', 'By category'], ['name', 'By name'], ['used', 'Most used in recipes']]} />}</div>
      <div className="chips" role="group" aria-label="Category">{FILTERS.map((f) => <button type="button" key={f.id} aria-pressed={f === filter} onClick={() => go('items', f.id)}>{f.label}</button>)}</div>
      {list.length ? <div className="grid">{list.map((i) => <Card key={i.id} item={i} />)}</div> : <Empty title="No items match">Clear the filter or pick another category.</Empty>}
    </>
  );
}

export function ListPage({ title, ids, empty, onClear }: { title: string; ids: string[]; empty: string; onClear?: () => void }) {
  return <><div className="page-head"><h1>{title}</h1>{onClear && ids.length > 0 && <button type="button" onClick={onClear}>Clear list</button>}</div>{ids.length ? <div className="grid">{ids.map((id) => <Card key={id} item={getItem(id)} />)}</div> : <Empty title="Nothing here yet">{empty}</Empty>}</>;
}

const parseBulk = (text: string): { counts: Counts; bad: string[] } => {
  const counts: Counts = {};
  const bad: string[] = [];
  for (const line of text.split('\n').map((l) => l.trim()).filter(Boolean)) {
    const m = line.match(/^(?:[-•]\s*)?([\d,]+)\s*[x×]?\s+(.+)$/i) ?? (() => { const r = line.match(/^(.+?)[\s:,=×x]+([\d,]+)$/i); return r && [r[0], r[2], r[1]]; })();
    const name = m?.[2].trim().toLowerCase();
    const item = name && allItems.find((i) => [i.name, i.plural, ...i.aliases].some((n) => n.toLowerCase() === name));
    if (item) counts[item.id] = Number(m![1].replace(/,/g, '')); else bad.push(line);
  }
  return { counts, bad };
};
function BulkDialog({ onClose }: { onClose: () => void }) {
  const inv = useApp().inventory;
  const [text, setText] = useState(Object.entries(inv).map(([k, n]) => `${getItem(k).name}: ${n}`).join('\n'));
  const { counts, bad } = parseBulk(text);
  return (
    <Dialog title="Edit inventory as text" onClose={onClose}>
      <p>One item per line, such as “Royal Jelly: 250” or “250 Royal Jelly”. Items you leave out are set to zero.</p>
      <textarea rows={14} spellCheck={false} aria-label="Inventory text" value={text} onChange={(e) => setText(e.target.value)} />
      {bad.length > 0 && <p className="bad" role="alert">{bad.length} {bad.length === 1 ? 'line is' : 'lines are'} not recognised and will be skipped: {bad.slice(0, 3).join('; ')}</p>}
      <div className="actions end"><button type="button" onClick={onClose}>Cancel</button><button type="button" className="primary" onClick={() => { setInventory(counts, 'edit inventory as text'); undoToast(`Inventory saved with ${Object.keys(counts).length} items`); onClose(); }}>Save {Object.keys(counts).length} items</button></div>
    </Dialog>
  );
}

export function InventoryPage() {
  const s = useApp();
  const plan = activePlan(s);
  const { net, gross } = usePlanResult(plan);
  const [q, setQ] = useState('');
  const [show, setShow] = useState<'owned' | 'needed' | 'missing' | 'materials' | 'all'>(Object.keys(s.inventory).length ? 'owned' : plan.goals.length ? 'needed' : 'materials');
  const [bulk, setBulk] = useState(false);
  const need = useMemo(() => new Map([...gross.raw, ...gross.intermediate].map((l) => [l.item, l.required])), [gross]);
  const missing = useMemo(() => new Set(net.raw.filter((l) => l.missing > 0).map((l) => l.item)), [net]);
  const list = (q.trim() ? search(q, 500).map((h) => h.item) : allItems).filter((i) => (q.trim() ? true : show === 'owned' ? s.inventory[i.id] : show === 'needed' ? need.has(i.id) : show === 'missing' ? missing.has(i.id) : show === 'materials' ? i.role === 'raw' || i.role === 'intermediate' : true));
  const read = async (f: File | undefined) => {
    if (!f) return;
    try {
      if (f.size > 2_000_000) throw new Error('This file is too large.');
      const j = JSON.parse(await f.text()) as { format?: string; inventory?: unknown };
      if (j.format !== 'bss-crafting-planner/inventory') throw new Error('This is not an inventory file.');
      const counts = cleanCounts(j.inventory);
      setInventory(counts, 'import inventory');
      undoToast(`Imported ${Object.keys(counts).length} items`);
    } catch (e) { toast(e instanceof SyntaxError ? 'This file is not valid JSON.' : (e as Error).message, 'bad'); }
  };
  return (
    <>
      <div className="page-head"><h1>Inventory</h1><div className="actions"><a className="btn primary" href="#/scanner"><I n="scan" size={16} />Read from the game</a><More>
        <button type="button" onClick={() => setBulk(true)}>Edit as text</button>
        <button type="button" onClick={async () => { if (await download(JSON.stringify({ format: 'bss-crafting-planner/inventory', version: 1, inventory: s.inventory }, null, 2), 'bss-inventory.json')) toast('Inventory file saved'); }}>Export</button>
        <label className="btn">Import<input type="file" accept=".json,application/json" className="sr" onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ''; }} /></label>
        <button type="button" disabled={!Object.keys(s.inventory).length} onClick={() => confirm({ title: 'Clear your inventory?', body: `All ${Object.keys(s.inventory).length} amounts go back to zero.`, action: 'Clear inventory', run: () => { setInventory({}, 'clear inventory'); undoToast('Inventory cleared'); } })}>Clear</button>
      </More></div></div>
      {!Object.keys(s.inventory).length && <p className="dim">Type in what you own, or let the planner read it from the game.</p>}
      <div className="toolbar"><input type="search" className="filter" placeholder="Find an item" aria-label="Find an item" value={q} onChange={(e) => setQ(e.target.value)} /><Tabs label="Show" value={show} onChange={(v) => { setShow(v); setQ(''); }} options={[['owned', 'Owned'], ['needed', 'Needed for plan'], ['missing', 'Missing'], ['materials', 'Materials'], ['all', 'All items']]} /></div>
      {list.length ? <ul className="inv">{list.map((i) => {
        const own = s.inventory[i.id] ?? 0;
        const req = need.get(i.id);
        const st = req === undefined ? '' : own >= req ? 'good' : own ? 'part' : 'bad';
        return <li key={i.id} className={st}><PicButton id={i.id} /><span className="grow"><NameLink id={i.id} />{req !== undefined && <><small>{own >= req ? <><I n="check" size={12} /> Covers {full(req)}</> : `${full(req - own)} short of ${full(req)}`}</small><Bar value={percent(own, req)} label={i.name} /></>}</span><NumField value={own} label={`${i.name} owned`} onCommit={(n) => setOwned(i.id, n)} /></li>;
      })}</ul> : <Empty title={q ? 'No items match' : show === 'owned' ? 'Your inventory is empty' : 'Nothing to show'}>{!q && show === 'owned' && <button type="button" onClick={() => setShow('materials')}>Show crafting materials</button>}</Empty>}
      {bulk && <BulkDialog onClose={() => setBulk(false)} />}
    </>
  );
}

/** Reverse calculator: what the inventory can already make. */
export function ReversePage() {
  const s = useApp();
  const [near, setNear] = useState(true);
  const rows = useMemo(() => allItems.filter((i) => isCraftable(i.id) && !i.removed).map((i) => {
    const m = maxCraftable(db, i.id, s.inventory, optionsOf(s), (c) => CURRENCY[c].item);
    const one = calculate(db, [{ item: i.id, qty: 1 }], optionsOf(s));
    const net = calculate(db, [{ item: i.id, qty: 1 }], optionsOf(s, { ...s.inventory, [i.id]: 0 }));
    const got = one.raw.length ? one.raw.reduce((t, l) => t + percent(l.required - (net.raw.find((x) => x.item === l.item)?.missing ?? 0), l.required), 0) / one.raw.length : 0;
    return { i, m, got };
  }), [s]);
  const can = rows.filter((r) => r.m.max > 0).sort((a, b) => b.m.max - a.m.max);
  const close = rows.filter((r) => !r.m.max && r.got > 0).sort((a, b) => b.got - a.got).slice(0, 24);
  const line = ({ i, m, got }: (typeof rows)[number]) => <li key={i.id}><PicButton id={i.id} /><span className="grow"><NameLink id={i.id} />{m.max ? <small>{m.blockers[0] ? `Limited by ${getItem(m.blockers[0].item).name}` : m.currencyBlockers[0] ? `Limited by ${CURRENCY[m.currencyBlockers[0].currency].label}` : ''}</small> : <><small>Missing {m.blockers.slice(0, 3).map((b) => `${full(b.missing)} ${getItem(b.item).name}`).join(', ')}{m.blockers.length > 3 ? ` and ${m.blockers.length - 3} more` : ''}</small><Bar value={got} label={`${i.name} materials`} /></>}</span>{m.max > 0 && <strong className="good">×{full(m.max)}</strong>}<button type="button" className="small" onClick={() => calcFor(i.id, Math.max(1, m.max))}>Calculate</button></li>;
  return (
    <div className="narrow">
      <div className="page-head"><h1>What can I craft?</h1></div>
      <p className="dim">Based on your inventory, crafting intermediates when needed. Each line assumes you spend everything on that one item. Honey and other currencies only count if you entered them in your inventory.</p>
      {!Object.keys(s.inventory).length ? <Empty title="Your inventory is empty">Enter what you own first. <button type="button" onClick={() => go('inventory')}>Open inventory</button></Empty> : <>
        <h2>Ready to craft</h2>{can.length ? <ul className="lines">{can.map(line)}</ul> : <Empty title="Nothing yet">You are short on at least one material for every recipe.</Empty>}
        <Switch on={near} onChange={setNear}>Show items you are closest to</Switch>
        {near && close.length > 0 && <ul className="lines">{close.map(line)}</ul>}
      </>}
    </div>
  );
}

export function ComparePage() {
  const s = useApp();
  const [ids, setIds] = useState<string[]>(() => [...new Set([s.current.item, ...s.recent])].filter(hasRecipe).slice(0, 2));
  const [qty, setQty] = useState(1);
  const cols = ids.map((id) => { const r = calculate(db, [{ item: id, qty }], optionsOf(s)); return { id, r, t: summarise(r, s.settings) }; });
  const raws = [...new Set(cols.flatMap((c) => c.r.raw.map((l) => l.item)))];
  return (
    <>
      <div className="page-head"><h1>Compare items</h1><Qty value={qty} onChange={setQty} /></div>
      {ids.length < 4 && <SearchBox placeholder="Add an item to compare (up to 4)" onPick={(id) => { if (ids.includes(id)) toast(`${getItem(id).name} is already here`, 'bad'); else setIds([...ids, id]); }} />}
      {!ids.length ? <Empty title="Nothing to compare">Search for two or more items above.</Empty> : (
        <div className="scroll"><table className="compare">
          <thead><tr><th scope="col">Item</th>{cols.map((c) => <th scope="col" key={c.id}><PicButton id={c.id} size={56} /><NameLink id={c.id} /><button type="button" className="small" onClick={() => setIds(ids.filter((x) => x !== c.id))}>Remove</button></th>)}</tr></thead>
          <tbody>
            <tr><th scope="row">Effect</th>{cols.map((c) => <td key={c.id}>{getItem(c.id).stats?.length ? <ul>{getItem(c.id).stats!.map((x, i) => <li key={i}>{x}</li>)}</ul> : getItem(c.id).description || 'Not listed'}</td>)}</tr>
            <tr><th scope="row">Recipe</th>{cols.map((c) => <td key={c.id}>{db.recipes.get(c.id)?.length ? <RecipeCard recipe={db.recipes.get(c.id)!.find((r) => r.id === s.recipeChoice[c.id]) ?? db.recipes.get(c.id)![0]} qty={qty} /> : 'No recipe'}</td>)}</tr>
            <tr><th scope="row">Cost</th>{cols.map((c) => <td key={c.id}>{Object.keys(c.r.currencies).length ? <Costs currencies={c.r.currencies} minimum={c.r.minimum} /> : 'None'}</td>)}</tr>
            <tr><th scope="row">Blender time</th>{cols.map((c) => <td key={c.id}>{c.t.total ? duration(c.t.total) : 'None'}</td>)}</tr>
            {raws.map((x) => <tr key={x}><th scope="row"><Pic id={x} size={24} /> {getItem(x).name}</th>{cols.map((c) => { const l = c.r.raw.find((y) => y.item === x); return <td key={c.id}>{l ? <N v={l.required} /> : <span className="dim">None</span>}</td>; })}</tr>)}
            <tr><th scope="row" />{cols.map((c) => <td key={c.id}><button type="button" onClick={() => addGoal(c.id, qty)}>Add to goals</button></td>)}</tr>
          </tbody>
        </table></div>
      )}
    </>
  );
}
export const clearRecent = () => patch({ recent: [] });
