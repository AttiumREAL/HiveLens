/** Asks whether to change to a newer version. */
import { useEffect, useState } from 'react';
import { Dialog } from '../components/base';
import { toast } from '../state/ui';
import { errorText, native, on } from './native';
import { getDesktop, setConfig, setDesktop, useDesktop } from './state';

const PAGE = 'https://github.com/AttiumREAL/HiveLens/releases/latest';
const HOURS = 6;
/** `asked`: the user pressed the button, so every answer is shown, also for a version they skipped. */
export async function lookForUpdate(asked = false) {
  const { general } = getDesktop().config;
  if (!asked && !general.updates) return;
  try {
    const update = await native.updateCheck();
    if (update && (asked || update.version !== general.skipVersion)) { setDesktop({ update }); void native.updateNote(update.version); }
    else if (asked) toast('You have the newest version');
  } catch (e) { if (asked) toast(`Could not look for a new version. ${errorText(e)}`, 'bad'); }
}

export function Updates() {
  const { update } = useDesktop();
  const [part, setPart] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [portable, setPortable] = useState(false);
  const [problem, setProblem] = useState('');
  useEffect(() => { void native.about().then((a) => setPortable(a.portable)); void lookForUpdate(); const t = setInterval(() => void lookForUpdate(), HOURS * 3_600_000); return () => clearInterval(t); }, []);
  useEffect(() => on('update-progress', setPart), []);
  if (!update) return null;
  const close = () => { if (busy) return; setProblem(''); setDesktop({ update: null }); void native.updateNote(null); };
  const install = async () => {
    if (portable) { void native.openUrl(PAGE); close(); return; }
    setBusy(true); setPart(0); setProblem('');
    // When this works the program closes, and the installer opens the new one.
    try { await native.updateInstall(); } catch (e) { setProblem(errorText(e)); setBusy(false); }
  };
  return (
    <Dialog title={`HiveLens ${update.version} is out`} onClose={close}>
      <p>You have {update.current}. Your plans, inventory and settings stay.</p>
      {update.notes && <div className="news">{update.notes.split('\n').map((l) => l.replace(/^[-*#]+\s*/, '').trim()).filter(Boolean).slice(0, 30).map((l, i) => <p key={i}>{l}</p>)}</div>}
      {busy && <><progress max={1} value={part ?? undefined} aria-label="Download" /><p className="dim">{part === 1 ? 'Installing. HiveLens opens again by itself.' : `Downloading${part ? ` ${Math.round(part * 100)}%` : ''}`}</p></>}
      {problem && <p className="bad" role="alert">The update did not work. {problem}</p>}
      {portable && <p className="dim">The portable version opens the download page. Unzip the new version over the old folder.</p>}
      <div className="actions end">
        <button type="button" className="ghost" disabled={busy} onClick={() => { setConfig('general', { skipVersion: update.version }); close(); }}>Skip this version</button>
        <button type="button" disabled={busy} onClick={close}>Later</button>
        <button type="button" className="primary" data-focus disabled={busy} onClick={() => void install()}>{problem ? 'Try again' : portable ? 'Open download page' : 'Update now'}</button>
      </div>
    </Dialog>
  );
}
