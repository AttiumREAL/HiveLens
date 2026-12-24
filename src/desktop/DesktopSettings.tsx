import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { SettingsPart } from '../planner/pages/Settings';
import { Panel, Select, Switch, Tabs } from '../components/base';
import { download } from '../platform';
import { go, usePage } from '../planner/route';
import { useApp } from '../state/store';
import { confirm, toast } from '../state/ui';
import { CalibrationWizard } from './Calibration';
import { OverlayPanel, OverlayTab } from './Checklist';
import { defaults, SHORTCUTS, type DesktopConfig, type Look } from './config';
import { Colour, Presets, ShortcutField, Slider } from './controls';
import { WindowPicker } from './Host';
import { applyLook } from './look';
import { errorText, native } from './native';
import { lookForUpdate } from './Updates';
import { replaceConfig, setConfig, setScans, useDesktop } from './state';

const SECTIONS = [['general', 'General'], ['appearance', 'Appearance'], ['overlay', 'Overlay'], ['scanner', 'Scanner'], ['data', 'Data and about']] as const;
type Section = (typeof SECTIONS)[number][0];
/** Links to a part that lives inside a section open that part. */
const INSIDE: Record<string, Section> = { shortcuts: 'general', notifications: 'general', roblox: 'overlay', calibration: 'scanner', privacy: 'data', about: 'data' };

function Opacity({ look, set }: { look: Look; set: (p: Partial<Look>) => void }) {
  return (
    <>
      <Presets value={look.opacity} onChange={(opacity) => set({ opacity })} />
      <Slider label="Everything" unit="%" min={10} max={100} value={look.opacity} onChange={(opacity) => set({ opacity })} /><Slider label="Background" unit="%" min={0} max={100} value={look.background} onChange={(background) => set({ background })} />
      <Slider label="Text" unit="%" min={40} max={100} value={look.text} onChange={(text) => set({ text })} /><Slider label="Borders" unit="%" min={0} max={100} value={look.border} onChange={(border) => set({ border })} />
      <p className="dim">Lower only the background to keep text and pictures solid.</p>
    </>
  );
}

/** The real overlay components on a stand-in scene, so every change shows at once. */
function OverlayPreview() {
  const { config, scans, live } = useDesktop();
  const s = useApp();
  const c = config.overlay;
  const [open, setOpen] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { const id = requestAnimationFrame(() => { if (box.current) applyLook(box.current, c, { bg: c.bg, accent: c.accent }); }); return () => cancelAnimationFrame(id); }, [c, s.settings.theme]);
  const k = c.scale / 100;
  const flat = c.edge === 'top' || c.edge === 'bottom';
  const [w, h] = open ? [c.width, c.height] : flat ? [c.tabLength, c.tabWidth] : [c.tabWidth, c.tabLength];
  const room = { w: 700, h: 420 };
  const H = Math.min(h * k, room.h);
  const along = (r: number, size: number) => Math.min(c.along * r, Math.max(0, r - size));
  const style = c.edge === 'right' ? { right: c.inset, top: along(room.h, H) } : c.edge === 'left' ? { left: c.inset, top: along(room.h, H) } : c.edge === 'top' ? { top: c.inset, left: `min(${c.along * 100}%, calc(100% - ${w * k}px))` } : c.edge === 'bottom' ? { bottom: c.inset, left: `min(${c.along * 100}%, calc(100% - ${w * k}px))` } : { left: `min(${c.x * 100}%, calc(100% - ${w * k}px))`, top: Math.min(c.y * room.h, Math.max(0, room.h - H)) };
  return (
    <div className="preview-stage" aria-label="Live preview"><div ref={box} className="glass" style={{ ...style, width: w * k, height: H, maxWidth: '100%' }}><div style={{ width: w, height: H / k, transform: `scale(${k})`, transformOrigin: '0 0' }}><div className="oroot">
      {open ? <OverlayPanel c={c} scans={scans} scanning={false} live={live} act={{ set: (p) => setConfig('overlay', p), collapse: () => setOpen(false), detach: () => setOpen(false), planner: (x) => { if (x) location.hash = x; }, scan: () => go('scanner'), edit: () => undefined }} /> : <OverlayTab c={{ ...c, lock: true }} onOpen={() => setOpen(true)} onHover={() => setOpen(true)} />}
    </div></div></div></div>
  );
}

export default function DesktopSettings({ parts }: { parts: Record<SettingsPart, ReactNode> }) {
  const { config, status, shortcutErrors } = useDesktop();
  const [, arg] = usePage();
  const section: Section = SECTIONS.some(([s]) => s === arg) ? (arg as Section) : INSIDE[arg] ?? 'general';
  const [picking, setPicking] = useState(false);
  const [info, setInfo] = useState<{ version: string; portable: boolean; folder: string } | null>(null);
  useEffect(() => { void native.about().then(setInfo); }, []);
  const { general: g, window: w, overlay: o, scan, notify } = config;
  const G = (p: Partial<DesktopConfig['general']>) => setConfig('general', p);
  const W = (p: Partial<DesktopConfig['window']>) => setConfig('window', p);
  const O = (p: Partial<DesktopConfig['overlay']>) => setConfig('overlay', p);
  const S = (p: Partial<DesktopConfig['scan']>) => setConfig('scan', p);
  const N = (p: Partial<DesktopConfig['notify']>) => setConfig('notify', p);
  const d = defaults();
  const readSettings = async (f?: File) => {
    if (!f) return;
    try { const j = JSON.parse(await f.text()) as { format?: string; desktop?: unknown }; if (j.format !== 'bss-planner/desktop-settings') throw new Error('This is not a desktop settings file.'); const before = config; replaceConfig(j.desktop); toast('Desktop settings imported', 'ok', () => replaceConfig(before)); } catch (e) { toast(e instanceof SyntaxError ? 'This file is not valid JSON.' : errorText(e), 'bad'); }
  };
  return (
    <>
      <div className="settabs"><Tabs label="Settings section" value={section} onChange={(s) => { location.hash = `#/settings/${s}`; }} options={SECTIONS} /></div>
      {section === 'general' && <>
        <Panel title="The bee">
          <Switch on={config.buddy.on} onChange={(on) => setConfig('buddy', { on })} hint="Click it to open or close the menu, drag it anywhere and the menu comes along. Right-click it for more. Its ring fills up with your plan.">Show the bee on my screen</Switch>
          {config.buddy.on && <><Switch on={config.buddy.openAtStart} onChange={(openAtStart) => setConfig('buddy', { openAtStart })}>Open the menu when HiveLens starts</Switch><label className="labelled"><span>How often the bee talks</span><select value={config.buddy.talk} onChange={(e) => setConfig('buddy', { talk: e.target.value as 'off' | 'sometimes' | 'often' })}><option value="off">Never</option><option value="sometimes">Now and then</option><option value="often">Often</option></select></label><div className="actions"><button type="button" disabled={!config.buddy.placed} onClick={() => setConfig('buddy', { placed: false })}>Put it back at the left side</button></div></>}
        </Panel>
        <Panel title="Starting and closing">
          {info?.portable ? <p className="dim">The portable version cannot start with Windows, because it leaves nothing behind on the computer.</p> : <><Switch on={g.autostart} onChange={(autostart) => G({ autostart })}>Start with Windows</Switch>
          <Switch on={g.startHidden} onChange={(startHidden) => G({ startHidden })}>When started with Windows, stay in the tray</Switch></>}
          <Switch on={g.closeToTray} onChange={(closeToTray) => G({ closeToTray })} hint="With the bee on, the menu always folds into the bee instead. Exit in the tray menu closes the program completely.">Closing the window keeps the planner in the tray</Switch>
          <Switch on={g.minimiseToTray} onChange={(minimiseToTray) => G({ minimiseToTray })}>Minimising hides the window in the tray</Switch>
          <p className="dim">Size and position of the window are remembered.</p>
        </Panel>{parts.calculations}
        <Panel title="Notifications" open={arg === 'notifications'}><Switch on={notify.updated} onChange={(updated) => N({ updated })}>A scan updated my inventory</Switch><Switch on={notify.goalReady} onChange={(goalReady) => N({ goalReady })}>A goal is ready to craft</Switch><Switch on={notify.allRaw} onChange={(allRaw) => N({ allRaw })}>All raw materials of my plan are collected</Switch><Switch on={notify.requirement} onChange={(requirement) => N({ requirement })}>One material is complete</Switch><Switch on={notify.craftable} onChange={(craftable) => N({ craftable })}>Any other item becomes craftable</Switch><p className="dim">Shown by Windows when the planner is in the background.</p><div className="actions"><button type="button" onClick={() => void native.notify('HiveLens', 'Notifications work.').catch((e) => toast(errorText(e), 'bad'))}>Send a test</button></div></Panel>
        <Panel title="Shortcuts that work in every program" open={arg === 'shortcuts'}>
        <ul className="lines">{SHORTCUTS.map(([id, label]) => <ShortcutField key={id} label={label} value={config.shortcuts[id]} error={shortcutErrors[id]} onChange={(v) => setConfig('shortcuts', { [id]: v })} />)}</ul>
        <p className="dim">Esc cancels a running scan. It is only taken while a scan runs.</p><div className="actions"><button type="button" onClick={() => setConfig('shortcuts', d.shortcuts)}>Use the original shortcuts</button></div>
      </Panel>{parts.keys}{parts.time}{parts.direct}
      </>}
      {section === 'appearance' && <>
        {parts.appearance}
        <Panel title="Planner window" open={false}>
          <Switch on={w.alwaysOnTop} onChange={(alwaysOnTop) => W({ alwaysOnTop })}>Always on top</Switch><Switch on={w.compact} onChange={(compact) => W({ compact })} hint="Folds the side menu away.">Compact layout</Switch><Switch on={w.borderless} onChange={(borderless) => W({ borderless })} hint="With the bee on, the bee opens, closes and moves the menu. Without it there is a slim bar instead.">Hide the title bar</Switch>
          <Switch on={w.lock} onChange={(lock) => W({ lock })}>Lock position and size</Switch><Switch on={w.clickThrough} onChange={(clickThrough) => W({ clickThrough })} hint="Otherwise the shortcut only affects the overlay.">The click-through shortcut also covers this window</Switch>
          <Slider label="Interface size" unit="%" min={50} max={200} step={5} value={w.scale} onChange={(scale) => W({ scale })} />
        </Panel>
        <Panel title="Planner window transparency" open={false}><Opacity look={w} set={W} /></Panel>
      </>}
      {section === 'overlay' && <>
        <OverlayPreview />
        <Panel title="Roblox window" open={arg === 'roblox'}>
        <p>{status.attached ? `Attached to ${status.title || status.exe}.` : 'Not attached.'}</p>
        <div className="actions"><button type="button" className="primary" onClick={() => void native.act('attach')}>{status.attached ? 'Remove from Roblox' : 'Show on Roblox'}</button><button type="button" onClick={() => setPicking(true)}>Choose window</button></div>
        <Switch on={o.autoAttach} onChange={(autoAttach) => O({ autoAttach })}>Attach by itself when Roblox opens</Switch><Switch on={o.hideUnfocused} onChange={(hideUnfocused) => O({ hideUnfocused })}>Only show the overlay while Roblox is in use</Switch>
        <Switch on={o.alwaysOnTop} onChange={(alwaysOnTop) => O({ alwaysOnTop })} hint="Only matters when the overlay stays visible while you use other programs. It then covers them too.">Overlay always on top</Switch><Switch on={o.minimiseMain} onChange={(minimiseMain) => O({ minimiseMain })}>Hide the planner window while attached</Switch>
        {o.apps.length > 0 && <><h3>Also treated as Roblox</h3><ul className="lines">{o.apps.map((a) => <li key={a}><span className="grow">{a}</span><button type="button" className="small" onClick={() => O({ apps: o.apps.filter((x) => x !== a) })}>Remove</button></li>)}</ul></>}
        <p className="hint">The overlay is a separate window next to the game. It works in windowed, maximised and borderless mode. Exclusive full screen hides every other window, and the planner does not try to get around that.</p>
      </Panel>
        <Panel title="Position" open={false}>
          <Select showLabel label="Side of the game" value={o.edge} onChange={(edge) => O({ edge })} options={[['right', 'Right'], ['left', 'Left'], ['top', 'Top'], ['bottom', 'Bottom'], ['free', 'Free-floating']]} />
          {o.edge === 'free' ? <><Slider label="Across" unit="%" min={0} max={98} value={Math.round(o.x * 100)} onChange={(v) => O({ x: v / 100 })} /><Slider label="Down" unit="%" min={0} max={98} value={Math.round(o.y * 100)} onChange={(v) => O({ y: v / 100 })} /><Switch on={o.snap} onChange={(snap) => O({ snap })}>Snap to the game’s borders when dragging</Switch></> : <><Slider label="Place along the side" unit="%" min={0} max={98} value={Math.round(o.along * 100)} onChange={(v) => O({ along: v / 100 })} /><Slider label="Distance from the side" unit=" px" min={0} max={400} value={o.inset} onChange={(inset) => O({ inset })} /></>}
          <Switch on={o.lock} onChange={(lock) => O({ lock })}>Lock position and size</Switch>
          <div className="actions"><button type="button" onClick={() => O({ edge: d.overlay.edge, along: d.overlay.along, inset: 0, x: d.overlay.x, y: d.overlay.y })}>Reset position</button></div>
        </Panel>
        <Panel title="Size">
          <div className="chips" role="group" aria-label="Width presets">{([[220, 'Narrow'], [300, 'Standard'], [400, 'Wide']] as const).map(([n, t]) => <button type="button" key={n} aria-pressed={o.width === n} onClick={() => O({ width: n })}>{t}</button>)}</div>
          <Slider label="Width" unit=" px" min={200} max={900} value={o.width} onChange={(width) => O({ width })} /><Slider label="Height" unit=" px" min={140} max={1400} value={o.height} onChange={(height) => O({ height })} /><Slider label="Overall size" unit="%" min={50} max={200} step={5} value={o.scale} onChange={(scale) => O({ scale })} />
          <Slider label="Text size" unit=" px" min={10} max={22} value={o.fontSize} onChange={(fontSize) => O({ fontSize })} /><Slider label="Picture size" unit=" px" min={14} max={56} value={o.iconSize} onChange={(iconSize) => O({ iconSize })} /><Switch on={o.compact} onChange={(compact) => O({ compact })} hint="Leaves out bars and remaining amounts.">Compact rows</Switch>
        </Panel>
        <Panel title="Tab" open={false}>
          <Select showLabel label="Label" value={o.label} onChange={(label) => O({ label })} options={[['plan', 'PLAN'], ['bss', 'BSS'], ['logo', 'Logo only'], ['progress', 'Progress'], ['custom', 'My own text']]} />
          {o.label === 'custom' && <label className="labelled"><span>Text</span><input type="text" maxLength={12} value={o.custom} onChange={(e) => O({ custom: e.target.value })} /></label>}
          <Switch on={o.showProgress} onChange={(showProgress) => O({ showProgress })}>Show progress on the tab</Switch><Slider label="Length" unit=" px" min={60} max={260} value={o.tabLength} onChange={(tabLength) => O({ tabLength })} /><Slider label="Thickness" unit=" px" min={22} max={80} value={o.tabWidth} onChange={(tabWidth) => O({ tabWidth })} /><Slider label="Tab opacity" unit="%" min={20} max={100} value={o.tabOpacity} onChange={(tabOpacity) => O({ tabOpacity })} />
        </Panel>
        <Panel title="Look" open={false}>
          <Opacity look={o} set={O} /><Colour label="Background colour" value={o.bg} fallback="#151a16" onChange={(bg) => O({ bg })} /><Colour label="Accent colour" value={o.accent} fallback="#ffc93c" onChange={(accent) => O({ accent })} />
          <Slider label="Corner rounding" unit=" px" min={0} max={28} value={o.radius} onChange={(radius) => O({ radius })} /><Switch on={o.borders} onChange={(borders) => O({ borders })}>Borders</Switch><Switch on={o.shadow} onChange={(shadow) => O({ shadow })}>Inner shadow</Switch><Switch on={o.comb} onChange={(comb) => O({ comb })}>Honeycomb pattern</Switch><Slider label="Animation" unit=" ms" min={0} max={500} step={10} value={o.speed} onChange={(speed) => O({ speed })} />
        </Panel>
        <Panel title="Behaviour" open={false}>
          <Select showLabel label="Open the checklist" value={o.expandOn} onChange={(expandOn) => O({ expandOn })} options={[['click', 'On click'], ['hover', 'When the mouse is over the tab']]} />
          <Switch on={o.autoCollapse} onChange={(autoCollapse) => O({ autoCollapse })}>Collapse by itself after the mouse leaves</Switch>{o.autoCollapse && <Slider label="Wait" unit=" s" min={1} max={60} value={o.collapseDelay} onChange={(collapseDelay) => O({ collapseDelay })} />}
          <Switch on={o.rememberExpanded} onChange={(rememberExpanded) => O({ rememberExpanded })}>Remember if the checklist was open</Switch><Switch on={o.rememberGoal} onChange={(rememberGoal) => O({ rememberGoal })}>Remember the chosen goal</Switch>
          <Switch on={status.clickThrough} onChange={(clickThrough) => void native.overlay({ clickThrough })} hint={`Clicks go to the game. ${config.shortcuts.click ? `Switch back with ${config.shortcuts.click} or` : 'Switch back with'} the tray icon.`}>Click-through</Switch>
        </Panel>
        <button type="button" onClick={() => confirm({ title: 'Reset the overlay?', body: 'Every overlay setting goes back to its first value.', action: 'Reset overlay', run: () => setConfig('overlay', { ...d.overlay, apps: o.apps }) })}>Reset overlay settings</button>
      </>}
      {section === 'scanner' && <>
        <Panel title="Inventory scanner">
        <Select showLabel label="Scan button and shortcut start" value={scan.start} onChange={(start) => S({ start })} options={[['auto', 'An automatic scan'], ['assisted', 'A guided scan (you scroll)']]} />
        <Switch on={scan.autoAllowed} onChange={(autoAllowed) => S({ autoAllowed })} hint="Lets a scan you start click the inventory button and scroll. Roblox’s rules do not say whether this is allowed.">Allow automatic scans</Switch>
        <Switch on={scan.autoApply} onChange={(autoApply) => S({ autoApply })} hint="Scans with any doubtful reading are always shown to you first.">Update at once when every reading is sure</Switch>
      </Panel>
        <Panel title="Live tracking"><Switch on={config.live.on} onChange={(on) => setConfig('live', { on })} hint="Reads the pickup messages and the honey total while Roblox is in front.">Count pickups and honey while I play</Switch></Panel>
        <Panel title="Fine-tuning" open={false}>
        <Slider label="How sure a reading must be" unit="%" min={50} max={95} value={scan.threshold} onChange={(threshold) => S({ threshold })} /><Slider label="Scroll step" unit=" notches" min={1} max={8} value={scan.notches} onChange={(notches) => S({ notches })} /><Slider label="Wait before each picture" unit=" ms" min={80} max={1500} step={20} value={scan.delayMs} onChange={(delayMs) => S({ delayMs })} />
        <Slider label="Longest scan" unit=" s" min={15} max={600} step={5} value={scan.maxSeconds} onChange={(maxSeconds) => S({ maxSeconds })} /><Slider label="Most pictures" min={10} max={1000} step={10} value={scan.maxCaptures} onChange={(maxCaptures) => S({ maxCaptures })} /><Slider label="Retries after skipped rows" min={0} max={10} value={scan.maxRetries} onChange={(maxRetries) => S({ maxRetries })} />
      </Panel>
        <Panel title="Calibration" open={arg === 'calibration'}><CalibrationWizard /></Panel>
      </>}
      {section === 'data' && <>
        {parts.data}<Panel title="Desktop settings"><div className="actions"><button type="button" onClick={async () => { if (await download(JSON.stringify({ format: 'bss-planner/desktop-settings', version: 1, desktop: config }, null, 2), 'bss-desktop-settings.json')) toast('Desktop settings saved'); }}>Export desktop settings</button><label className="btn">Import<input type="file" accept=".json,application/json" className="sr" onChange={(e) => { void readSettings(e.target.files?.[0]); e.target.value = ''; }} /></label><button type="button" onClick={() => void native.openDataFolder().catch((e) => toast(errorText(e), 'bad'))}>Open data folder</button></div>{info && <p className="dim">Saved in {info.folder}</p>}</Panel>
        <Panel title="Privacy" open={arg === 'privacy'}>
        <p>Your data never leaves this computer: no account, no uploads, no usage data. The only connection HiveLens makes by itself is to GitHub, to look for a new version. You can turn that off under HiveLens on this page. Text and pictures are recognised here.</p><p>The screen is only read during a scan or preview you start, and while live tracking is on and Roblox is in front. Live tracking reads two small places: the honey total and the pickup messages. Pictures are thrown away afterwards.</p>
        <Switch on={scan.keepPictures} onChange={(keepPictures) => S({ keepPictures })} hint="Keeps small cut-outs of doubtful and changed rows for the five newest scans, to find out why something was misread.">Keep row pictures in scan history</Switch>
        <p>The planner never reads the game’s memory, changes its files, watches its network traffic or asks for your Roblox login.</p>
        <div className="actions"><button type="button" className="danger" onClick={() => confirm({ title: 'Delete scan history?', body: 'All scans and kept pictures are removed. Your inventory does not change.', action: 'Delete history', run: () => { setScans([]); toast('Scan history deleted'); } })}>Delete scan history</button></div>
      </Panel>
        <Panel title="HiveLens" open={arg === 'about'}><dl><dt>Version</dt><dd>{info?.version}{info?.portable ? ' (portable)' : ''}</dd></dl><Switch on={g.updates} onChange={(updates) => G({ updates })} hint="Asks GitHub for the newest version number. You decide whether to install it.">Look for new versions when HiveLens starts</Switch><div className="actions"><button type="button" onClick={() => void lookForUpdate(true)}>Check now</button></div><p>A free fan-made planner. Text and pictures are recognised by the program itself.</p></Panel>{parts.about}
      </>}
      {picking && <WindowPicker why="choose" onClose={() => setPicking(false)} />}
    </>
  );
}
