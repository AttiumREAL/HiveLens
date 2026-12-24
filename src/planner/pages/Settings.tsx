import { lazy, Suspense, type ReactNode } from 'react';
import type { Settings } from '../../types';
import { download } from '../../platform';
import { allItems, DB_VERSION, db, getItem } from '../../data';
import { setObtain, setSettings } from '../../state/actions';
import { getState, patch, useApp } from '../../state/store';
import { confirm, openDetail, toast } from '../../state/ui';
import { cleanSettings, defaultState, sanitize } from '../../storage/schema';
import { NumField, Panel, PicButton, Select, Switch } from '../../components/base';
import { NameLink } from '../../components/recipe';
import { CREDIT } from '../../sharing/image';

const FORMATS = { settings: 'bss-crafting-planner/settings', backup: 'bss-crafting-planner/backup' };
async function readFile(f: File | undefined) {
  if (!f) return;
  try {
    if (f.size > 20_000_000) throw new Error('This file is too large.');
    const j = JSON.parse(await f.text()) as { format?: string; settings?: unknown; state?: unknown };
    if (j.format === FORMATS.settings) { const before = getState().settings; patch({ settings: cleanSettings(j.settings) }); toast('Settings imported', 'ok', () => patch({ settings: before })); }
    else if (j.format === FORMATS.backup) confirm({ title: 'Restore this backup?', body: 'It replaces your current plans, checklists, inventory and settings.', action: 'Restore backup', run: () => { const before = getState(); patch(sanitize(j.state), 'restore backup'); toast('Backup restored', 'ok', () => patch(before, 'undo restore')); } });
    else throw new Error('This is not a settings or backup file.');
  } catch (e) { toast(e instanceof SyntaxError ? 'This file is not valid JSON.' : (e as Error).message, 'bad'); }
}

export type SettingsPart = 'appearance' | 'calculations' | 'time' | 'direct' | 'data' | 'keys' | 'about';
const Sections = lazy(() => import('../../desktop/DesktopSettings'));

export function SettingsPage() {
  const s = useApp();
  const v = s.settings;
  const set = (p: Partial<Settings>) => setSettings(p);
  const recipes = [...db.recipes.values()].flat().length;
  const parts: Record<SettingsPart, ReactNode> = {
    appearance: (
      <Panel title="Appearance">
        <Select showLabel label="Theme" value={v.theme} onChange={(theme) => set({ theme })} options={[['dark', 'Dark'], ['light', 'Light'], ['wiki', 'Wiki green']]} />
        <Select showLabel label="Spacing" value={v.density} onChange={(density) => set({ density })} options={[['comfortable', 'Roomy'], ['cosy', 'Standard'], ['compact', 'Compact']]} />
        <Switch on={v.reducedMotion} onChange={(x) => set({ reducedMotion: x })} hint="Your system setting is followed as well.">Reduce motion</Switch>
        <Switch on={v.abbreviate} onChange={(x) => set({ abbreviate: x })} hint="Shows 2.5M instead of 2,500,000. Hover to see the full number.">Shorten large numbers</Switch>
      </Panel>
    ),
    calculations: (
      <Panel title="Calculations">
        <Switch on={v.useInventory} onChange={(x) => set({ useInventory: x })} hint="Missing materials, crafting order and the shopping list take off what you own.">Use my inventory</Switch>
        <Switch on={v.ownedGoals} onChange={(x) => set({ ownedGoals: x })} hint="If you own 2 Glue and want 10, only 8 are crafted.">Count finished items I own toward goals</Switch>
        <Switch on={v.syncChecklist} onChange={(x) => set({ syncChecklist: x })} hint="Checking an entry changes your inventory, and the other way round. When off, each checklist keeps its own counts.">Link checklists to my inventory</Switch>
      </Panel>
    ),
    time: (
      <Panel title="Crafting time" open={false}>
        <p className="dim">The Blender takes 5 minutes for each item and only runs while you play, unless you have the Offline Voucher.</p>
        <Switch on={v.offlineVoucher} onChange={(x) => set({ offlineVoucher: x })}>I have the Offline Voucher</Switch>
        <label className="labelled"><span>Hours played per day</span><input type="number" min={0} max={24} step={0.5} value={v.dailyHours} disabled={v.offlineVoucher} onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n)) set({ dailyHours: Math.min(24, Math.max(0, n)) }); }} /></label>
        <label className="labelled"><span>Tickets to spend on skipping</span><NumField value={v.tickets} max={1e9} label="Tickets to spend on skipping" onCommit={(tickets) => set({ tickets })} /></label>
      </Panel>
    ),
    direct: (
      <Panel title="Items I obtain instead of crafting" open={false} side={<span className="dim">{s.direct.length}</span>}>
        {s.direct.length ? <ul className="lines">{s.direct.map((id) => <li key={id}><PicButton id={id} /><span className="grow"><NameLink id={id} /></span><button type="button" className="small" onClick={() => setObtain(id, false)}>Craft it again</button></li>)}</ul> : <p className="dim">None. Use the Craft button in the calculator’s materials to change one.</p>}
      </Panel>
    ),
    data: (
      <Panel title="Your data">
        <p>Everything is stored on this computer only. There is no account and nothing is uploaded.</p>
        <div className="actions">
          <button type="button" onClick={async () => { if (await download(JSON.stringify({ format: FORMATS.backup, version: 1, state: getState() }, null, 2), 'hivelens-backup.json')) toast('Backup saved'); }}>Export backup</button>
          <button type="button" onClick={async () => { if (await download(JSON.stringify({ format: FORMATS.settings, version: 1, settings: v }, null, 2), 'hivelens-settings.json')) toast('Settings file saved'); }}>Export settings</button>
          <label className="btn">Import file<input type="file" accept=".json,application/json" className="sr" onChange={(e) => { void readFile(e.target.files?.[0]); e.target.value = ''; }} /></label>
          <button type="button" className="danger" onClick={() => confirm({ title: 'Delete all data?', body: `Plans, checklists, inventory, favourites, notes and settings that are saved on this computer are removed. Export a backup first if you may want them back.`, action: 'Delete everything', run: () => { const before = getState(); patch(defaultState(), 'delete all data'); toast('All data deleted', 'ok', () => patch(before, 'undo delete')); } })}>Delete all data</button>
        </div>
      </Panel>
    ),
    keys: (
      <Panel title="Keyboard shortcuts" open={false}>
        <dl className="keys"><dt><kbd>/</kbd></dt><dd>Search</dd><dt><kbd>Ctrl</kbd> <kbd>Z</kbd></dt><dd>Undo</dd><dt><kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>Z</kbd></dt><dd>Redo</dd><dt><kbd>1</kbd> to <kbd>5</kbd></dt><dd>Switch calculator view</dd><dt><kbd>E</kbd> / <kbd>C</kbd></dt><dd>Expand or collapse the whole tree</dd><dt><kbd>↑</kbd> <kbd>↓</kbd></dt><dd>Change a number, move in lists and trees. Add Shift for steps of 10</dd><dt><kbd>Esc</kbd></dt><dd>Close a panel</dd></dl>
      </Panel>
    ),
    about: (
      <Panel title="About the data" open={false}>
        <dl><dt>Database version</dt><dd>{DB_VERSION}</dd><dt>Items</dt><dd>{allItems.length}</dd><dt>Recipes</dt><dd>{recipes}</dd><dt>Newest wiki edit used</dt><dd>{allItems.map((i) => i.revision?.date ?? '').sort().at(-1)}</dd></dl>
        <p>Item facts come from the <a href="https://bee-swarm-simulator.fandom.com/wiki/Bee_Swarm_Simulator_Wiki" target="_blank" rel="noreferrer">Bee Swarm Simulator Wiki</a>, written by its contributors under <a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noreferrer">CC BY-SA 3.0</a>, shortened and restructured for this tool. {CREDIT}</p>
        <p>This is a fan project. It is not made or endorsed by Onett, Roblox or Fandom.</p>
        <p className="dim">Game updates can change recipes. Each item’s panel links to its wiki page and shows when that page was last edited, for example <button type="button" className="link" onClick={() => openDetail('glue')}>{getItem('glue').name}</button>.</p>
      </Panel>
    ),
  };
  return (
    <div className="narrow settings">
      <div className="page-head"><h1>Settings</h1></div>
      <Suspense><Sections parts={parts} /></Suspense>
    </div>
  );
}
