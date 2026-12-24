/** What connects the planner to the game: inventory scan, live tracking and the overlay. Finished steps shrink to one line. */
import { I, Switch, type IconName } from '../components/base';
import { setSettings } from '../state/actions';
import { useApp } from '../state/store';
import { full } from '../utils/format';
import { liveNames, setLive, startScan } from './actions';
import { ago, LiveDot } from './Checklist';
import { native } from './native';
import { useDesktop } from './state';

export default function GameCard() {
  const { config, scans, status, live, problem } = useDesktop();
  const linked = useApp().settings.syncChecklist;
  const step = (done: boolean, icon: IconName, title: string, text: string, action: string, run: () => void, busy = false) => (
    <li className={done ? 'done' : ''}><span className="stepmark"><I n={done ? 'check' : icon} size={16} /></span><span className="grow"><b>{title}</b><small>{text}</small></span><button type="button" className={`small${done ? '' : ' primary'}`} disabled={busy} onClick={run}>{action}</button></li>
  );
  const news = [live.honey !== null && `${full(live.honey)} honey`, live.recent.length > 0 && liveNames(live.recent.slice(0, 4))].filter(Boolean).join(' · ');
  return (
    <section className="gamecard" aria-label="Roblox">
      <ul>
        {step(scans.length > 0, 'scan', 'Read my inventory', scans[0] ? `Last read ${ago(scans[0].at)}` : 'Fills in what you already have', scans.length ? 'Read again' : 'Read now', () => void startScan(), status.scanning)}
        {step(config.live.on, 'plus', 'Count what I pick up', !config.live.on ? 'Adds pickups and honey by itself while you play' : live.state === 'watching' ? news || 'Watching. Nothing picked up yet' : `Waits until Roblox is in front${news ? ` · ${news}` : ''}`, config.live.on ? 'Turn off' : 'Turn on', () => setLive(!config.live.on))}
        {step(status.attached, 'out', 'Show my checklist on Roblox', status.attached ? 'It sits at the edge of the game window' : 'A small tab you can open while you play', status.attached ? 'Remove' : 'Show', () => void native.act('attach'))}
      </ul>
      {!linked && (config.live.on || scans.length > 0) && <Switch on={false} onChange={(x) => setSettings({ syncChecklist: x })} hint="Checklists keep their own counts now, so scans and pickups do not fill them in.">Link checklists to my inventory</Switch>}
      {problem && <p className="bad" role="alert"><I n="warn" size={15} /> {problem}</p>}
      {config.live.on && <p className="dim livenote"><LiveDot live={live} />Only the honey counter and the pickup messages are read, only while Roblox is in front, and no picture is kept.</p>}
    </section>
  );
}
