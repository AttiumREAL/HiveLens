/** Buttons in the planner's top bar. */
import { I } from '../components/base';
import { setLive, startScan } from './actions';
import { LiveDot } from './Checklist';
import { native } from './native';
import { useDesktop } from './state';

export default function Bar() {
  const { status, config, live } = useDesktop();
  return (
    <span className="group deskbar">
      <button type="button" disabled={status.scanning} aria-label="Scan inventory" onClick={() => void startScan()} title="Read your inventory from the game"><I n="scan" size={16} />{status.scanning ? 'Scanning' : 'Scan'}</button>
      <button type="button" aria-pressed={config.live.on} aria-label="Live tracking" onClick={() => setLive(!config.live.on)} title="Counts what you pick up and your honey while you play"><LiveDot live={live} />Live</button>
      <button type="button" className={status.attached ? '' : 'primary'} aria-label={status.attached ? 'Remove from Roblox' : 'Show on Roblox'} title={status.attached ? 'Remove the checklist from the game window' : 'Show your checklist on top of Roblox'} onClick={() => void native.act('attach')}><I n={status.attached ? 'back' : 'out'} size={16} />{status.attached ? 'Remove from Roblox' : 'Show on Roblox'}</button>
    </span>
  );
}
