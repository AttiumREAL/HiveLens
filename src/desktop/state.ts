/** Desktop-only data, stored next to the planner's own: settings, scan history and the session tracker. */
import { useSyncExternalStore } from 'react';
import { onExternalChange, readAll, write } from '../platform';
import type { Counts } from '../types';
import { cleanCounts } from '../storage/schema';
import { cleanConfig, defaults, type DesktopConfig } from './config';
import { native, on, type LiveNews, type LiveState, type NewVersion, type Outcome, type Progress, type Status } from './native';
import { cleanScans, type ReviewRow, type ScanRecord } from './scans';

export interface Session { startedAt: number; base: Counts }
export interface Review { outcome: Outcome; rows: ReviewRow[]; untracked: string[]; noAmount: string[] }
export interface Live { state: LiveState; honey: number | null; recent: { item: string; n: number; at: number }[] }
interface Desktop {
  config: DesktopConfig; scans: ScanRecord[]; session: Session | null; status: Status; shortcutErrors: Record<string, string>;
  /** Not stored. */ progress: Progress | null; review: Review | null; choose: 'none' | 'several' | null; problem: string | null; live: Live; update: NewVersion | null;
}
const idle: Status = { attached: false, title: '', exe: '', expanded: false, hidden: false, visible: false, clickThrough: false, scanning: false, fullscreen: false };
let d: Desktop = { config: defaults(), scans: [], session: null, status: idle, shortcutErrors: {}, progress: null, review: null, choose: null, problem: null, update: null, live: { state: 'off', honey: null, recent: [] } };
const listeners = new Set<() => void>();
export const setDesktop = (p: Partial<Desktop>) => { d = { ...d, ...p }; listeners.forEach((l) => l()); };
export const getDesktop = () => d;
export const useDesktop = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, getDesktop);

/** Newest first. The same item picked up again within a minute adds to its line. */
function showLive(l: LiveNews) {
  let recent = d.live.recent;
  for (const g of l.gains ?? []) { const old = recent.find((r) => r.item === g.id && Date.now() - r.at < 60_000); recent = [{ item: g.id, n: g.n + (old?.n ?? 0), at: Date.now() }, ...recent.filter((r) => r !== old)].slice(0, 6); }
  setDesktop({ live: { state: l.state, honey: l.honey ?? d.live.honey, recent } });
}
const cleanSession = (v: unknown): Session | null => { const s = v as Session | null; return s && typeof s.startedAt === 'number' ? { startedAt: s.startedAt, base: cleanCounts(s.base) } : null; };
let timer = 0;
/** Sliders change many times a second, so writes are gathered. */
export function setConfig<K extends keyof DesktopConfig>(group: K, p: Partial<DesktopConfig[K]>) {
  setDesktop({ config: { ...d.config, [group]: { ...d.config[group], ...p } } });
  clearTimeout(timer);
  timer = window.setTimeout(() => void write({ desktop: d.config }), 60);
}
export const replaceConfig = (v: unknown) => { setDesktop({ config: cleanConfig(v) }); void write({ desktop: d.config }); };
export const setScans = (scans: ScanRecord[]) => { setDesktop({ scans }); void write({ scans }); };
export const setSession = (session: Session | null) => { setDesktop({ session }); void write({ session }); };

export async function initDesktop() {
  const raw = await readAll();
  setDesktop({ config: cleanConfig(raw.desktop), scans: cleanScans(raw.scans), session: cleanSession(raw.session), status: await native.status(), shortcutErrors: await native.shortcutErrors() });
  onExternalChange((v) => setDesktop({ ...('desktop' in v && { config: cleanConfig(v.desktop) }), ...('scans' in v && { scans: cleanScans(v.scans) }), ...('session' in v && { session: cleanSession(v.session) }) }));
  on('live', showLive);
  on('status', (status) => setDesktop({ status }));
  on('shortcuts', (shortcutErrors) => setDesktop({ shortcutErrors }));
}
