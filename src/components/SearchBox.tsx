import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { CATEGORY_LABEL, getItem, isCraftable } from '../data';
import { search, type Hit } from '../search/search';
import { searched } from '../state/actions';
import { useApp } from '../state/store';
import { I, Pic } from './base';

export function SearchBox({ onPick, placeholder = 'Search items', autoFocus, shortcut, clearOnPick = true }: { onPick: (id: string) => void; placeholder?: string; autoFocus?: boolean; shortcut?: boolean; clearOnPick?: boolean }) {
  const s = useApp();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  // Focused on load for quick typing, but the list stays shut until it is asked for.
  const quiet = useRef(!!autoFocus);
  const id = useId();
  const hits: (Hit & { group?: string })[] = useMemo(() => {
    if (q.trim()) return search(q, 30, s.favourites);
    const recent = s.recent.slice(0, 5).map((x) => ({ item: getItem(x), group: 'Recent' }));
    return [...recent, ...s.favourites.filter((f) => !s.recent.slice(0, 5).includes(f)).slice(0, 5).map((x) => ({ item: getItem(x), group: 'Favourites' }))];
  }, [q, s.favourites, s.recent]);
  useEffect(() => { list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }); }, [at]);
  useEffect(() => {
    if (!shortcut) return;
    const key = (e: KeyboardEvent) => { if (e.key === '/' && !(e.target as HTMLElement).matches('input,textarea,select')) { e.preventDefault(); input.current?.focus(); } };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [shortcut]);
  const pick = (x: Hit) => { if (q.trim()) searched(q); onPick(x.item.id); setOpen(false); if (clearOnPick) setQ(''); input.current?.blur(); };
  const showEmpty = !q.trim() && s.searches.length > 0;
  return (
    <div className="search" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <I n="search" />
      <input
        ref={input} type="text" role="combobox" aria-expanded={open} aria-controls={id} aria-autocomplete="list" aria-activedescendant={open && hits[at] ? `${id}-${at}` : undefined} aria-label={placeholder}
        placeholder={placeholder} value={q} autoFocus={autoFocus} autoComplete="off" spellCheck={false}
        onFocus={() => { if (quiet.current) quiet.current = false; else setOpen(true); }} onClick={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setAt(0); setOpen(true); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setOpen(true); if (hits.length) setAt((at + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length); }
          else if (e.key === 'Enter' && open && hits[at]) { e.preventDefault(); pick(hits[at]); }
          else if (e.key === 'Escape') { if (q || open) { e.preventDefault(); e.stopPropagation(); } setQ(''); setOpen(false); }
        }}
      />
      {q ? <button type="button" className="ghost sq" aria-label="Clear search" onClick={() => { setQ(''); input.current?.focus(); }}><I n="close" size={15} /></button> : shortcut && <kbd>/</kbd>}
      {open && (hits.length > 0 || q.trim() || showEmpty) && (
        <div className="drop" onMouseDown={(e) => e.preventDefault()}>
          {showEmpty && <div className="chips small">{s.searches.slice(0, 5).map((x) => <button type="button" key={x} onClick={() => { setQ(x); setAt(0); }}>{x}</button>)}</div>}
          <ul role="listbox" id={id} ref={list} aria-label="Items">
            {hits.map((h, i) => (
              <li key={h.item.id} id={`${id}-${i}`} role="option" aria-selected={i === at} onPointerMove={() => setAt(i)} onClick={() => pick(h)}>
                <Pic id={h.item.id} size={30} tip={false} />
                <span className="grow"><b>{h.item.name}</b><small>{h.via ? `Uses ${h.via}` : h.group ?? CATEGORY_LABEL[h.item.category]}{h.item.removed ? ' · no longer obtainable' : ''}</small></span>
                {isCraftable(h.item.id) && <span className="tag craft">Craftable</span>}
              </li>
            ))}
          </ul>
          {q.trim() && !hits.length && <p className="pad dim">No item matches “{q.trim()}”. Try a shorter word, or “uses glue” to find what a material makes.</p>}
        </div>
      )}
    </div>
  );
}
