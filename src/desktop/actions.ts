import { db, getItem } from '../data';
import { setInventory } from '../state/actions';
import { fromGame, getState } from '../state/store';
import { confirm, toast } from '../state/ui';
import { full } from '../utils/format';
import { go } from '../planner/route';
import { scanOptions, type ScanOptions } from './config';
import { errorText, native, toBase64, type LiveNews, type Outcome, type ScanMode } from './native';
import { applyRows, MAX_SCANS, notices, noticeText, record, revert, reviewRows, usable, type ReviewRow } from './scans';
import { getDesktop, setConfig, setDesktop, setScans } from './state';

export const itemName = (id: string) => getItem(id).name;

/** Calibrated places are stored as fractions, so they need the game's current size. */
export async function liveOptions(): Promise<ScanOptions> {
  const { config, status } = getDesktop();
  if (!config.scan.profile) return scanOptions(config.scan);
  const wins = await native.windows();
  const w = wins.find((x) => status.attached && x.title === status.title && x.exe === status.exe) ?? wins.find((x) => x.roblox);
  return scanOptions(config.scan, w);
}
export async function startScan(mode: ScanMode = getDesktop().config.scan.start) {
  const { config } = getDesktop();
  if (mode === 'auto' && !config.scan.autoAllowed) {
    confirm({
      safe: true, title: 'Let the scan use your mouse?', action: 'Allow and start',
      body: 'It moves your mouse for a few seconds: it clicks the egg button if your inventory is closed, and scrolls through the list. Move the mouse or press Esc to stop. It never plays the game. Roblox’s rules do not say whether this is allowed, so use it at your own risk. A guided scan, where you scroll yourself, sends no input at all.',
      run: () => { setConfig('scan', { autoAllowed: true }); void startScan('auto'); },
    });
    return;
  }
  setDesktop({ problem: null, review: null });
  try { await native.scan(mode, await liveOptions()); } catch (e) { setDesktop({ problem: errorText(e) }); toast(errorText(e), 'bad'); }
}

/** An automatic scan that could not finish offers the way that always works. */
export function suggestGuided(problem: string) {
  setDesktop({ progress: null, problem });
  confirm({ safe: true, title: 'The automatic scan did not work', action: 'Start guided scan', body: `${problem.replace(/\.$/, '')}. Try a guided scan: open your inventory in Roblox and scroll slowly from top to bottom while the planner reads.`, run: () => void startScan('assisted') });
  void native.showPlanner();
}
export const liveNames = (l: { item: string; n: number }[]) => l.map((r) => `+${full(r.n)} ${itemName(r.item)}`).join(', ');
export function setLive(on: boolean) {
  setConfig('live', { on });
  toast(on ? 'Live tracking is on. Pickups and honey are counted while you play.' : 'Live tracking is off');
}
/** Adds what the game says was picked up, and takes over its honey total. */
export function receiveLive({ gains = [], honey }: LiveNews) {
  if (!gains.length && honey === undefined) return;
  fromGame((c) => { const next = { ...c }; for (const g of gains) next[g.id] = (next[g.id] ?? 0) + g.n; if (honey !== undefined) next.honey = honey; return next; });
}

const IMAGE = /\.(png|jpe?g|webp|bmp)$/i;
export async function importPictures(files: File[]) {
  const list = files.filter((f) => f.type.startsWith('image/') || IMAGE.test(f.name)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  if (!list.length) { toast('There are no pictures in that selection.', 'bad'); return; }
  if (list.length > 60) { toast('Import up to 60 pictures at a time.', 'bad'); return; }
  setDesktop({ problem: null, review: null, progress: { step: 'Reading pictures', captures: 0, recognised: 0, uncertain: 0, current: null, current_name: '', fraction: 0, paused: false, mode: 'pictures' } });
  try {
    const { scan } = getDesktop().config;
    let size: { width: number; height: number } | undefined;
    if (scan.profile) { const b = await createImageBitmap(list[0]); size = { width: b.width, height: b.height }; b.close(); }
    receive(await native.pictures(await Promise.all(list.map(toBase64)), scanOptions(scan, size)));
  } catch (e) { setDesktop({ problem: errorText(e) }); } finally { setDesktop({ progress: null }); }
}

/** Shows what a scan found. Nothing is saved until the user accepts, unless they chose to apply sure readings at once. */
export function receive(outcome: Outcome) {
  const review = { outcome, ...reviewRows(outcome.items, getState().inventory) };
  setDesktop({ progress: null, problem: null, review });
  const doubtful = review.rows.some((r) => r.level !== 'high');
  if (getDesktop().config.scan.autoApply && !doubtful && review.rows.some(usable)) { applyReview(); return; }
  go('scanner');
  if (outcome.mode !== 'pictures') void native.showPlanner();
}
export const editRow = (key: string, p: Partial<ReviewRow>) => {
  const { review } = getDesktop();
  if (review) setDesktop({ review: { ...review, rows: review.rows.map((r) => (r.key === key ? { ...r, ...p, before: p.id ? getState().inventory[p.id] ?? 0 : r.before } : r)) } });
};
export function applyReview() {
  const { review, scans, config } = getDesktop();
  if (!review) return;
  const before = getState().inventory;
  const result = applyRows(before, review.rows);
  const r = record(review.outcome, review.rows, before, result);
  if (config.scan.keepPictures) r.pictures = Object.fromEntries(review.rows.filter((x) => x.crop && (x.level !== 'high' || result.changes.some((c) => c.item === x.id))).map((x) => [x.id ?? x.name, x.crop!]));
  if (result.changes.length) setInventory(result.inventory, 'inventory scan');
  // Pictures are large, so only the newest scans keep them.
  setScans([r, ...scans].slice(0, MAX_SCANS).map((s, i) => { if (i < 5 || !s.pictures) return s; const { pictures: _old, ...rest } = s; return rest; }));
  setDesktop({ review: null });
  const text = result.changes.length ? `${full(result.changes.length)} ${result.changes.length === 1 ? 'amount' : 'amounts'} updated from the scan` : 'The scan matches your inventory';
  toast(text, 'ok', result.changes.length ? undoLastScan : undefined);
  if (config.notify.updated && !document.hasFocus()) void native.notify('Inventory updated', text);
}
export const lastScan = () => getDesktop().scans.find((s) => !s.undone && s.changes.length > 0);
export function undoLastScan() {
  const last = lastScan();
  if (!last) return;
  setInventory(revert(getState().inventory, last), 'undo inventory scan');
  setScans(getDesktop().scans.map((s) => (s === last ? { ...s, undone: true } : s)));
  toast('The scan’s changes were taken back');
}

/** Tells the user what the new amounts make possible. */
export function announce(before: ReturnType<typeof getState>, after: ReturnType<typeof getState>) {
  const { notify } = getDesktop().config;
  if (!notify.requirement && !notify.goalReady && !notify.allRaw && !notify.craftable) return;
  const text = noticeText(notices(db, before, after, notify.craftable), itemName);
  const lines = (['goalReady', 'allRaw', 'requirement', 'craftable'] as const).filter((k) => notify[k] && text[k]).map((k) => text[k]);
  if (!lines.length) return;
  if (document.hasFocus()) lines.forEach((l) => toast(l)); else void native.notify('HiveLens', lines.join('\n'));
}
