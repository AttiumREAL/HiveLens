import { useRef, useState } from 'react';
import { I } from '../components/base';
import { confirm, toast } from '../state/ui';
import { uid } from '../storage/schema';
import { scanOptions, type Calibration } from './config';
import { WindowPicker } from './Host';
import { errorText, native, type Box, type Shot } from './native';
import { ShotView } from './ScannerPage';
import { setConfig, useDesktop } from './state';

const STEPS = [
  ['egg', 'Inventory button', 'Click the middle of the egg button that opens your inventory.'], ['panel', 'Inventory list', 'Drag a box around the whole list of items, without the scrollbar.'], ['icon', 'One item picture', 'Drag a box around the picture of one fully visible item.'],
  ['label', 'Its name', 'Drag a box around the name of that same item.'], ['quantity', 'Its amount', 'Drag a box around its amount, with room on the left for longer numbers.'],
] as const;
type Key = (typeof STEPS)[number][0];

/** For screens where the rows are not found by themselves. */
export function CalibrationWizard() {
  const { config } = useDesktop();
  const c = config.scan;
  const [shot, setShot] = useState<Shot | null>(null);
  const [draft, setDraft] = useState<Partial<Calibration>>({});
  const [step, setStep] = useState<Key | 'test'>('egg');
  const [busy, setBusy] = useState(false);
  const [test, setTest] = useState<Shot | null>(null);
  const [picking, setPicking] = useState(false);
  const [drag, setDrag] = useState<{ x: number; y: number; x2: number; y2: number } | null>(null);
  const area = useRef<HTMLDivElement>(null);
  const begin = async () => { setBusy(true); try { const s = await native.snapshot(scanOptions(c, undefined, undefined)); setShot(s); setDraft({ width: s.width, height: s.height }); setStep('egg'); setTest(null); } catch (e) { toast(errorText(e), 'bad'); } finally { setBusy(false); } };
  const next = (k: Key) => { const i = STEPS.findIndex(([x]) => x === k); setStep(STEPS[i + 1]?.[0] ?? 'test'); };
  const at = (e: React.PointerEvent) => { const r = area.current!.getBoundingClientRect(); return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }; };
  const boxOf = (d: NonNullable<typeof drag>): Box => ({ x: Math.min(d.x, d.x2), y: Math.min(d.y, d.y2), w: Math.abs(d.x2 - d.x), h: Math.abs(d.y2 - d.y) });
  const profile = { id: 'draft', name: 'draft', ...draft } as Calibration;
  const run = async () => { setBusy(true); try { setTest(await native.snapshot(scanOptions(c, shot!, profile))); } catch (e) { toast(errorText(e), 'bad'); } finally { setBusy(false); } };
  const save = () => { const p: Calibration = { ...profile, id: uid(), name: `${draft.width} × ${draft.height}` }; setConfig('scan', { profiles: [...c.profiles, p], profile: p.id }); setShot(null); setTest(null); toast('Calibration saved and in use'); };
  const now = STEPS.find(([k]) => k === step);
  const pct = (b: Box) => ({ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` });
  return (
    <>
      <p>The scanner finds the inventory by itself at any window size, so most people never need this. Calibrate when <a href="#/scanner">the scanner preview</a> shows no rows although the inventory is open.</p>
      <ul className="lines">
        <li><span className="grow">Automatic detection</span>{c.profile ? <button type="button" className="small" onClick={() => setConfig('scan', { profile: '' })}>Use</button> : <span className="tag good">In use</span>}</li>
        {c.profiles.map((p) => (
          <li key={p.id}><input className="grow" type="text" aria-label="Name of this calibration" value={p.name} maxLength={60} onChange={(e) => setConfig('scan', { profiles: c.profiles.map((x) => (x.id === p.id ? { ...x, name: e.target.value } : x)) })} /><span className="dim">{p.width} × {p.height}</span>
            {c.profile === p.id ? <span className="tag good">In use</span> : <button type="button" className="small" onClick={() => setConfig('scan', { profile: p.id })}>Use</button>}
            <button type="button" className="ghost sq" aria-label={`Delete calibration ${p.name}`} title="Delete" onClick={() => setConfig('scan', { profiles: c.profiles.filter((x) => x.id !== p.id), ...(c.profile === p.id && { profile: '' }) })}><I n="trash" size={15} /></button></li>
        ))}
      </ul>
      <div className="actions"><button type="button" onClick={() => setPicking(true)}>Choose window</button><button type="button" className="primary" disabled={busy} onClick={() => void begin()}>{busy ? 'Taking a picture…' : shot ? 'Start again' : 'New calibration'}</button><button type="button" disabled={!c.profiles.length} onClick={() => confirm({ title: 'Reset calibration?', body: 'All saved calibrations are deleted and the scanner goes back to automatic detection.', action: 'Reset calibration', run: () => setConfig('scan', { profiles: [], profile: '' }) })}>Reset calibration</button></div>
      <p className="dim">Open your inventory in the game before you start. Places are saved relative to the game window. Make one calibration for each window size you use.</p>
      {shot && (
        <>
          <ol className="steps">{STEPS.map(([k, t]) => <li key={k} className={draft[k] ? 'ok' : ''} aria-current={k === step ? 'step' : undefined}><button type="button" className="link" onClick={() => setStep(k)}>{t}</button></li>)}<li aria-current={step === 'test' ? 'step' : undefined}>Test</li></ol>
          {now && <div className="actions"><p className="grow"><b>{now[2]}</b></p><button type="button" className="small" onClick={() => next(now[0])}>{now[0] === 'egg' ? 'Skip' : 'Next'}</button></div>}
          {step === 'test' && <div className="actions"><button type="button" className="primary" disabled={busy || !(draft.panel && draft.icon && draft.label && draft.quantity)} onClick={() => void run()}>{busy ? 'Testing…' : 'Test it'}</button><button type="button" disabled={!draft.panel} onClick={save}>Save calibration</button>{!(draft.panel && draft.icon && draft.label && draft.quantity) && <span className="dim">Draw all four boxes to test.</span>}</div>}
          {test ? <><p>{test.frame.readings.length} {test.frame.readings.length === 1 ? "row" : "rows"} read, {test.frame.readings.filter((r) => r.level === 'high').length} of them sure.</p><ShotView shot={test} /></> : (
            <div className="shot pick" ref={area}
              onPointerDown={(e) => { if (!now) return; const p = at(e); e.currentTarget.setPointerCapture(e.pointerId); if (now[0] === 'egg') { setDraft({ ...draft, egg: [p.x, p.y] }); next('egg'); } else setDrag({ ...p, x2: p.x, y2: p.y }); }}
              onPointerMove={(e) => { if (drag) { const p = at(e); setDrag({ ...drag, x2: p.x, y2: p.y }); } }}
              onPointerUp={() => { if (!drag || !now) return; const b = boxOf(drag); setDrag(null); if (b.w > 0.004 && b.h > 0.004) { setDraft({ ...draft, [now[0]]: b }); next(now[0]); } }}>
              <img src={shot.image} alt="Picture of the game" draggable={false} />
              {draft.egg && <i className="look" style={{ left: `calc(${draft.egg[0] * 100}% - 9px)`, top: `calc(${draft.egg[1] * 100}% - 9px)`, width: 18, height: 18, borderRadius: '50%' }} />}
              {STEPS.slice(1).map(([k, t]) => { const b = draft[k] as Box | undefined; return b && <i key={k} style={pct(b)}><em>{t}</em></i>; })}
              {drag && <i className="good" style={pct(boxOf(drag))} />}
            </div>
          )}
        </>
      )}
      {picking && <WindowPicker why="choose" onClose={() => setPicking(false)} />}
    </>
  );
}
