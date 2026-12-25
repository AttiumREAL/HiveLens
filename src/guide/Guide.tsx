import { Fragment, useEffect, useMemo } from 'react';
import { db, getItem } from '../data';
import pictures from '../data/guide-images.json';
import { Bar, Check, I, Panel, Pic, PicButton } from '../components/base';
import { go } from '../planner/route';
import { addGoals, openStage, setGuideColour, tickGuide } from '../state/actions';
import { useApp } from '../state/store';
import { full, num } from '../utils/format';
import { COLOURS, DISPUTED, GUIDES, KEEP, ROUTE, VIDEOS, stagesFor, type Colour, type Flow, type Part, type Stage } from './content';
import './guide.css';

const art = pictures as Record<string, { file: string }>;
export const pictureName = (id: string) => (db.items.has(id) ? getItem(id).name : id.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' '));
/** An item opens its details; a bee, bear or boss is only a picture. */
function Art({ id, size }: { id: string; size: number }) {
  if (db.items.has(id)) return <PicButton id={id} size={size} />;
  return <span className="pic" style={{ width: size, height: size }}><img src={`/${art[id].file}`} alt={pictureName(id)} title={pictureName(id)} width={size} height={size} draggable={false} /></span>;
}
const Plain = ({ id, size }: { id: string; size: number }) => (db.items.has(id) ? <Pic id={id} size={size} tip={false} /> : <span className="pic" style={{ width: size, height: size }}><img src={`/${art[id].file}`} alt="" width={size} height={size} draggable={false} /></span>);
const Arrow = () => <svg className="g-arrow" viewBox="0 0 34 24" width="34" height="24" aria-hidden="true"><path d="M2 12h27M20 4l9 8-9 8" /></svg>;

const ticks = (s: Stage, p: Part) => [...(p.buy ?? []).map((b) => `${s.id}/buy:${b}`), ...p.todo.map((x) => `${s.id}/${x.id}`)];
/** How much of these parts is ticked, 0 to 1. One ticked alternative counts for the whole choice. */
const share = (s: Stage, parts: Part[], done: Set<string>) => {
  let all = 0; let got = 0;
  for (const p of parts) {
    const k = ticks(s, p); all += k.length; got += k.filter((x) => done.has(x)).length;
    if (p.pick) { all += 1; if (p.pick.items.some(([i]) => done.has(`${s.id}/buy:${i}`))) got += 1; }
  }
  return got / all;
};

function Path({ stages, now, done }: { stages: Stage[]; now: Stage; done: Set<string> }) {
  return (
    <nav className="g-path" aria-label="Stages"><ol>
      {stages.map((s, n) => {
        const all = share(s, s.parts, done) >= 1;
        return <li key={s.id}>{n > 0 && <Arrow />}<button type="button" aria-current={s === now ? 'step' : undefined} className={all ? 'done' : undefined} onClick={() => go('guide', s.id)}><span className="g-cell"><span><Plain id={s.pic} size={44} /></span></span><b>{s.name}</b><small>{all ? 'Done' : s.when}</small></button></li>;
      })}
    </ol></nav>
  );
}

const NAMES: Record<Colour, string> = { mixed: 'Mixed', blue: 'Blue', red: 'Red', white: 'White' };
function ColourSwitch({ colour }: { colour: Colour }) {
  return (
    <div className="g-colour">
      <div className="chips" role="group" aria-label="Hive colour">{COLOURS.map((c) => <button key={c} type="button" aria-pressed={c === colour} onClick={() => setGuideColour(c)}><i className={`g-dot ${c}`} />{NAMES[c]}</button>)}</div>
      <ol>{ROUTE[colour].map((r, n) => <li key={r.text}>{n > 0 && <Arrow />}<Plain id={r.pic} size={26} /><span>{r.text}</span></li>)}</ol>
    </div>
  );
}

function FlowChart({ flow }: { flow: Flow }) {
  return (
    <figure className="g-flow">
      <figcaption><h3>{flow.title}</h3></figcaption>
      <div>{flow.columns.map((c, n) => (
        <Fragment key={n}>
          {n > 0 && <Arrow />}
          <ul>{c.map((x) => <li key={x.text}><Art id={x.pic} size={44} /><span>{x.text}</span></li>)}</ul>
        </Fragment>
      ))}</div>
      {flow.note && <p className="dim">{flow.note}</p>}
    </figure>
  );
}

function Gear({ stage, id, done, tag }: { stage: Stage; id: string; done: Set<string>; tag?: string }) {
  const key = `${stage.id}/buy:${id}`; const r = db.recipes.get(id)?.[0]; const honey = r?.currencies.honey; const first = r?.ingredients[0];
  return <div><Check checked={done.has(key)} onChange={() => tickGuide(key)} label={`Got ${getItem(id).name}`} />{tag && <span className="tag">{tag}</span>}<PicButton id={id} size={60} /><b>{getItem(id).name}</b><small>{honey ? <><span title={full(honey)}>{num(honey, true)}</span> honey</> : first ? `${full(first.qty)} ${getItem(first.item).plural}` : null}{honey && r.ingredients.length ? <><br />and {r.ingredients.length} material{r.ingredients.length > 1 ? 's' : ''}</> : null}</small></div>;
}

function PartView({ stage, part, no, done, open }: { stage: Stage; part: Part; no: number; done: Set<string>; open: boolean }) {
  const buy = part.buy ?? []; const left = buy.filter((b) => !done.has(`${stage.id}/buy:${b}`)); const pct = Math.round(share(stage, [part], done) * 100);
  const card = (id: string, tag?: string) => <Gear stage={stage} id={id} done={done} tag={tag} />;
  const cls = (id: string) => (done.has(`${stage.id}/buy:${id}`) ? 'done' : undefined);
  return (
    <Panel title={`${no}. ${part.title}`} side={pct >= 100 ? 'Done' : pct > 0 ? `${pct}%` : undefined} open={open}>
      {part.pick && <><h3>{part.pick.title}</h3><ul className="g-chain">{part.pick.items.map(([id, tag]) => <li key={id} className={cls(id)}>{card(id, tag)}</li>)}</ul></>}
      {buy.length > 0 && <>
        <div className="page-head"><h3>{buy.length > 1 ? 'Buy in this order' : 'Buy'}</h3>{left.length > 0 && <button type="button" onClick={() => addGoals(left)}><I n="plus" size={15} />Add to goals</button>}</div>
        <ol className="g-chain">{buy.map((b, n) => <li key={b} className={cls(b)}>{n > 0 && <Arrow />}{card(b)}</li>)}</ol>
        {part.buyNote && <p className="hint">{part.buyNote}</p>}
      </>}
      <h3>{buy.length > 0 ? 'Meanwhile' : 'Do this'}</h3>
      <ul className="g-todo">{part.todo.map((x) => { const key = `${stage.id}/${x.id}`; return <li key={x.id} className={done.has(key) ? 'done' : undefined}><Check checked={done.has(key)} onChange={() => tickGuide(key)} label={x.text} /><div><div className="g-pics">{x.pics.map((p) => <Art key={p} id={p} size={44} />)}</div><b>{x.text}</b>{x.why && <small>{x.why}</small>}</div></li>; })}</ul>
      {part.flow && <FlowChart flow={part.flow} />}
    </Panel>
  );
}

export default function Guide({ arg }: { arg: string }) {
  const s = useApp();
  const colour = s.guide.colour; const stages = stagesFor(colour);
  const stage = stages.find((x) => x.id === (arg || s.guide.stage)) ?? stages[0];
  const at = stages.indexOf(stage); const done = new Set(s.guide.done);
  /** The first unfinished part is open when the page is entered. Later ticks do not fold anything away. */
  const first = useMemo(() => Math.max(0, stage.parts.findIndex((p) => share(stage, [p], done) < 1)), [stage]);
  useEffect(() => { openStage(stage.id); }, [stage.id]);
  return (
    <div className="guide">
      <ColourSwitch colour={colour} />
      <Path stages={stages} now={stage} done={done} />
      <header className="g-head"><span className="hexframe"><Plain id={stage.pic} size={72} /></span><div className="grow"><h1>{stage.name}</h1><p className="dim">{stage.when}</p><p className="g-aim">{stage.aim}</p><Bar value={share(stage, stage.parts, done) * 100} label={stage.name} /></div></header>
      {stage.note && <p className={`g-note ${colour}`}>{stage.note}</p>}
      <div className="g-parts">{stage.parts.map((p, n) => <PartView key={`${colour}${stage.id}${n}`} stage={stage} part={p} no={n + 1} done={done} open={n === first} />)}</div>
      {stage.skip && <section><h2>Do not buy</h2><ul className="g-skip">{stage.skip.map((k) => <li key={k.item}><span className="g-crossed"><PicButton id={k.item} size={34} /></span><span><b>{getItem(k.item).name}</b><small>{k.why}</small></span></li>)}</ul></section>}
      {stage.hive && <section><h2>Your hive</h2><p>{stage.hive.text}</p><ul className="g-hive">{stage.hive.groups.map((g) => <li key={g.token}><b>{g.token}</b><div className="g-pics">{g.pics.map((p) => <figure key={p}><Art id={p} size={52} /><figcaption>{pictureName(p).replace(' Bee', '')}</figcaption></figure>)}</div><small>{g.note}</small></li>)}</ul></section>}
      {stage.avoid && <section><h2>Avoid</h2><ul className="g-avoid">{stage.avoid.map((a) => <li key={a}><I n="close" size={16} />{a}</li>)}</ul></section>}
      <div className="g-parts">
        <Panel title="Items to save up" open={false}><ul className="g-keep">{KEEP.map(([id, why]) => <li key={id}><PicButton id={id} size={40} /><Arrow /><span><b>{getItem(id).plural}</b><small>{why}</small></span></li>)}</ul></Panel>
        <Panel title="Where players disagree" open={false}><dl className="g-disputed">{DISPUTED.map((d) => <Fragment key={d.q}><dt>{d.q}</dt><dd><b>{d.pick}</b><small>{d.other}</small></dd></Fragment>)}</dl></Panel>
        <Panel title="Where this comes from" open={false}><p>Late game follows guides written by experienced players, the rest follows videos. Prices and quest rewards were checked against the wiki.</p>
          <ul className="g-videos">{GUIDES.map((g) => <li key={g.title}>{g.url ? <a href={g.url} target="_blank" rel="noreferrer">{g.title}</a> : g.title}<small>{g.by}, {g.date}</small></li>)}{VIDEOS.map((v) => <li key={v.id}><a href={`https://www.youtube.com/watch?v=${v.id}`} target="_blank" rel="noreferrer">{v.title}</a><small>{v.by}, {v.date}</small></li>)}</ul></Panel>
      </div>
      <footer className="g-foot"><p><I n="right" size={15} /> {stage.next}</p><div className="actions">{at > 0 && <button type="button" onClick={() => go('guide', stages[at - 1].id)}>Back</button>}{at < stages.length - 1 && <button type="button" className="primary" onClick={() => go('guide', stages[at + 1].id)}>Next: {stages[at + 1].name}<I n="right" size={15} /></button>}</div></footer>
    </div>
  );
}
