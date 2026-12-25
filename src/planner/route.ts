import { useSyncExternalStore } from 'react';
import { MAX_QTY, parseQty } from '../calculator/engine';
import { db } from '../data';
import { selectItem } from '../state/actions';
import { getState } from '../state/store';
import { getUi, openDetail, setUi } from '../state/ui';

export const PAGES = ['dashboard', 'guide', 'items', 'calculator', 'plan', 'checklist', 'inventory', 'shopping', 'favourites', 'recent', 'saved', 'compare', 'reverse', 'scanner', 'history', 'settings'] as const;
export type Page = (typeof PAGES)[number];
const sub = (l: () => void) => { addEventListener('hashchange', l); return () => removeEventListener('hashchange', l); };
const parts = () => location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
export const usePage = (): [Page, string] => {
  const hash = useSyncExternalStore(sub, () => location.hash);
  const [p, arg] = hash.replace(/^#\/?/, '').split('/');
  return [PAGES.includes(p as Page) ? (p as Page) : 'dashboard', arg ?? ''];
};
export const go = (page: Page, arg = '') => { location.hash = `#/${page}${arg ? `/${arg}` : ''}`; document.getElementById('root')?.scrollTo(0, 0); };
export const calcFor = (id: string, qty?: number) => { selectItem(id, qty); go('calculator', `${id}/${getState().current.qty}`); };

/** Links that carry an item or an action. */
export function applyLink() {
  const [p, id, qty] = parts();
  const known = !!id && db.items.has(id);
  const ui = getUi();
  if (ui.image || ui.discord || ui.importing || ui.confirm) setUi({ image: null, discord: null, importing: false, confirm: null });
  if (p === 'calculator' && known) selectItem(id, parseQty(qty, MAX_QTY) ?? undefined);
  if (p === 'item') { history.replaceState(null, '', '#/calculator'); if (known) { selectItem(id); openDetail(id); } }
  if (p === 'share') {
    if (id === 'plan') { history.replaceState(null, '', '#/plan'); setUi({ image: { scope: { kind: 'combined', plan: getState().activePlan }, qty: 1 } }); }
    else if (known) { const n = parseQty(qty, MAX_QTY) ?? 1; selectItem(id, n); history.replaceState(null, '', `#/calculator/${id}/${n}`); setUi({ image: { scope: { kind: 'quick', item: id }, qty: n } }); }
  }
  if (getUi().details.length && p !== 'item') setUi({ details: [] });
}
