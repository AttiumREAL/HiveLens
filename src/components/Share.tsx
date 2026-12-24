import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Scope } from '../checklist/model';
import { copyImage, download } from '../platform';
import { filename, shareModel } from '../sharing/model';
import { LAYOUTS, renderImages, toPng, TOGGLES, type ImageOptions, type ImageTheme, type Layout } from '../sharing/image';
import { shareText, splitDiscord, type TextPart } from '../sharing/text';
import { decodePlan, encodePlan, toShared } from '../sharing/plan';
import { newPlan, uid } from '../storage/schema';
import { insertPlan } from '../state/actions';
import { getState, undo, useApp } from '../state/store';
import { setUi, toast, type ShareTarget } from '../state/ui';
import { full } from '../utils/format';
import type { AppState, Plan } from '../types';
import { copy, Dialog, I, Select, Switch } from './base';

const ALL: TextPart[] = ['direct', 'raw', 'missing', 'tree', 'checklist', 'costs', 'time'];
const COPIES: [string, TextPart[]][] = [['Copy requirements', ['direct', 'raw', 'time']], ['Copy raw materials', ['raw']], ['Copy missing materials', ['missing']], ['Copy crafting tree', ['tree']], ['Copy checklist', ['checklist']], ['Copy everything', ALL]];

export const planFor = (s: AppState, t: ShareTarget): Plan => {
  const { scope, qty } = t;
  if (scope.kind === 'quick') { const id = uid(); return { ...newPlan(shareModel(s, scope, qty).title), goals: [{ id, item: scope.item, qty, priority: 'normal' }], checklists: s.quick[scope.item] ? { [id]: s.quick[scope.item] } : {} }; }
  const p = s.plans.find((x) => x.id === scope.plan)!;
  if (scope.kind === 'combined') return p;
  return { ...p, name: shareModel(s, scope).title, goals: p.goals.filter((g) => g.id === scope.goal), checklists: Object.fromEntries(Object.entries(p.checklists).filter(([k]) => k === scope.goal)) };
};

export async function copyDiscord(t: ShareTarget, parts: TextPart[] = ['direct', 'raw', 'costs', 'time']) {
  const messages = splitDiscord(shareText(shareModel(getState(), t.scope, t.qty), parts, 'discord'));
  if (messages.length === 1) await copy(messages[0], 'Copied for Discord'); else setUi({ discord: messages });
}

/** Default picture used by one-click copying. */
export async function quickImage(t: ShareTarget, layout: Layout = 'detailed') {
  const m = shareModel(getState(), t.scope, t.qty);
  const pages = await renderImages(m, { ...LAYOUTS[layout].options, layout, theme: getState().settings.theme === 'wiki' ? 'wiki' : getState().settings.theme });
  const png = await toPng(pages[0]);
  if (pages.length === 1 && await copyImage(png)) { toast('Image copied to clipboard'); return; }
  for (const [i, c] of pages.entries()) download(await toPng(c), filename(m, 'png', pages.length > 1 ? `-${i + 1}` : ''));
  toast(pages.length > 1 ? `Too long for one image. Saved ${pages.length} PNG files.` : 'Windows would not copy the image. Saved it as a PNG.');
}

export function ShareMenu({ scope, qty = 1, label = 'Share' }: { scope: Scope; qty?: number; label?: string }) {
  const [open, setOpen] = useState(false);
  const [plain, setPlain] = useState(false);
  const [progress, setProgress] = useState(true);
  const [inventory, setInventory] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  const t = { scope, qty };
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', out);
    box.current?.querySelector<HTMLElement>('.menu button')?.focus();
    return () => document.removeEventListener('pointerdown', out);
  }, [open]);
  const run = (fn: () => unknown) => () => { setOpen(false); void Promise.resolve().then(fn).catch((e: unknown) => toast(e instanceof Error ? e.message : 'Sharing failed.', 'bad')); };
  const shared = () => toShared(planFor(getState(), t), { progress, inventory }, getState().inventory);
  const model = () => shareModel(getState(), scope, qty);
  return (
    <div className="menu-wrap" ref={box} onKeyDown={(e) => {
      if (!open) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); box.current?.querySelector('button')?.focus(); }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const l = [...box.current!.querySelectorAll<HTMLElement>('.menu button, .menu input')]; l[(l.indexOf(document.activeElement as HTMLElement) + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length]?.focus(); }
    }}>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}><I n="share" />{label}</button>
      {open && (
        <div className="menu" id={id}>
          {COPIES.map(([name, parts]) => <button type="button" key={name} onClick={run(() => copy(shareText(model(), parts, plain ? 'plain' : 'emoji'), 'Copied to clipboard'))}><I n="copy" size={15} />{name}</button>)}
          <Switch on={plain} onChange={setPlain}>Plain text, no emoji</Switch>
          <hr />
          <button type="button" onClick={run(() => copyDiscord(t))}><I n="copy" size={15} />Copy for Discord</button>
          <button type="button" onClick={run(() => copyDiscord(t, ['checklist']))}><I n="copy" size={15} />Copy checklist for Discord</button>
          <hr />
          <button type="button" onClick={run(() => quickImage(t))}><I n="image" size={15} />Copy as image</button>
          <button type="button" onClick={run(() => setUi({ image: t }))}><I n="image" size={15} />Design an image or PNG…</button>
          <hr />
          <button type="button" onClick={run(async () => copy(await encodePlan(shared()), 'Plan code copied'))}><I n="copy" size={15} />Copy plan code</button>
          <button type="button" onClick={run(async () => { if (await download(JSON.stringify(shared(), null, 2), filename(model(), 'json'))) toast('Plan file saved'); })}><I n="save" size={15} />Export JSON</button>
          <button type="button" onClick={run(() => setUi({ importing: true }))}><I n="plan" size={15} />Import shared plan…</button>
          <Switch on={progress} onChange={setProgress}>Include checklist progress</Switch>
          <Switch on={inventory} onChange={setInventory}>Include my inventory</Switch>
        </div>
      )}
    </div>
  );
}

const THEMES: [ImageTheme, string][] = [['dark', 'Dark'], ['light', 'Light'], ['honey', 'Honey'], ['wiki', 'Wiki green']];
export function ImageDialog({ target }: { target: ShareTarget }) {
  const s = useApp();
  const [layout, setLayout] = useState<Layout>(target.scope.kind === 'quick' ? 'detailed' : 'progress');
  const [o, setO] = useState<ImageOptions>({ ...LAYOUTS[layout].options, layout, theme: s.settings.theme });
  const [pages, setPages] = useState<{ canvas: HTMLCanvasElement; url: string }[]>([]);
  const [busy, setBusy] = useState(true);
  const m = useMemo(() => shareModel(s, target.scope, target.qty), [s, target]);
  useEffect(() => {
    let live = true;
    let urls: string[] = [];
    setBusy(true);
    const timer = setTimeout(async () => {
      try {
        const canvases = await renderImages(m, o);
        const made = await Promise.all(canvases.map(async (canvas) => ({ canvas, url: URL.createObjectURL(await toPng(canvas)) })));
        urls = made.map((x) => x.url);
        if (live) { setPages(made); setBusy(false); } else urls.forEach((u) => URL.revokeObjectURL(u));
      } catch (e) { if (live) { setBusy(false); toast(e instanceof Error ? e.message : 'The image could not be created.', 'bad'); } }
    }, 150);
    return () => { live = false; clearTimeout(timer); urls.forEach((u) => URL.revokeObjectURL(u)); };
  }, [m, o]);
  const set = (p: Partial<ImageOptions>) => setO((x) => ({ ...x, ...p }));
  const save = async (i: number) => download(await toPng(pages[i].canvas), filename(m, 'png', `${layout === 'detailed' ? '' : `-${layout}`}${pages.length > 1 ? `-${i + 1}` : ''}`));
  return (
    <Dialog title="Create an image" wide onClose={() => setUi({ image: null })}>
      <div className="image-dialog">
        <div className="image-opts">
          <Select showLabel label="Style" value={layout} options={(Object.keys(LAYOUTS) as Layout[]).map((k) => [k, LAYOUTS[k].label] as const)} onChange={(l) => { setLayout(l); setO((x) => ({ ...LAYOUTS[l].options, layout: l, theme: x.theme, title: x.title, notes: x.notes, transparent: x.transparent })); }} />
          <Select showLabel label="Theme" value={o.theme} options={THEMES} onChange={(theme) => set({ theme })} />
          <label className="labelled"><span>Title</span><input value={o.title} maxLength={120} placeholder={m.title} onChange={(e) => set({ title: e.target.value })} /></label>
          <label className="labelled"><span>Notes</span><textarea rows={2} maxLength={600} value={o.notes} onChange={(e) => set({ notes: e.target.value })} /></label>
          <fieldset><legend>Show</legend>{TOGGLES.map(([k, label]) => <label key={k} className="tick"><input type="checkbox" checked={o[k]} onChange={(e) => set({ [k]: e.target.checked })} />{label}</label>)}<label className="tick"><input type="checkbox" checked={o.transparent} onChange={(e) => set({ transparent: e.target.checked })} />Transparent background</label></fieldset>
          <p className="dim">The small image credit always stays, as the wiki’s licence requires.</p>
        </div>
        <div className="image-side">
          <div className="actions">
            {pages.length === 1 && <button type="button" className="primary" disabled={busy} onClick={async () => { if (await copyImage(await toPng(pages[0].canvas))) toast('Image copied to clipboard'); else { await save(0); toast('Windows would not copy the image. Saved it as a PNG.'); } }}><I n="copy" />Copy image</button>}
            <button type="button" className={pages.length > 1 ? 'primary' : ''} disabled={busy || !pages.length} onClick={async () => { for (let i = 0; i < pages.length; i++) await save(i); toast(pages.length > 1 ? `Saved ${pages.length} PNG files` : 'PNG saved'); }}><I n="save" />{pages.length > 1 ? `Download ${pages.length} PNGs` : 'Download PNG'}</button>
          </div>
          <div className={`preview${o.transparent ? ' checker' : ''}`} aria-busy={busy}>
            {pages.map((p, i) => <figure key={p.url}>{pages.length > 1 && <figcaption>Image {i + 1} of {pages.length}<button type="button" className="small" onClick={async () => { if (await copyImage(await toPng(p.canvas))) toast(`Image ${i + 1} copied`); else { await save(i); toast('Saved it as a PNG instead.'); } }}>Copy</button></figcaption>}<img src={p.url} alt={`Preview ${i + 1}`} /></figure>)}
            {!pages.length && <p className="dim">Drawing the image…</p>}
          </div>
        </div>
      </div>
    </Dialog>
  );
}

export function DiscordDialog({ parts }: { parts: string[] }) {
  const [done, setDone] = useState<number[]>([]);
  return (
    <Dialog title={`${parts.length} Discord messages`} onClose={() => setUi({ discord: null })}>
      <p>Discord allows 2,000 characters in a message, so this is split. Copy and send each part in order.</p>
      {parts.map((p, i) => <div className="msg" key={i}><div><b>Part {i + 1}</b> <span className="dim">{full(p.length)} characters</span><button type="button" className={done.includes(i) ? '' : 'primary'} onClick={() => { void copy(p, `Part ${i + 1} copied`); setDone([...done, i]); }}>{done.includes(i) ? 'Copied' : 'Copy'}</button></div><pre>{p}</pre></div>)}
    </Dialog>
  );
}

export function ImportDialog() {
  const [text, setText] = useState('');
  const [found, setFound] = useState<Awaited<ReturnType<typeof decodePlan>> | null>(null);
  const [error, setError] = useState('');
  const [withInv, setWithInv] = useState(false);
  const read = async (t: string) => { setText(t); setError(''); setFound(null); if (!t.trim()) return; try { setFound(await decodePlan(t)); } catch (e) { setError(e instanceof Error ? e.message : 'This plan could not be read.'); } };
  return (
    <Dialog title="Import a shared plan" onClose={() => setUi({ importing: false })}>
      <label className="labelled col"><span>Paste a plan code or the contents of a plan file</span><textarea rows={5} data-focus spellCheck={false} value={text} onChange={(e) => void read(e.target.value)} /></label>
      <label className="file">Or choose a file <input type="file" accept=".json,application/json,text/plain" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; if (f.size > 2_000_000) setError('This file is too large to be a plan.'); else await read(await f.text()); }} /></label>
      {error && <p className="bad" role="alert">{error}</p>}
      {found && <div className="found"><b>{found.plan.name}</b><p>{found.plan.goals.length} {found.plan.goals.length === 1 ? 'goal' : 'goals'}{found.dropped > 0 ? `. ${found.dropped} unknown ${found.dropped === 1 ? 'item was' : 'items were'} left out.` : ''}</p>{found.inventory && <Switch on={withInv} onChange={setWithInv} hint="Your current amounts are replaced. You can undo this.">Replace my inventory with the shared one</Switch>}</div>}
      <div className="actions end"><button type="button" onClick={() => setUi({ importing: false })}>Cancel</button><button type="button" className="primary" disabled={!found} onClick={() => { insertPlan(found!.plan, withInv ? found!.inventory : undefined); setUi({ importing: false }); toast(`Imported ${found!.plan.name}`, 'ok', undo); }}>Import plan</button></div>
    </Dialog>
  );
}
