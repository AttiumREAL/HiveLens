/** Settings of the desktop program. The Rust side reads the same object, see src-tauri/src/config.rs. */
import type { Box } from './native';

export interface Look { opacity: number; background: number; text: number; border: number }
export type Edge = 'left' | 'right' | 'top' | 'bottom' | 'free';
export type TabLabel = 'plan' | 'bss' | 'logo' | 'custom' | 'progress';
/** Parts of the game window, as fractions of its size. */
export interface Calibration { id: string; name: string; width: number; height: number; egg?: [number, number]; panel?: Box; icon?: Box; label?: Box; quantity?: Box }
export interface DesktopConfig {
  general: { autostart: boolean; startHidden: boolean; closeToTray: boolean; minimiseToTray: boolean; /** Look for a new version at start. */ updates: boolean; skipVersion: string};
  window: Look & { alwaysOnTop: boolean; lock: boolean; /** Rises when a default changes. */ v: number; borderless: boolean; clickThrough: boolean; scale: number; compact: boolean };
  overlay: Look & {
    edge: Edge; along: number; inset: number; x: number; y: number; width: number; height: number; tabLength: number; tabWidth: number; scale: number; snap: boolean; lock: boolean;
    alwaysOnTop: boolean; autoAttach: boolean; hideUnfocused: boolean; minimiseMain: boolean; rememberExpanded: boolean; expanded: boolean; apps: string[];
    tabOpacity: number; label: TabLabel; custom: string; showProgress: boolean; bg: string; accent: string; fontSize: number; iconSize: number; radius: number; compact: boolean; borders: boolean; shadow: boolean; comb: boolean; speed: number;
    expandOn: 'click' | 'hover'; autoCollapse: boolean; collapseDelay: number; pinned: boolean; rememberGoal: boolean; goal: string; view: 'direct' | 'raw' | 'process'; missing: boolean;
  };
  live: { on: boolean };
  /** The bee that opens the menu. Its place is in screen pixels. */
  buddy: { on: boolean; openAtStart: boolean; met: boolean; placed: boolean; left: number; top: number; /** How often it says something. */ talk: 'off' | 'sometimes' | 'often'; /** The first day with HiveLens, 0 until it is known. */ since: number };
  scan: { start: 'assisted' | 'auto'; autoAllowed: boolean; notches: number; delayMs: number; threshold: number; maxSeconds: number; maxCaptures: number; maxRetries: number; autoApply: boolean; keepPictures: boolean; profile: string; profiles: Calibration[] };
  shortcuts: Record<ShortcutId, string>;
  notify: { requirement: boolean; goalReady: boolean; allRaw: boolean; craftable: boolean; updated: boolean };
}
export const SHORTCUTS = [
  ['overlay', 'Attach or detach the overlay', 'Ctrl+Alt+P'], ['expand', 'Expand or collapse the checklist', 'Ctrl+Alt+B'], ['scan', 'Start an inventory scan', 'Ctrl+Alt+I'], ['top', 'Turn always on top on or off', 'Ctrl+Alt+O'],
  ['click', 'Turn click-through on or off', 'Ctrl+Alt+T'], ['missing', 'Show missing items only', 'Ctrl+Alt+M'], ['hide', 'Hide or show the overlay', 'Ctrl+Alt+H'], ['restore', 'Bring back windows, visibility and clicks', 'Ctrl+Alt+R'],
] as const;
export type ShortcutId = (typeof SHORTCUTS)[number][0];

const solid: Look = { opacity: 100, background: 100, text: 100, border: 100 };
export const defaults = (): DesktopConfig => ({
  general: { autostart: false, startHidden: true, closeToTray: true, minimiseToTray: false, updates: true, skipVersion: '' },
  window: { ...solid, alwaysOnTop: false, v: 2, lock: false, borderless: true, clickThrough: false, scale: 100, compact: false },
  overlay: {
    ...solid, background: 90, edge: 'right', along: 0.17, inset: 0, x: 0.6, y: 0.2, width: 300, height: 460, tabLength: 118, tabWidth: 34, scale: 100, snap: true, lock: false,
    alwaysOnTop: true, autoAttach: false, hideUnfocused: true, minimiseMain: false, rememberExpanded: false, expanded: false, apps: [],
    tabOpacity: 85, label: 'plan', custom: '', showProgress: true, bg: '', accent: '', fontSize: 13, iconSize: 26, radius: 12, compact: false, borders: true, shadow: false, comb: true, speed: 140,
    expandOn: 'click', autoCollapse: false, collapseDelay: 4, pinned: false, rememberGoal: true, goal: '', view: 'direct', missing: false,
  },
  live: { on: false },
  buddy: { on: true, openAtStart: false, met: false, placed: false, left: 0, top: 0, talk: 'sometimes', since: 0 },
  scan: { start: 'auto', autoAllowed: false, notches: 2, delayMs: 180, threshold: 75, maxSeconds: 90, maxCaptures: 150, maxRetries: 3, autoApply: false, keepPictures: false, profile: '', profiles: [] },
  shortcuts: Object.fromEntries(SHORTCUTS.map(([id, , k]) => [id, k])) as Record<ShortcutId, string>,
  notify: { requirement: false, goalReady: true, allRaw: true, craftable: false, updated: true },
});

/** Allowed range for every number, so a damaged or imported file can never hide a window. */
const RANGE: Record<string, [number, number]> = {
  opacity: [10, 100], background: [0, 100], text: [40, 100], border: [0, 100], tabOpacity: [20, 100], along: [0, 1], inset: [0, 400], x: [0, 1], y: [0, 1], width: [200, 900], height: [140, 1400], tabLength: [60, 260], tabWidth: [22, 80], scale: [50, 200],
  fontSize: [10, 22], iconSize: [14, 56], radius: [0, 28], speed: [0, 500], collapseDelay: [1, 60], left: [-1e5, 1e5], top: [-1e5, 1e5], since: [0, 1e14], notches: [1, 8], delayMs: [80, 1500], threshold: [50, 95], maxSeconds: [15, 600], maxCaptures: [10, 1000], maxRetries: [0, 10],
};
const CHOICES: Record<string, readonly string[]> = { edge: ['left', 'right', 'top', 'bottom', 'free'], label: ['plan', 'bss', 'logo', 'custom', 'progress'], expandOn: ['click', 'hover'], start: ['assisted', 'auto'], talk: ['off', 'sometimes', 'often'], view: ['direct', 'raw', 'process'] };
const COLOUR = /^(#[0-9a-f]{6})?$/i;
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const box = (v: unknown): Box | undefined => { const b = obj(v); const n = [b.x, b.y, b.w, b.h]; return n.every((x) => typeof x === 'number' && x >= 0 && x <= 1) && (b.w as number) > 0 && (b.h as number) > 0 ? { x: n[0] as number, y: n[1] as number, w: n[2] as number, h: n[3] as number } : undefined; };

function cleanProfile(v: unknown): Calibration | null {
  const p = obj(v);
  if (typeof p.id !== 'string' || typeof p.name !== 'string' || typeof p.width !== 'number' || typeof p.height !== 'number') return null;
  const egg = Array.isArray(p.egg) && p.egg.length === 2 && p.egg.every((x) => typeof x === 'number' && x >= 0 && x <= 1) ? (p.egg as [number, number]) : undefined;
  return { id: p.id.slice(0, 40), name: p.name.slice(0, 60), width: p.width, height: p.height, egg, panel: box(p.panel), icon: box(p.icon), label: box(p.label), quantity: box(p.quantity) };
}
/** Accepts anything stored or imported and returns settings the program can trust. */
export function cleanConfig(raw: unknown): DesktopConfig {
  const d = defaults() as unknown as Record<string, Obj>;
  const r = obj(raw);
  for (const [group, values] of Object.entries(d)) {
    const from = obj(r[group]);
    for (const [k, or] of Object.entries(values)) {
      const v = from[k];
      if (typeof v !== typeof or || v === null) continue;
      if (typeof v === 'number') { const [lo, hi] = RANGE[k] ?? [0, 1e6]; if (Number.isFinite(v)) values[k] = Math.min(hi, Math.max(lo, v)); }
      else if (typeof v === 'string') { if (group === 'shortcuts') values[k] = v.slice(0, 60); else if (CHOICES[k] ? CHOICES[k].includes(v) : k === 'bg' || k === 'accent' ? COLOUR.test(v) : true) values[k] = v.slice(0, 60); }
      else if (typeof v === 'boolean') values[k] = v;
      else if (k === 'apps' && Array.isArray(v)) values[k] = v.filter((x) => typeof x === 'string').slice(0, 20);
      else if (k === 'profiles' && Array.isArray(v)) values[k] = v.map(cleanProfile).filter(Boolean).slice(0, 30);
    }
  }
  // Settings from before the slim title bar became the default.
  if (obj(r.window).v !== 2) d.window.borderless = true;
  d.window.v = 2;
  return d as unknown as DesktopConfig;
}

export interface ScanOptions { maxSeconds: number; maxCaptures: number; maxRetries: number; notches: number; delayMs: number; threshold: number; egg?: [number, number]; panel?: Box; manual?: { panel: Box; icon: Box; name: Box; quantity: Box } }
/** `size` is the picture or game window the calibration has to be scaled to. */
export function scanOptions(c: DesktopConfig['scan'], size?: { width: number; height: number }, profile = c.profiles.find((p) => p.id === c.profile)): ScanOptions {
  const o: ScanOptions = { maxSeconds: c.maxSeconds, maxCaptures: c.maxCaptures, maxRetries: c.maxRetries, notches: c.notches, delayMs: c.delayMs, threshold: c.threshold / 100 };
  if (!profile || !size) return o;
  const at = (b: Box): Box => ({ x: Math.round(b.x * size.width), y: Math.round(b.y * size.height), w: Math.round(b.w * size.width), h: Math.round(b.h * size.height) });
  if (profile.egg) o.egg = [Math.round(profile.egg[0] * size.width), Math.round(profile.egg[1] * size.height)];
  if (profile.panel) o.panel = at(profile.panel);
  if (profile.panel && profile.icon && profile.label && profile.quantity) o.manual = { panel: at(profile.panel), icon: at(profile.icon), name: at(profile.label), quantity: at(profile.quantity) };
  return o;
}
