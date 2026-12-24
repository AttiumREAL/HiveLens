import { useEffect, useState } from 'react';
import { I } from '../components/base';
import { native } from './native';

export function Slider({ label, value, min, max, step = 1, unit = '', onChange }: { label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (n: number) => void }) {
  return <label className="labelled slider"><span>{label}</span><span className="slide"><input type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} /><output>{value}{unit}</output></span></label>;
}
export function Presets({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return <div className="chips" role="group" aria-label="Opacity presets">{[100, 90, 75, 50, 25].map((p) => <button type="button" key={p} aria-pressed={p === value} onClick={() => onChange(p)}>{p}%</button>)}</div>;
}
export function Colour({ label, value, fallback, onChange }: { label: string; value: string; fallback: string; onChange: (v: string) => void }) {
  return <div className="labelled"><span>{label}</span><span className="slide"><input type="color" aria-label={label} value={value || fallback} onChange={(e) => onChange(e.target.value)} /><button type="button" className="small" disabled={!value} onClick={() => onChange('')}>Use theme</button></span></div>;
}

const NAMES: Record<string, string> = { Space: 'Space', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Insert: 'Insert', Delete: 'Delete', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', Minus: '-', Equal: '=', Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Backquote: '`' };
/** Null while only modifiers are held, or when the key alone would get in the way of typing. */
export function keysOf(e: Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>): string | null {
  const key = /^Key([A-Z])$/.exec(e.code)?.[1] ?? /^Digit(\d)$/.exec(e.code)?.[1] ?? /^(F\d{1,2})$/.exec(e.code)?.[1] ?? NAMES[e.code];
  if (!key) return null;
  const mods = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Super'].filter(Boolean);
  if (!mods.some((m) => m !== 'Shift') && !/^F\d/.test(key)) return null;
  return [...mods, key].join('+');
}
export function ShortcutField({ label, value, error, onChange }: { label: string; value: string; error?: string; onChange: (v: string) => void }) {
  const [listening, setListening] = useState(false);
  useEffect(() => {
    if (!listening) return;
    void native.pauseShortcuts(true);
    const key = (e: KeyboardEvent) => {
      e.preventDefault(); e.stopPropagation();
      if (e.key === 'Escape') { setListening(false); return; }
      const k = keysOf(e);
      if (k) { onChange(k); setListening(false); }
    };
    const stop = () => setListening(false);
    addEventListener('keydown', key, true); addEventListener('blur', stop);
    return () => { removeEventListener('keydown', key, true); removeEventListener('blur', stop); void native.pauseShortcuts(false); };
  }, [listening]); // eslint-disable-line react-hooks/exhaustive-deps -- onChange belongs to the row that started listening
  return (
    <li><span className="grow">{label}{error && value && <small className="bad" role="alert">{error}</small>}</span>
      <button type="button" className="small keyfield" aria-label={`Shortcut for: ${label}`} onClick={() => setListening(!listening)}>{listening ? 'Press the keys…' : value || 'Off'}</button>
      <button type="button" className="ghost sq" aria-label={`Turn off the shortcut for: ${label}`} title="Turn off" disabled={!value} onClick={() => onChange('')}><I n="close" size={14} /></button></li>
  );
}
