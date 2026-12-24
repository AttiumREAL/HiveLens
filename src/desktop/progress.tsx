/** The small window shown while a scan runs. It is left out of the scan's own pictures. */
import '@fontsource-variable/rubik/wght.css';
import '../styles/app.css';
import './desktop.css';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Bar, I, Pic } from '../components/base';
import { init, useApp } from '../state/store';
import { native, on, type Progress } from './native';

function Window() {
  const { theme, reducedMotion } = useApp().settings;
  const [p, setP] = useState<Progress | null>(null);
  useEffect(() => on('scan-progress', setP), []);
  useEffect(() => { Object.assign(document.documentElement.dataset, { theme, density: 'compact', motion: reducedMotion ? 'off' : 'on' }); }, [theme, reducedMotion]);
  return (
    <div className="scanbox">
      <header><I n="scan" size={16} /><b>Reading your inventory</b></header>
      <p className="step" role="status">{p?.step ?? 'Starting'}</p>
      {p?.fraction != null ? <Bar value={p.fraction * 100} label="Position in the inventory" /> : <span className="bar busy" role="progressbar" aria-label="Working" />}
      <div className="counts"><span><b>{p?.recognised ?? 0}</b> found</span><span className={p?.uncertain ? 'part' : ''}><b>{p?.uncertain ?? 0}</b> to check</span><span><b>{p?.captures ?? 0}</b> pictures</span>{p?.current && <span className="cur"><Pic id={p.current} size={20} tip={false} />{p.current_name}</span>}</div>
      <div className="actions end">{p?.mode === 'assisted' && <button type="button" className="small primary" disabled={!p.recognised} onClick={() => void native.stopScan(true)}>Finish</button>}<button type="button" className="small" onClick={() => void native.stopScan(false)}>Cancel (Esc)</button></div>
    </div>
  );
}
void init().then(() => createRoot(document.getElementById('root')!).render(<Window />));
