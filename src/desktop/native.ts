/** Calls into the desktop program. */
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { ScanOptions } from './config';

export interface Status { attached: boolean; title: string; exe: string; expanded: boolean; hidden: boolean; visible: boolean; clickThrough: boolean; scanning: boolean; fullscreen: boolean }
export interface Win { hwnd: string; title: string; exe: string; width: number; height: number; roblox: boolean }
export interface Box { x: number; y: number; w: number; h: number }
export type Level = 'high' | 'review' | 'failed';
export interface Reading { id: string | null; name: string; text: string; quantity: number | null; cap: number | null; no_quantity: boolean; partial: boolean; confidence: number; level: Level; why: string; rect: Box }
export interface Merged extends Reading { seen: number; conflict: boolean; crop?: string }
export type ScanMode = 'auto' | 'assisted' | 'single' | 'pictures';
export interface Outcome { mode: ScanMode; ms: number; captures: number; complete: boolean; note: string; items: Merged[] }
export interface Progress { step: string; captures: number; recognised: number; uncertain: number; current: string | null; current_name: string; mode?: ScanMode; fraction: number | null; paused: boolean }
export interface Layout { scale: number; cell_x: number; strip_x: number; strip_right: number; rows: { top: number; bottom: number; cut_top: boolean; cut_bottom: boolean }[]; thumb: { track_top: number; track_bottom: number; top: number; bottom: number } | null; panel: Box }
export interface Shot { image: string; width: number; height: number; frame: { layout: Layout | null; readings: Reading[] }; egg: Box | null }

export type LiveState = 'off' | 'waiting' | 'watching';
/** `gains` and `honey` are only there when something new was read. */
export interface LiveNews { state: LiveState; honey?: number; gains?: { id: string; n: number }[] }
export interface NewVersion { version: string; current: string; notes: string }
/** One bubble. `tail` is where the bee's middle is, in the bubble page's own pixels. */
export interface Say { text: string; tail: number; below: boolean; still: boolean; /** Only its place changed. */ moved: boolean }
interface Events { say: Say | null; 'bee-talk': null; status: Status; shortcuts: Record<string, string>; store: Record<string, unknown>; restore: null; 'target-closed': null; 'choose-window': 'none' | 'several'; action: 'scan' | 'top' | 'missing'; goto: string; moved: { along: number; x: number; y: number; width: number; height: number }; 'scan-progress': Progress; 'scan-done': Outcome; 'scan-failed': { text: string; cancelled: boolean; mode: ScanMode }; live: LiveNews; menu: { open: boolean; x: number | null; y: number | null; side: 'left' | 'right' | null }; 'update-progress': number | null; 'update-note': string | null; 'bee-moved': { left: number; top: number } }
/** Returns a function that stops listening. */
export function on<K extends keyof Events>(name: K, cb: (v: Events[K]) => void) {
  const off = listen<Events[K]>(name, (e) => cb(e.payload));
  return () => { void off.then((f) => f()); };
}

export const native = {
  storeAll: () => invoke<Record<string, unknown>>('store_all'),
  storeSet: (values: Record<string, unknown>) => invoke<void>('store_set', { values }),
  windows: () => invoke<Win[]>('windows'),
  attach: (hwnd: string) => invoke<void>('attach', { hwnd }),
  status: () => invoke<Status>('status'),
  act: (name: string) => invoke<void>('action', { name }),
  overlay: (p: { expanded?: boolean; hidden?: boolean; typing?: boolean; clickThrough?: boolean }) => invoke<void>('set_overlay', p),
  drag: (resize: boolean) => invoke<void>('drag_overlay', { resize }),
  showPlanner: (hash = '') => invoke<void>('show_planner', { hash }),
  window: (name: 'minimise' | 'maximise' | 'close' | 'drag') => invoke<void>('window_action', { name }),
  shortcutErrors: () => invoke<Record<string, string>>('shortcut_errors'),
  pauseShortcuts: (on: boolean) => invoke<void>('pause_shortcuts', { on }),
  saveFile: (name: string, data: string) => invoke<boolean>('save_file', { name, data }),
  openUrl: (url: string) => invoke<void>('open_url', { url }),
  openDataFolder: () => invoke<void>('open_data_folder'),
  notify: (title: string, body: string) => invoke<void>('notify', { title, body }),
  scan: (mode: ScanMode, options: ScanOptions) => invoke<void>('scan_start', { mode, options }),
  stopScan: (finish: boolean) => invoke<void>('scan_stop', { finish }),
  pictures: (images: string[], options: ScanOptions) => invoke<Outcome>('scan_pictures', { images, options }),
  snapshot: (options: ScanOptions) => invoke<Shot>('snapshot', { options }),
  updateCheck: () => invoke<NewVersion | null>('update_check'),
  updateInstall: () => invoke<void>('update_install'),
  updateNote: (version: string | null) => invoke<void>('update_note', { version }),
  menuState: () => invoke<boolean>('menu_state'),
  toggleMenu: () => invoke<void>('toggle_menu'),
  hideMenu: () => invoke<void>('hide_menu'),
  buddyDrag: () => invoke<void>('buddy_drag'),
  buddyMenu: () => invoke<void>('buddy_menu'),
  say: (text: string, still: boolean) => invoke<void>('buddy_say', { text, still }),
  quiet: () => invoke<void>('buddy_quiet'),
  /** Asks for the last words again. */
  said: () => invoke<void>('buddy_said'),
  about: () => invoke<{ version: string; portable: boolean; folder: string; since: number }>('about'),
};
export const errorText = (e: unknown) => (typeof e === 'string' ? e : e instanceof Error ? e.message : 'Something went wrong');
export const toBase64 = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] ?? ''); r.onerror = () => no(new Error('The file could not be read.')); r.readAsDataURL(b); });
