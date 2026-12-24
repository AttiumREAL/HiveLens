import { Component, useEffect, useRef, type ReactNode } from 'react';
import { getItem } from '../data';
import { useApp, useSaveFailed } from '../state/store';
import { backDetail, closeDetail, dismissToast, setUi, useUi } from '../state/ui';
import { Dialog, I, TooltipLayer } from './base';
import { ItemDetail } from './ItemDetail';
import { DiscordDialog, ImageDialog, ImportDialog } from './Share';

function Drawer({ onCalculate }: { onCalculate: (id: string) => void }) {
  const { details } = useUi();
  const id = details.at(-1);
  const ref = useRef<HTMLElement>(null);
  const from = useRef<Element | null>(null);
  const open = !!id;
  useEffect(() => {
    if (open) { from.current = document.activeElement; return () => { (from.current as HTMLElement | null)?.focus?.(); }; }
  }, [open]);
  useEffect(() => { ref.current?.scrollTo(0, 0); ref.current?.focus(); }, [id]);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]')) { e.preventDefault(); backDetail(); } };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [open]);
  if (!id) return null;
  return (
    <>
      <div className="scrim" onClick={closeDetail} />
      <aside className="drawer" ref={ref} tabIndex={-1} role="dialog" aria-label={getItem(id).name}>
        <div className="drawer-bar">{details.length > 1 ? <button type="button" className="ghost" onClick={backDetail}><I n="back" />{getItem(details.at(-2)!).name}</button> : <span />}<button type="button" className="ghost sq" aria-label="Close details" onClick={closeDetail}><I n="close" /></button></div>
        <ItemDetail key={id} id={id} onCalculate={(x) => { closeDetail(); onCalculate(x); }} />
      </aside>
    </>
  );
}

export function Overlays({ onCalculate }: { onCalculate: (id: string) => void }) {
  const ui = useUi();
  const failed = useSaveFailed();
  const { theme, density, reducedMotion } = useApp().settings;
  useEffect(() => { Object.assign(document.documentElement.dataset, { theme, density, motion: reducedMotion ? 'off' : 'on' }); }, [theme, density, reducedMotion]);
  return (
    <>
      {failed && <div className="banner" role="alert"><I n="warn" />Changes are not being saved. Export a backup from Settings before you exit.</div>}
      <Drawer onCalculate={onCalculate} />
      {ui.image && <ImageDialog target={ui.image} />}
      {ui.discord && <DiscordDialog parts={ui.discord} />}
      {ui.importing && <ImportDialog />}
      {ui.confirm && <Dialog title={ui.confirm.title} onClose={() => setUi({ confirm: null })}><p>{ui.confirm.body}</p><div className="actions end"><button type="button" data-focus={!ui.confirm.safe || undefined} onClick={() => setUi({ confirm: null })}>Cancel</button><button type="button" className={ui.confirm.safe ? 'primary' : 'danger'} data-focus={ui.confirm.safe || undefined} onClick={() => { const { run } = ui.confirm!; setUi({ confirm: null }); run(); }}>{ui.confirm.action}</button></div></Dialog>}
      <TooltipLayer />
      <div className="toasts" role="status" aria-live="polite">{ui.toasts.map((t) => <div key={t.id} className={`toast ${t.tone}`}><I n={t.tone === 'ok' ? 'check' : 'warn'} size={16} /><span>{t.text}</span>{t.undo && <button type="button" className="link" onClick={() => { t.undo!(); dismissToast(t.id); }}>Undo</button>}<button type="button" className="ghost sq" aria-label="Dismiss" onClick={() => dismissToast(t.id)}><I n="close" size={14} /></button></div>)}</div>
    </>
  );
}

export class Safe extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    if (!this.state.error) return this.props.children;
    return <div className="crash"><h1>This view stopped working</h1><p>Your saved plans are not affected. Reload to continue.</p><pre>{this.state.error.message}</pre><button type="button" className="primary" onClick={() => location.reload()}>Reload</button></div>;
  }
}
