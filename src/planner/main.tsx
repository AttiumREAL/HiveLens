import { lazy, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/rubik/wght.css';
import '../styles/app.css';
import { Undo } from '../components/ChecklistView';
import { Overlays, Safe } from '../components/Overlays';
import { SearchBox } from '../components/SearchBox';
import { I, type IconName } from '../components/base';
import { hasRecipe } from '../data';
import { activePlan, viewed } from '../state/actions';
import { initDesktop } from '../desktop/state';
import { init, redo, undo, useApp } from '../state/store';
import { openDetail, toast } from '../state/ui';
import { CalculatorPage } from './pages/Calculator';
import { clearRecent, ComparePage, Dashboard, InventoryPage, ItemsPage, ListPage, ReversePage } from './pages/Library';
import { ChecklistPage, PlanPage, SavedPage, ShoppingPage } from './pages/Plans';
import { SettingsPage } from './pages/Settings';
import { applyLink, calcFor, usePage, type Page } from './route';
import { start } from './stage';

type Entry = [Page, string, IconName];
const MAIN: Entry[] = [['dashboard', 'Home', 'home'], ['guide', 'Guide', 'book'], ['plan', 'Goals', 'plan'], ['checklist', 'Checklist', 'list'], ['inventory', 'Inventory', 'box'], ['items', 'All items', 'grid']];
const GROUPS: [string, Entry[]][] = [
  ['Tools', [['calculator', 'Calculator', 'calc'], ['reverse', 'What can I craft?', 'reverse'], ['shopping', 'Shopping list', 'cart'], ['compare', 'Compare items', 'scale']]],
  ['Saved', [['favourites', 'Favourites', 'star'], ['recent', 'Recently viewed', 'clock'], ['saved', 'Saved plans', 'save']]],
  ['From the game', [['scanner', 'Inventory scanner', 'scan'], ['history', 'Scan history', 'clock']]],
];
const EXTRA = GROUPS.flatMap(([, l]) => l);
const LAST: Entry = ['settings', 'Settings', 'gear'];
const NAV = [...MAIN, ...EXTRA, LAST];
/** Loaded when they are first needed. */
const Guide = lazy(() => import('../guide/Guide'));
const Desk = { Host: lazy(() => import('../desktop/Host')), Bar: lazy(() => import('../desktop/Bar')), Scanner: lazy(() => import('../desktop/ScannerPage')), History: lazy(() => import('../desktop/HistoryPage')) };

function Planner() {
  const s = useApp();
  const [page, arg] = usePage();
  const [menu, setMenu] = useState(false);
  const pick = (id: string) => { if (hasRecipe(id)) calcFor(id); else { viewed(id); openDetail(id); } };
  useEffect(() => { const f = () => { applyLink(); setMenu(false); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  const link = ([p, label, icon]: Entry) => { const n = p === 'plan' ? activePlan(s).goals.filter((g) => !g.done).length : p === 'favourites' ? s.favourites.length : 0; return <li key={p}><a href={p === 'calculator' ? `#/calculator/${s.current.item}/${s.current.qty}` : `#/${p}`} aria-current={p === page ? 'page' : undefined}><I n={icon} />{label}{n > 0 && <span className="count">{n}</span>}</a></li>; };
  const extra = EXTRA.some(([p]) => p === page);
  useEffect(() => { document.title = `${NAV.find(([p]) => p === page)![1]} · HiveLens`; }, [page]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const text = (e.target as HTMLElement).matches('textarea, input:not(.numfield):not([type=checkbox])');
      if (!(e.ctrlKey || e.metaKey) || text) return;
      const k = e.key.toLowerCase();
      if (k !== 'z' && k !== 'y') return;
      e.preventDefault();
      const back = k === 'z' && !e.shiftKey;
      const done = back ? undo() : redo();
      toast(done ? `${back ? 'Undid' : 'Redid'}: ${done}` : `Nothing to ${back ? 'undo' : 'redo'}`);
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);
  return (
    <div className="shell">
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>Skip to content</a>
      <nav className={menu ? 'side open' : 'side'} aria-label="Main">
        <a className="brand" href="#/dashboard"><img src="/icons/mark.svg" alt="" width={42} height={42} /><span>HiveLens<small>Scan. Plan. Craft.</small></span></a>
        <ul>{MAIN.map(link)}</ul>
        <details open={extra}><summary><I n="right" size={13} />More</summary>{GROUPS.map(([title, l]) => <div key={title}><h2>{title}</h2><ul>{l.map(link)}</ul></div>)}</details>
        <ul className="last">{link(LAST)}</ul>
      </nav>
      {menu && <div className="scrim nav" onClick={() => setMenu(false)} />}
      <div className="body">
        <header className="top"><button type="button" className="ghost sq burger" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu(!menu)}><I n="menu" /></button><SearchBox onPick={pick} shortcut placeholder="Search for an item" /><Undo quiet /><Suspense><Desk.Bar /></Suspense></header>
        <main id="main" tabIndex={-1}><Safe key={page}>
          {page === 'dashboard' && <Dashboard />}{page === 'items' && <ItemsPage arg={arg} />}{page === 'calculator' && <CalculatorPage />}{page === 'plan' && <PlanPage />}{page === 'checklist' && <ChecklistPage arg={arg} />}{page === 'inventory' && <InventoryPage />}{page === 'shopping' && <ShoppingPage />}
          {page === 'reverse' && <ReversePage />}{page === 'compare' && <ComparePage />}{page === 'favourites' && <ListPage title="Favourites" ids={s.favourites} empty="Select the star on any item to keep it here." />}{page === 'recent' && <ListPage title="Recently viewed" ids={s.recent} empty="Items you open appear here." onClear={clearRecent} />}{page === 'saved' && <SavedPage />}<Suspense>{page === 'guide' && <Guide arg={arg} />}{page === 'scanner' && <Desk.Scanner />}{page === 'history' && <Desk.History />}</Suspense>{page === 'settings' && <SettingsPage />}
        </Safe></main>
      </div>
      <Overlays onCalculate={(id) => calcFor(id)} />
      <Suspense><Desk.Host /></Suspense>
    </div>
  );
}

void init().then(() => initDesktop()).then(() => { applyLink(); createRoot(document.getElementById('root')!).render(<Safe><Planner /></Safe>); setTimeout(() => void start()); });
