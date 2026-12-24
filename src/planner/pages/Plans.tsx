import { useMemo, useRef, useState } from 'react';
import type { Goal, Plan, Priority } from '../../types';
import { calculate, MAX_QTY, type Line, type Result } from '../../calculator/engine';
import { summarise } from '../../calculator/time';
import { buildSections, optionsOf, progressOf, remainingWants, withHoney, type Scope } from '../../checklist/model';
import { ChecklistView, MaterialList } from '../../components/ChecklistView';
import { ShareMenu } from '../../components/Share';
import { Costs, Jobs, Lines, NameLink } from '../../components/recipe';
import { SearchBox } from '../../components/SearchBox';
import { Bar, copy, CopyButton, Dialog, Empty, HoneyCell, I, More, N, NumField, Panel, Pic, PicButton, Select, Tabs } from '../../components/base';
import { CURRENCY, db, getItem } from '../../data';
import { activePlan, addGoal, archivePlan, createPlan, deletePlan, duplicatePlan, editGoal, editPlan, removeCalc, removeGoal } from '../../state/actions';
import { patch, useApp } from '../../state/store';
import { confirm, setUi } from '../../state/ui';
import { days, duration, full, pct } from '../../utils/format';
import { calcFor, go } from '../route';

const PRIORITY: [Priority, string][] = [['high', 'High priority'], ['normal', 'Normal priority'], ['low', 'Low priority']];

/** What is still to do for a plan, after inventory if the user wants that. */
export function usePlanResult(plan: Plan): { gross: Result; net: Result } {
  const s = useApp();
  return useMemo(() => ({
    gross: calculate(db, plan.goals.filter((g) => !g.done), optionsOf(s)),
    net: calculate(db, remainingWants(plan), optionsOf(s, s.settings.useInventory ? s.inventory : {})),
  }), [s, plan]);
}

export function PlanPicker() {
  const s = useApp();
  const [naming, setNaming] = useState<'new' | 'rename' | null>(null);
  const plan = activePlan(s);
  return (
    <div className="actions">
      {s.plans.filter((p) => !p.archived).length > 1 && <PlanPickerSmall />}
      <More><button type="button" onClick={() => setNaming('rename')}>Rename</button><button type="button" onClick={() => setNaming('new')}>New plan</button><button type="button" onClick={() => go('saved')}>All plans</button></More>
      {naming && <NameDialog title={naming === 'new' ? 'New plan' : 'Rename plan'} initial={naming === 'new' ? '' : plan.name} action={naming === 'new' ? 'Create plan' : 'Rename plan'} onClose={() => setNaming(null)} onDone={(n) => (naming === 'new' ? createPlan(n) : editPlan(plan.id, (p) => ({ ...p, name: n }), 'rename plan'))} />}
    </div>
  );
}
export function NameDialog({ title, initial, action, onDone, onClose }: { title: string; initial: string; action: string; onDone: (n: string) => void; onClose: () => void }) {
  const [name, setName] = useState(initial);
  return <Dialog title={title} onClose={onClose}><form onSubmit={(e) => { e.preventDefault(); if (name.trim()) { onDone(name.trim()); onClose(); } }}><label className="labelled col"><span>Name</span><input data-focus maxLength={80} value={name} onChange={(e) => setName(e.target.value)} onFocus={(e) => e.target.select()} /></label><div className="actions end"><button type="button" onClick={onClose}>Cancel</button><button type="submit" className="primary" disabled={!name.trim()}>{action}</button></div></form></Dialog>;
}

function GoalRow({ plan, goal, index, drag }: { plan: Plan; goal: Goal; index: number; drag: { from: React.RefObject<string | null>; over: string | null; setOver: (id: string | null) => void } }) {
  const s = useApp();
  const [open, setOpen] = useState(false);
  const p = progressOf(buildSections(db, s, { kind: 'goal', plan: plan.id, goal: goal.id }, 'process'));
  const move = (to: number) => editPlan(plan.id, (x) => { const g = [...x.goals]; const i = g.findIndex((y) => y.id === goal.id); const [it] = g.splice(i, 1); g.splice(Math.max(0, Math.min(g.length, to)), 0, it); return { ...x, goals: g }; }, 'reorder goals');
  const name = goal.name || getItem(goal.item).name;
  return (
    <li
      className={`goal${goal.done ? ' done' : ''}${drag.over === goal.id ? ' over' : ''}`} data-goal={goal.id}
      onDragOver={(e) => { if (drag.from.current) { e.preventDefault(); drag.setOver(goal.id); } }}
      onDrop={(e) => { e.preventDefault(); const from = drag.from.current; drag.setOver(null); drag.from.current = null; if (!from || from === goal.id) return; editPlan(plan.id, (x) => { const g = [...x.goals]; const i = g.findIndex((y) => y.id === from); const to = g.findIndex((y) => y.id === goal.id); const [it] = g.splice(i, 1); g.splice(to, 0, it); return { ...x, goals: g }; }, 'reorder goals'); }}
    >
      <div className="goal-main">
        <button type="button" className="ghost sq handle" draggable aria-label={`Move ${name}. Use the up and down arrow keys.`} title="Drag, or use the arrow keys" onDragStart={(e) => { drag.from.current = goal.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', goal.id); const li = e.currentTarget.closest('li'); if (li) e.dataTransfer.setDragImage(li, 12, 24); }} onDragEnd={() => { drag.from.current = null; drag.setOver(null); }} onKeyDown={(e) => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); move(index + (e.key === 'ArrowUp' ? -1 : 1)); } }}><I n="drag" /></button>
        <PicButton id={goal.item} size={48} />
        <div className="grow"><button type="button" className="name" onClick={() => calcFor(goal.item, goal.qty)}>{name}</button>{goal.name && <small>{getItem(goal.item).name}</small>}<Bar value={goal.done ? 100 : p.overall} label={`${name} progress`} /><small>{goal.done ? 'Completed' : `${pct(p.overall)}${goal.priority === 'normal' ? '' : ` · ${goal.priority === 'high' ? 'High' : 'Low'} priority`}`}</small></div>
        <NumField value={goal.qty} min={1} max={MAX_QTY} label={`${name} quantity`} onCommit={(qty) => editGoal(plan.id, goal.id, { qty }, 'change goal quantity')} />
        <button type="button" className="ghost sq" aria-expanded={open} aria-label={`More for ${name}`} onClick={() => setOpen(!open)}><I n={open ? 'down' : 'right'} size={16} /></button>
      </div>
      {open && (
        <div className="goal-more">
          <label className="labelled"><span>Goal name</span><input value={goal.name ?? ''} placeholder={getItem(goal.item).name} maxLength={80} onChange={(e) => editGoal(plan.id, goal.id, { name: e.target.value || undefined }, 'name goal')} /></label>
          <label className="labelled"><span>Notes</span><textarea rows={2} value={goal.note ?? ''} maxLength={500} onChange={(e) => editGoal(plan.id, goal.id, { note: e.target.value || undefined }, 'edit goal note')} /></label>
          <Select showLabel label="Priority" value={goal.priority} options={PRIORITY} onChange={(priority) => editGoal(plan.id, goal.id, { priority })} />
          <div className="actions"><button type="button" aria-pressed={!!goal.done} onClick={() => editGoal(plan.id, goal.id, { done: !goal.done || undefined }, goal.done ? 'reopen goal' : 'complete goal')}>{goal.done ? 'Reopen' : 'Complete'}</button><button type="button" onClick={() => go('checklist', goal.id)}><I n="list" />Open checklist</button><ShareMenu scope={{ kind: 'goal', plan: plan.id, goal: goal.id }} label="Share goal" /><button type="button" aria-label={`Remove ${name}`} title="Remove" onClick={() => removeGoal(plan.id, goal.id)}><I n="trash" size={16} />Remove</button></div>
        </div>
      )}
    </li>
  );
}

export function PlanPage() {
  const s = useApp();
  const plan = activePlan(s);
  const { gross, net } = usePlanResult(plan);
  const from = useRef<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [view, setView] = useState<'list' | 'missing' | 'raw' | 'order'>('list');
  const scope: Scope = { kind: 'combined', plan: plan.id };
  const open = plan.goals.filter((g) => !g.done);
  const p = progressOf(buildSections(db, s, scope, 'process'));
  const time = summarise(gross, s.settings);
  const left = summarise(net, s.settings);
  const missing = withHoney(net.raw, net, s.settings.useInventory ? s.inventory : {}).filter((l) => l.missing > 0);
  return (
    <div className="with-rail">
      <div className="main-col">
        <div className="page-head"><h1>{plan.name}</h1><PlanPicker /></div>
        <SearchBox placeholder="Add an item to this plan" onPick={(id) => addGoal(id, 1)} />
        {plan.goals.length ? <ul className="goals">{plan.goals.map((g, i) => <GoalRow key={g.id} plan={plan} goal={g} index={i} drag={{ from, over, setOver }} />)}</ul> : <Empty title="This plan is empty">Search above to add your first goal, or import a plan someone shared with you. <button type="button" onClick={() => setUi({ importing: true })}>Import plan</button></Empty>}
        {open.length > 0 && <Panel title="Materials"><Tabs label="Combined view" value={view} onChange={setView} options={[['list', 'Materials'], ['missing', 'Still missing'], ['raw', 'All raw materials'], ['order', 'Crafting order']]} /><div className="view">{view === 'list' ? <MaterialList scope={scope} /> : view === 'order' ? <Jobs jobs={net.jobs} /> : view === 'raw' ? <Lines lines={withHoney(gross.raw, gross)} /> : missing.length ? <Lines lines={missing} show="missing" /> : <Empty title="Nothing is missing" />}</div></Panel>}
      </div>
      <aside className="rail" aria-label="Plan summary">
        <Panel title="Progress"><div className="center"><HoneyCell value={open.length ? p.overall : plan.goals.length ? 100 : 0} size={120} label="Plan progress" /></div><button type="button" className="primary block" disabled={!open.length} onClick={() => go('checklist')}><I n="list" />Open checklist</button><button type="button" className="block" disabled={!missing.length} onClick={() => go('shopping')}><I n="cart" />Shopping list</button><ShareMenu scope={scope} label="Share plan" /></Panel>
        {open.length > 0 && <Panel title="Time and cost" open={false} side={<span className="dim">{duration(left.total)}</span>}><dl><dt>Total Blender time</dt><dd>{duration(time.total)}</dd><dt>Still to go</dt><dd>{duration(left.total)}</dd><dt>Tickets to skip it</dt><dd>{full(left.tickets)}</dd><dt>At your pace</dt><dd>{days(left.days)}</dd><dt>Total cost</dt><dd>{Object.keys(gross.currencies).length ? <Costs currencies={gross.currencies} minimum={gross.minimum} /> : 'Materials only'}</dd></dl>{gross.notes.map((n) => <small className="dim" key={n}>{n}</small>)}</Panel>}
      </aside>
    </div>
  );
}

export function ChecklistPage({ arg }: { arg: string }) {
  const s = useApp();
  const plan = activePlan(s);
  const goal = plan.goals.find((g) => g.id === arg);
  const value = goal ? goal.id : arg === 'current' ? 'current' : 'combined';
  const scope: Scope = goal ? { kind: 'goal', plan: plan.id, goal: goal.id } : value === 'current' ? { kind: 'quick', item: s.current.item } : { kind: 'combined', plan: plan.id };
  const none = value === 'combined' && !plan.goals.some((g) => !g.done);
  return (
    <div className="narrow">
      <div className="page-head"><h1>Checklist</h1><div className="actions"><Select label="Checklist for" value={value} onChange={(v) => go('checklist', v === 'combined' ? '' : v)} options={[['combined', `${plan.name}: all goals`], ...plan.goals.map((g) => [g.id, `${plan.name}: ${g.name ?? getItem(g.item).name} ×${full(g.qty)}`] as const), ['current', `Calculator: ${getItem(s.current.item).name} ×${full(s.current.qty)}`]]} /><ShareMenu scope={scope} qty={s.current.qty} /></div></div>
      {none ? <Empty title="No open goals in this plan">Add a goal, or choose the calculator checklist above. <button type="button" onClick={() => go('plan')}>Go to goals</button></Empty> : <ChecklistView key={value} scope={scope} qty={s.current.qty} />}
    </div>
  );
}

export function ShoppingPage() {
  const s = useApp();
  const plan = activePlan(s);
  const { net } = usePlanResult(plan);
  const missing = withHoney(net.raw, net, s.settings.useInventory ? s.inventory : {}).filter((l) => l.missing > 0);
  const groups = new Map<string, Line[]>();
  for (const l of missing) { const shop = getItem(l.item).purchases[0]?.shop ?? 'Gather or farm'; groups.set(shop, [...(groups.get(shop) ?? []), l]); }
  const buys = net.jobs.filter((j) => j.recipe.kind !== 'blender' && Object.keys(j.recipe.currencies).length);
  const text = [...groups].map(([g, l]) => `${g}\n${l.map((x) => `- ${full(x.missing)}× ${getItem(x.item).name}`).join('\n')}`).join('\n\n');
  return (
    <div className="narrow">
      <div className="page-head"><h1>Shopping list</h1><div className="actions"><PlanPickerSmall /><button type="button" disabled={!missing.length} onClick={() => void copy(text, 'Shopping list copied')}><I n="copy" />Copy list</button><button type="button" disabled={!missing.length} onClick={() => setUi({ image: { scope: { kind: 'combined', plan: plan.id }, qty: 1 } })}><I n="image" />Image</button></div></div>
      <p className="dim">What {plan.name} still needs{s.settings.useInventory ? ' after your inventory' : ''}.</p>
      {!missing.length && <Empty title={plan.goals.length ? 'Nothing to buy or gather' : 'No goals yet'}>{plan.goals.length ? 'Your inventory covers this plan.' : <button type="button" onClick={() => go('plan')}>Add a goal</button>}</Empty>}
      {[...groups].map(([g, lines]) => <Panel key={g} title={g} side={<span className="dim">{lines.length}</span>}><Lines lines={lines} show="missing" extra={(l) => { const b = getItem(l.item).purchases[0]; return b ? <small>{full(BigInt(b.amount) * BigInt(Math.ceil(l.missing / b.per)))} {CURRENCY[b.currency].label} to buy them all{b.note ? `. ${b.note}` : ''}</small> : getItem(l.item).foundAt ? <small>{getItem(l.item).foundAt}</small> : null; }} /></Panel>)}
      {buys.length > 0 && <Panel title="Shop crafts and purchases"><ul className="lines">{buys.map((j) => <li key={j.item}><PicButton id={j.item} /><span className="grow"><NameLink id={j.item} /><small>{j.recipe.station}</small></span><Costs currencies={calculate(db, [{ item: j.item, qty: j.made }], { ...optionsOf(s), direct: j.recipe.ingredients.map((i) => i.item) }).currencies} minimum={j.recipe.scaling?.type === 'min' && j.made > 1 ? ['honey'] : []} /><strong><N v={j.made} /></strong><CopyButton text={`${full(j.made)}× ${getItem(j.item).name}`} what={getItem(j.item).name} /></li>)}</ul></Panel>}
    </div>
  );
}
function PlanPickerSmall() {
  const s = useApp();
  return <Select label="Plan" value={activePlan(s).id} onChange={(id) => patch({ activePlan: id })} options={s.plans.filter((p) => !p.archived || p.id === s.activePlan).map((p) => [p.id, p.name] as const)} />;
}

export function SavedPage() {
  const s = useApp();
  const [archived, setArchived] = useState<'open' | 'archived'>('open');
  const [rename, setRename] = useState<Plan | null>(null);
  const [making, setMaking] = useState(false);
  const list = s.plans.filter((p) => !!p.archived === (archived === 'archived')).sort((a, b) => b.updatedAt - a.updatedAt);
  return (
    <div className="narrow">
      <div className="page-head"><h1>Saved plans</h1><div className="actions"><button type="button" onClick={() => setUi({ importing: true })}>Import plan</button><button type="button" className="primary" onClick={() => setMaking(true)}><I n="plus" />New plan</button></div></div>
      <Tabs label="Plans" value={archived} onChange={setArchived} options={[['open', `Open (${s.plans.filter((p) => !p.archived).length})`], ['archived', `Archived (${s.plans.filter((p) => p.archived).length})`]]} />
      {!list.length && <Empty title="No archived plans" />}
      <ul className="plans">{list.map((p) => {
        const pr = progressOf(buildSections(db, s, { kind: 'combined', plan: p.id }, 'process'));
        const allDone = p.goals.length > 0 && p.goals.every((g) => g.done);
        return (
          <li key={p.id} className={p.id === s.activePlan ? 'on' : ''}>
            <HoneyCell value={allDone ? 100 : p.goals.length ? pr.overall : 0} size={56} label={p.name} />
            <div className="grow"><button type="button" className="name" onClick={() => { patch({ activePlan: p.id }); go('plan'); }}>{p.name}</button><small>{p.goals.length} {p.goals.length === 1 ? 'goal' : 'goals'} · changed {new Date(p.updatedAt).toLocaleDateString()}{p.id === s.activePlan ? ' · active' : ''}</small><span className="pics">{p.goals.slice(0, 8).map((g) => <Pic key={g.id} id={g.item} size={26} />)}</span></div>
            <div className="actions"><button type="button" className="small" onClick={() => setRename(p)}>Rename</button><button type="button" className="small" onClick={() => duplicatePlan(p)}>Duplicate</button><button type="button" className="small" onClick={() => archivePlan(p.id, !p.archived)}>{p.archived ? 'Restore' : 'Archive'}</button><button type="button" className="ghost sq" aria-label={`Delete ${p.name}`} title="Delete" onClick={() => confirm({ title: `Delete ${p.name}?`, body: 'Its goals and checklists are removed.', action: 'Delete plan', run: () => deletePlan(p.id) })}><I n="trash" size={16} /></button></div>
          </li>
        );
      })}</ul>
      <h2>Saved calculations</h2>
      {s.saved.length ? <ul className="lines">{s.saved.map((c) => <li key={c.id}><PicButton id={c.item} /><button type="button" className="name grow" onClick={() => calcFor(c.item, c.qty)}>{getItem(c.item).name} ×{full(c.qty)}</button><button type="button" className="small" onClick={() => addGoal(c.item, c.qty)}>Add to goals</button><button type="button" className="ghost sq" aria-label="Remove saved calculation" onClick={() => removeCalc(c.id)}><I n="trash" size={16} /></button></li>)}</ul> : <Empty title="No saved calculations">Choose Save in the calculator to keep an item and quantity here.</Empty>}
      {rename && <NameDialog title="Rename plan" initial={rename.name} action="Rename plan" onClose={() => setRename(null)} onDone={(n) => editPlan(rename.id, (p) => ({ ...p, name: n }), 'rename plan')} />}
      {making && <NameDialog title="New plan" initial="" action="Create plan" onClose={() => setMaking(false)} onDone={(n) => { createPlan(n); go('plan'); }} />}
    </div>
  );
}
