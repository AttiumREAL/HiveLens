import { useEffect, useRef, useState } from 'react';
import { Bar, Check, Empty, I, More, NumField, Panel, Pic, Switch } from '../components/base';
import { allItems, getItem } from '../data';
import { setSettings } from '../state/actions';
import { useApp } from '../state/store';
import { toast } from '../state/ui';
import { full } from '../utils/format';
import { go } from '../planner/route';
import { applyReview, editRow, importPictures, lastScan, liveNames, liveOptions, setLive, startScan, undoLastScan } from './actions';
import { ago } from './Checklist';
import { WindowPicker } from './Host';
import { errorText, native, type Shot } from './native';
import { usable, type ReviewRow } from './scans';
import { setDesktop, useDesktop, type Review } from './state';

const LEVEL = { high: ['good', 'Sure'], review: ['part', 'Check'], failed: ['bad', 'Not read'] } as const;
const byName = new Map(allItems.map((i) => [i.name.toLowerCase(), i.id]));

function Row({ r }: { r: ReviewRow }) {
  const [text, setText] = useState(r.id ? getItem(r.id).name : r.name);
  const [tone, label] = LEVEL[r.level];
  const pick = (t: string) => { setText(t); const id = byName.get(t.trim().toLowerCase()); if (id && id !== r.id) editRow(r.key, { id, edited: true, apply: r.after !== null }); };
  const d = r.after === null ? null : r.after - r.before;
  return (
    <tr className={usable(r) ? '' : 'off'}>
      <td><Check checked={usable(r)} label={`Use the reading for ${text}`} onChange={() => { if (!r.id) toast('Choose which item this is first.', 'bad'); else if (r.after === null) toast('Enter the amount first.', 'bad'); else editRow(r.key, { apply: !r.apply }); }} /></td>
      <td><div className="itemcell">{r.id ? <Pic id={r.id} size={30} /> : <I n="warn" />}{r.level === 'high' ? <span>{text}</span> : <input type="text" list="all-items" aria-label="Item" value={text} onChange={(e) => pick(e.target.value)} />}</div></td>
      <td>{r.crop && <img className="crop" src={r.crop} alt={`Picture of the row read as ${r.text || 'unknown'}`} />}</td>
      <td className="right">{full(r.before)}</td>
      <td className="right"><NumField value={r.after ?? 0} label={`New amount of ${text}`} onCommit={(n) => { if (n !== r.after) editRow(r.key, { after: n, edited: true, apply: !!r.id }); }} />{r.after === null && <small>Not read</small>}</td>
      <td className={`right ${d ? (d > 0 ? 'up' : 'down') : 'dim'}`}>{d === null ? '' : d > 0 ? `+${full(d)}` : full(d)}</td>
      <td><span className={`dot ${r.edited ? 'look' : tone}`} title={r.why || undefined}>{r.edited ? 'Yours' : label} {!r.edited && r.level !== 'failed' && `${Math.round(r.confidence * 100)}%`}</span>{r.why && !r.edited && <small>{r.why}</small>}</td>
    </tr>
  );
}
function Results({ v }: { v: Review }) {
  const s = useApp();
  const n = v.rows.filter(usable).length;
  const changed = v.rows.filter((r) => usable(r) && r.after !== r.before).length;
  const doubtful = v.rows.filter((r) => r.level !== 'high' && !r.edited).length;
  return (
    <section aria-label="Scan results">
      <div className="page-head"><h1>Review the scan</h1><div className="actions"><button type="button" onClick={() => setDesktop({ review: null })}>Discard</button><button type="button" className="primary" disabled={!n} onClick={applyReview}><I n="check" size={16} />Update {full(changed)} {changed === 1 ? 'amount' : 'amounts'}</button></div></div>
      <p>{full(v.rows.length)} items read in {(v.outcome.ms / 1000).toFixed(1)} s. {doubtful > 0 ? `${doubtful} need a look and are not used until you confirm them.` : 'Every reading is sure.'}</p>
      <p className="hint">{v.outcome.complete ? 'The whole inventory was read, from top to bottom.' : `${v.outcome.note ? `${v.outcome.note}. ` : ''}Items that were not read keep their amounts.`}</p>
      {v.outcome.mode === 'auto' && (!v.outcome.complete || !v.rows.length) && <div className="notice" role="status"><span className="grow">The automatic scan did not get everything. A guided scan can read the rest.</span><button type="button" className="small" onClick={() => { setDesktop({ review: null }); void startScan('assisted'); }}>Start guided scan</button></div>}
      {!s.settings.syncChecklist && <Switch on={false} onChange={(x) => setSettings({ syncChecklist: x })} hint="Checklists keep their own counts now, so a scan does not tick them off.">Link checklists to my inventory</Switch>}
      {v.rows.length ? <div className="scroll"><table className="review"><thead><tr><th>Use</th><th>Item</th><th>Picture</th><th className="right">Before</th><th className="right">New</th><th className="right">Change</th><th>Reading</th></tr></thead><tbody>{v.rows.map((r) => <Row key={r.key} r={r} />)}</tbody></table></div> : <Empty title="No planner items were found" />}
      <datalist id="all-items">{allItems.map((i) => <option key={i.id} value={i.name} />)}</datalist>
      {v.noAmount.length > 0 && <p className="dim">No amount shown in the game, so left alone: {v.noAmount.join(', ')}.</p>}
      {v.untracked.length > 0 && <p className="dim">Read, but not part of this planner: {v.untracked.join(', ')}.</p>}
    </section>
  );
}

export function ShotView({ shot, children }: { shot: Shot; children?: React.ReactNode }) {
  const at = (b: { x: number; y: number; w: number; h: number }) => ({ left: `${(b.x / shot.width) * 100}%`, top: `${(b.y / shot.height) * 100}%`, width: `${(b.w / shot.width) * 100}%`, height: `${(b.h / shot.height) * 100}%` });
  const l = shot.frame.layout;
  return (
    <div className="shot"><img src={shot.image} alt="Picture of the game" draggable={false} />
      {shot.egg && <i className="look" style={at(shot.egg)}><em>Inventory button</em></i>}
      {l?.thumb && <i className="look" style={at({ x: l.strip_right, y: l.thumb.top, w: 14 * l.scale, h: l.thumb.bottom - l.thumb.top })} />}
      {shot.frame.readings.map((r, i) => <i key={i} className={r.level === 'high' ? 'good' : r.level === 'failed' ? 'bad' : ''} style={at(r.rect)}><em>{r.name || '?'} {r.partial ? '(cut off)' : r.no_quantity ? '(no amount)' : r.quantity === null ? '(not read)' : full(r.quantity)}{r.cap ? ` / ${full(r.cap)}` : ''}</em></i>)}{children}</div>
  );
}
function Preview() {
  const [shot, setShot] = useState<Shot | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const look = async () => { setBusy(true); setProblem(''); try { setShot(await native.snapshot(await liveOptions())); } catch (e) { setProblem(errorText(e)); } finally { setBusy(false); } };
  return (
    <Panel title="See what the scanner sees" open={false}>
      <p className="dim">Takes one picture of the game and marks what was recognised. Nothing is clicked or saved.</p>
      <div className="actions"><button type="button" disabled={busy} onClick={() => void look()}><I n="eye" size={16} />{busy ? 'Looking…' : 'Take a picture'}</button><button type="button" onClick={() => go('settings', 'calibration')}>Calibrate</button></div>
      {problem && <p className="bad" role="alert">{problem}</p>}
      {shot && <><p>{shot.frame.readings.length ? `${shot.frame.readings.length} rows found.` : 'No inventory rows were found.'} {shot.egg ? 'The inventory button was found.' : 'The inventory button was not found.'} {shot.frame.layout?.thumb ? 'The scrollbar was found.' : ''}</p><ShotView shot={shot} /></>}
    </Panel>
  );
}

export default function ScannerPage() {
  const { review, status, config, problem, progress, scans, live } = useDesktop();
  const [over, setOver] = useState(false);
  const [picking, setPicking] = useState(false);
  const folder = useRef<HTMLInputElement>(null);
  useEffect(() => { folder.current?.setAttribute('webkitdirectory', ''); }, [review]);
  useEffect(() => {
    const paste = (e: ClipboardEvent) => { const f = [...(e.clipboardData?.files ?? [])].filter((x) => x.type.startsWith('image/')); if (f.length) { e.preventDefault(); void importPictures(f); } };
    document.addEventListener('paste', paste);
    return () => document.removeEventListener('paste', paste);
  }, []);
  if (review) return <Results v={review} />;
  const last = lastScan();
  const fromInput = (e: React.ChangeEvent<HTMLInputElement>) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) void importPictures(f); };
  const read = async () => { try { const items = await navigator.clipboard.read(); const blobs = await Promise.all(items.flatMap((i) => i.types.filter((t) => t.startsWith('image/')).map((t) => i.getType(t)))); if (blobs.length) void importPictures(blobs.map((b, i) => new File([b], `clipboard-${i}.png`, { type: b.type }))); else toast('There is no picture on the clipboard.', 'bad'); } catch { toast('Press Ctrl+V on this page to paste a picture.', 'bad'); } };
  return (
    <div className={`dropzone${over ? ' over' : ''}`} onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)} onDrop={(e) => { setOver(false); if (e.dataTransfer.files.length) { e.preventDefault(); void importPictures([...e.dataTransfer.files]); } }}>
      <div className="page-head"><h1>Inventory scanner</h1><div className="actions">{last && <button type="button" onClick={undoLastScan}><I n="undo" size={16} />Undo last scan</button>}<More><button type="button" onClick={() => setPicking(true)}>{status.attached ? `Attached to ${status.title || status.exe}` : 'Choose window'}</button><button type="button" onClick={() => go('history')}>Scan history</button></More></div></div>
      {problem && <p className="bad" role="alert"><I n="warn" size={16} /> {problem}</p>}
      {progress && <div className="panel"><div className="panel-body" style={{ paddingTop: 12 }}><p role="status">{progress.step}</p>{progress.fraction !== null && <Bar value={progress.fraction * 100} label="Progress" />}</div></div>}
      <section className="mode lead"><h2><I n="scan" />Automatic scan</h2><p>Opens your inventory, scrolls through it with your mouse and closes it again. Keep your hands off the mouse. Moving it, pressing Esc or switching windows stops the scan.</p><div className="actions"><button type="button" className="primary" disabled={status.scanning} onClick={() => void startScan('auto')}>Start automatic scan</button>{scans[0] && <span className="dim">Last scan: {ago(scans[0].at)}</span>}</div></section>
      <Panel title="Other ways to scan" open={!!problem}>
        <div className="modes">
          <section className="mode"><h2><I n="eye" />Guided scan</h2><p>You scroll, the planner reads. Works when the automatic scan does not: open your inventory in Roblox, press start, then scroll slowly from top to bottom.</p><div className="actions"><button type="button" disabled={status.scanning} onClick={() => void startScan('assisted')}>Start guided scan</button></div></section>
          <section className="mode"><h2><I n="max" />Visible part only</h2><p>Reads the rows that are on screen now. Good for checking one or two items after a craft.</p><div className="actions"><button type="button" disabled={status.scanning} onClick={() => void startScan('single')}>Read visible rows</button></div></section>
          <section className="mode"><h2><I n="image" />Pictures</h2><p>Drop screenshots here, paste one with Ctrl+V, or choose files. Overlapping pictures are combined without counting anything twice.</p><div className="actions"><label className="btn">Choose files<input type="file" multiple accept="image/png,image/jpeg,image/webp,image/bmp" className="sr" onChange={fromInput} /></label><label className="btn">Folder<input ref={folder} type="file" multiple className="sr" onChange={fromInput} /></label><button type="button" onClick={() => void read()}>Paste</button></div></section>
        </div>
        {config.shortcuts.scan && <p className="dim"><kbd>{config.shortcuts.scan}</kbd> starts {config.scan.start === 'auto' ? 'an automatic' : 'a guided'} scan.</p>}
      </Panel>
      <Panel title="Live tracking" open={config.live.on}><Switch on={config.live.on} onChange={setLive} hint="Reads the messages at the bottom right, such as “+3 Blueberries”, and your honey total at the top.">Count pickups and honey while I play</Switch>{live.recent.length > 0 && <p>Latest: {liveNames(live.recent)}</p>}<p className="dim">Counts start from your last scan. Items you use up or trade are not seen, so scan again now and then.</p></Panel>
      <Preview />
      <Panel title="Privacy and Roblox’s rules" open={false}>
        <p>Pictures are read on this computer and thrown away afterwards. The scanner never touches the game’s files or memory. Guided scans, pictures and live tracking send no clicks or keys. Live tracking reads only the honey counter and the pickup messages, and only while it is on and Roblox is in front.</p>
        <p className="hint">Roblox’s published rules do not mention overlays or screen readers by name, neither to allow nor to forbid them. No tool like this can promise to be permitted.</p>
      </Panel>
      {picking && <WindowPicker why="choose" onClose={() => setPicking(false)} />}
    </div>
  );
}
