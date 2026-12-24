import { useSyncExternalStore } from 'react';
import type { Scope } from '../checklist/model';

/** Short-lived interface state: never saved, never shared between windows. */
export interface Toast { id: number; text: string; tone: 'ok' | 'bad'; undo?: () => void }
export interface Confirm { title: string; body: string; action: string; run: () => void; /** For steps that lose nothing. */ safe?: boolean }
export interface ShareTarget { scope: Scope; qty: number }
interface Ui { details: string[]; toasts: Toast[]; confirm: Confirm | null; image: ShareTarget | null; discord: string[] | null; importing: boolean; help: boolean }
let ui: Ui = { details: [], toasts: [], confirm: null, image: null, discord: null, importing: false, help: false };
const listeners = new Set<() => void>();
export const setUi = (p: Partial<Ui>) => { ui = { ...ui, ...p }; listeners.forEach((l) => l()); };
export const getUi = () => ui;
export const useUi = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, getUi);

/** Detail panels stack, so following ingredient links never loses the page underneath. */
export const openDetail = (id: string) => { if (ui.details.at(-1) !== id) setUi({ details: [...ui.details, id] }); };
export const backDetail = () => setUi({ details: ui.details.slice(0, -1) });
export const closeDetail = () => setUi({ details: [] });

let nextId = 1;
export function toast(text: string, tone: Toast['tone'] = 'ok', undo?: () => void) {
  const id = nextId++;
  setUi({ toasts: [...ui.toasts, { id, text, tone, undo }].slice(-3) });
  setTimeout(() => dismissToast(id), undo || tone === 'bad' ? 7000 : 3000);
}
export const dismissToast = (id: number) => setUi({ toasts: ui.toasts.filter((t) => t.id !== id) });
export const confirm = (c: Confirm) => setUi({ confirm: c });
