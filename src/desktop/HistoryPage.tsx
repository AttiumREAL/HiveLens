import { useMemo, useState } from 'react';
import { download } from '../platform';
import { Empty, I, More, Panel, Pic, Select } from '../components/base';
import { setInventory, undoToast } from '../state/actions';
import { useApp } from '../state/store';
import { confirm, toast } from '../state/ui';
import { duration, full } from '../utils/format';
import { itemName, lastScan, undoLastScan } from './actions';
import { diff, scansCsv, type Diff, type ScanRecord } from './scans';
import { setScans, setSession, useDesktop } from './state';

const MODE = { auto: 'Automatic', assisted: 'Guided', single: 'Visible part', pictures: 'Pictures' };
const when = (t: number) => new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const signed = (n: number) => (n > 0 ? `+${full(n)}` : full(n));

function Diffs({ list }: { list: Diff[] }) {
  if (!list.length) return <p className="dim">No differences.</p>;
  return <table><thead><tr><th>Item</th><th className="right">From</th><th className="right">To</th><th className="right">Change</th></tr></thead><tbody>{list.map((d) => <tr key={d.item}><td><span className="itemcell"><Pic id={d.item} size={24} />{itemName(d.item)}</span></td><td className="right">{full(d.from)}</td><td className="right">{full(d.to)}</td><td className={`right ${d.to > d.from ? 'up' : 'down'}`}>{signed(d.to - d.from)}</td></tr>)}</tbody></table>;
}

function Chart({ scans, item }: { scans: ScanRecord[]; item: string }) {
  const pts = [...scans].reverse().map((s) => ({ t: s.at, v: s.after[item] ?? 0 }));
  const [W, H, L, B] = [640, 190, 56, 24];
  const max = Math.max(1, ...pts.map((p) => p.v));
  const [t0, t1] = [pts[0].t, pts.at(-1)!.t];
  const x = (t: number) => L + 8 + (t1 === t0 ? 0.5 : (t - t0) / (t1 - t0)) * (W - L - 20);
  const y = (v: number) => H - B - (v / max) * (H - B - 14);
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${itemName(item)} over ${pts.length} scans, from ${full(pts[0].v)} to ${full(pts.at(-1)!.v)}`}>
      {[0, max].map((v) => <g key={v}><line x1={L} x2={W - 6} y1={y(v)} y2={y(v)} /><text x={L - 6} y={y(v) + 4} textAnchor="end">{full(v)}</text></g>)}
      <text x={L} y={H - 6}>{new Date(t0).toLocaleDateString()}</text><text x={W - 6} y={H - 6} textAnchor="end">{new Date(t1).toLocaleDateString()}</text>
      <path d={pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t)} ${y(p.v)}`).join('')} />
      {pts.map((p) => <circle key={p.t} cx={x(p.t)} cy={y(p.v)} r="3.500"><title>{`${when(p.t)}: ${full(p.v)}`}</title></circle>)}
    </svg>
  );
}

function Tracker() {
  const { session } = useDesktop();
  const s = useApp();
  if (!session) return <Panel title="Session tracker" open={false}><p className="dim">Remembers your inventory now and shows what you gained since. Scan again whenever you want the numbers to update.</p><button type="button" onClick={() => setSession({ startedAt: Date.now(), base: s.inventory })}>Start a session</button></Panel>;
  const hours = (Date.now() - session.startedAt) / 3_600_000;
  const list = diff(session.base, s.inventory);
  const best = list.filter((d) => d.to > d.from).slice(0, 3);
  return (
    <Panel title="Session tracker" side={<span className="dim">Since {when(session.startedAt)}</span>}>
      <p>{duration(hours * 3600)} in this session.{hours > 0.1 && best.length > 0 && ` Most gained per hour: ${best.map((d) => `${itemName(d.item)} ${full(Math.round((d.to - d.from) / hours))}`).join(', ')}.`}</p>
      <Diffs list={list} />
      <div className="actions"><button type="button" onClick={() => setSession({ startedAt: Date.now(), base: s.inventory })}>Start again</button><button type="button" onClick={() => setSession(null)}>End session</button></div>
    </Panel>
  );
}

export default function HistoryPage() {
  const { scans } = useDesktop();
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [item, setItem] = useState('');
  const items = useMemo(() => [...new Set(scans.flatMap((s) => Object.keys(s.after)))].sort((x, y) => itemName(x).localeCompare(itemName(y))), [scans]);
  const last = lastScan();
  const from = scans.find((s) => s.id === a) ?? scans[1];
  const to = scans.find((s) => s.id === b) ?? scans[0];
  const names = scans.map((s) => [s.id, `${when(s.at)} (${MODE[s.mode]})`] as const);
  const restore = (s: ScanRecord) => confirm({ title: 'Go back to this inventory?', body: `Your whole inventory becomes what it was after the scan of ${when(s.at)}. You can undo this.`, action: 'Restore inventory', run: () => { setInventory(s.after, 'restore an earlier inventory'); undoToast('Inventory restored'); } });
  const shown = items.includes(item) ? item : items[0];
  return (
    <>
      <div className="page-head"><h1>Scan history</h1><div className="actions">
        <button type="button" disabled={!last} onClick={undoLastScan}><I n="undo" size={16} />Undo last scan</button><More>
        <button type="button" disabled={!scans.length} onClick={async () => { if (await download(new Blob(['\ufeff', scansCsv(scans, itemName)], { type: 'text/csv' }), 'bss-scan-history.csv')) toast('History saved'); }}>Export</button>
        <button type="button" disabled={!scans.length} onClick={() => confirm({ title: 'Delete scan history?', body: `All ${scans.length} scans are removed. Your inventory does not change.`, action: 'Delete history', run: () => setScans([]) })}>Delete all</button>
      </More></div></div>
      <Tracker />
      {!scans.length && <Empty title="No scans yet">Scans you accept are listed here with everything they changed. <a href="#/scanner">Open the scanner</a></Empty>}
      {scans.length > 0 && <Panel title="Over time" open={scans.length > 1}><Select label="Item" value={shown} onChange={setItem} options={items.map((i) => [i, itemName(i)] as const)} />{shown && <Chart scans={scans} item={shown} />}</Panel>}
      {scans.length > 1 && <Panel title="Compare two scans" open={false}><div className="toolbar"><Select label="From" value={from.id} onChange={setA} options={names} /><span>to</span><Select label="To" value={to.id} onChange={setB} options={names} /></div><Diffs list={diff(from.after, to.after)} /></Panel>}
      {scans.map((s) => (
        <Panel key={s.id} open={false} title={when(s.at)} side={<span className="dim">{s.undone ? 'Undone, ' : ''}{MODE[s.mode]}, {s.changes.length} changed{s.complete ? '' : ', partial'}</span>}>
          <p className="dim">{s.seen} items read from {s.captures} {s.captures === 1 ? 'picture' : 'pictures'} in {(s.ms / 1000).toFixed(1)} s. {s.review > 0 && `${s.review} needed a look. `}{s.note && `${s.note}.`}</p>
          {s.changes.length > 0 && <table><thead><tr><th>Item</th><th className="right">Before</th><th className="right">After</th><th className="right">Change</th><th>Reading</th></tr></thead><tbody>{s.changes.map((c) => <tr key={c.item}><td><span className="itemcell"><Pic id={c.item} size={24} />{itemName(c.item)}</span></td><td className="right">{full(c.before)}</td><td className="right">{full(c.after)}</td><td className={`right ${c.after > c.before ? 'up' : 'down'}`}>{signed(c.after - c.before)}</td><td>{c.manual ? 'Corrected by you' : `${Math.round(c.confidence * 100)}%`}</td></tr>)}</tbody></table>}
          {s.pictures && <div className="pics">{Object.entries(s.pictures).map(([k, p]) => <img key={k} src={p} alt={`Kept picture of ${k}`} height={44} />)}</div>}
          <div className="actions"><button type="button" onClick={() => restore(s)}>Restore this inventory</button><button type="button" className="danger" onClick={() => { const all = scans; setScans(scans.filter((x) => x.id !== s.id)); toast('Scan deleted', 'ok', () => setScans(all)); }}>Delete</button></div>
        </Panel>
      ))}
    </>
  );
}
