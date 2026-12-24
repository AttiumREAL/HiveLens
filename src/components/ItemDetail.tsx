import { useEffect, useState } from 'react';
import type { Acquisition, Certainty } from '../types';
import { CATEGORY_LABEL, CURRENCY, db, getItem, hasRecipe, isCraftable, loadAcquisition, locations } from '../data';
import { addGoal, chooseRecipe, setItemNote, setObtain, setOwned, toggleFavourite, viewed } from '../state/actions';
import { useApp } from '../state/store';
import { openDetail } from '../state/ui';
import { full } from '../utils/format';
import { I, NumField, Pic, Switch } from './base';
import { RecipeCard } from './recipe';

const GROUP: Record<string, string> = {
  craft: 'Crafting', shop: 'Shops', dispenser: 'Dispensers', field: 'Fields', mob: 'Mobs', boss: 'Bosses', quest: 'Quests', planter: 'Planters', sprout: 'Sprouts', memory: 'Memory Match', challenge: 'Challenges', shrine: 'Wind Shrine', token: 'Hidden tokens', ability: 'Bees and abilities', sticker: 'Stickers', badge: 'Badges', event: 'Events', code: 'Codes', other: 'Other ways',
};
const CERTAIN: Record<Certainty, string> = { guaranteed: 'Guaranteed', chance: 'Random', mixed: 'Part random', unspecified: '', outdated: 'Outdated' };

function Acquire({ id }: { id: string }) {
  const [data, setData] = useState<Acquisition | null | 'failed'>(null);
  const [old, setOld] = useState(false);
  useEffect(() => { let live = true; loadAcquisition().then((a) => live && setData(a[id] ?? { methods: [], drops: [] }), () => live && setData('failed')); return () => { live = false; }; }, [id]);
  if (data === 'failed') return <p className="bad">The acquisition guide could not be loaded.</p>;
  if (!data) return <p className="dim">Loading…</p>;
  const now = { methods: data.methods.filter((m) => m.certainty !== 'outdated'), drops: data.drops.filter((d) => d.certainty !== 'outdated') };
  const past = data.methods.filter((m) => m.certainty === 'outdated');
  const groups = Object.keys(GROUP).filter((g) => now.methods.some((m) => m.category === g) || now.drops.some((d) => d.category === g));
  const tag = (c: Certainty, seasonal?: boolean) => <>{CERTAIN[c] && <span className={`tag ${c === 'guaranteed' ? 'good' : ''}`}>{CERTAIN[c]}</span>}{seasonal && <span className="tag">Seasonal</span>}</>;
  return (
    <>
      {!groups.length && <p className="dim">{getItem(id).purchases.length ? 'The wiki lists no other way to get it.' : hasRecipe(id) ? 'The wiki lists no way besides the recipe above.' : 'The wiki does not list a current way to get this item.'}</p>}
      {groups.map((g) => {
        const drops = now.drops.filter((d) => d.category === g);
        const methods = now.methods.filter((m) => m.category === g);
        return (
          <details key={g} className="acq" open={methods.some((m) => m.certainty === 'guaranteed') || groups.length < 4}>
            <summary><I n="right" size={13} />{GROUP[g]}<span className="dim">{methods.length + drops.length}</span></summary>
            <ul>{methods.map((m, i) => <li key={i}>{m.text} {m.rate && <b>{m.rate}</b>} {tag(m.certainty, m.seasonal)}{m.details && <ul>{m.details.map((d, k) => <li key={k}>{d}</li>)}</ul>}</li>)}</ul>
            {drops.length > 0 && <table><thead><tr><th>Source</th><th>Amount</th><th>Chance</th></tr></thead><tbody>{drops.map((d, i) => <tr key={i}><td>{d.source}{d.note && <small>{d.note}</small>}</td><td>{d.qty ?? '—'}</td><td>{d.rate ?? (CERTAIN[d.certainty] || 'Not listed')}</td></tr>)}</tbody></table>}
          </details>
        );
      })}
      {past.length > 0 && <><button type="button" className="link" aria-expanded={old} onClick={() => setOld(!old)}>{old ? 'Hide' : 'Show'} {past.length} past {past.length === 1 ? 'source' : 'sources'}</button>{old && <ul className="past">{past.map((m, i) => <li key={i}>{m.text}{m.details && <small>{m.details.join(' ')}</small>}</li>)}</ul>}</>}
    </>
  );
}

export const FavButton = ({ id }: { id: string }) => {
  const on = useApp().favourites.includes(id);
  return <button type="button" className={`ghost sq fav${on ? ' on' : ''}`} aria-pressed={on} aria-label="Favourite" title={on ? 'Remove from favourites' : 'Add to favourites'} onClick={() => toggleFavourite(id)}><I n="star" fill={on} /></button>;
};

export function ItemDetail({ id, onCalculate }: { id: string; onCalculate: (id: string) => void }) {
  const s = useApp();
  const item = getItem(id);
  const recipes = db.recipes.get(id) ?? [];
  const used = db.usedIn.get(id) ?? [];
  const chosen = recipes.find((r) => r.id === s.recipeChoice[id]) ?? recipes[0];
  const place = chosen && locations[chosen.kind === 'blender' ? 'Blender' : chosen.station];
  const related = [...db.items.values()].filter((i) => i.id !== id && i.category === item.category && !i.removed).slice(0, 10);
  useEffect(() => viewed(id), [id]);
  return (
    <article className="detail">
      <header>
        <span className="hexframe"><Pic id={id} size={92} tip={false} /></span>
        <div><h2>{item.name}</h2><p className="dim">{CATEGORY_LABEL[item.category]}{item.cap ? ` · hold up to ${full(item.cap)}` : ''}</p>{item.removed && <span className="tag bad">No longer obtainable</span>}</div>
        <FavButton id={id} />
      </header>
      {item.description && <p>{item.description}</p>}
      {item.stats?.length ? <ul className="stats">{item.stats.map((x, i) => <li key={i}>{x}</li>)}</ul> : null}
      <div className="actions">
        {hasRecipe(id) && <button type="button" className="primary" onClick={() => onCalculate(id)}><I n="calc" />Calculate</button>}
        <button type="button" onClick={() => addGoal(id, 1)}><I n="plus" />Add to goals</button>
      </div>
      <div className="own"><label>You own <NumField value={s.inventory[id] ?? 0} onCommit={(n) => setOwned(id, n)} label={`${item.name} owned`} /></label></div>
      {isCraftable(id) && <Switch on={s.direct.includes(id)} onChange={(v) => setObtain(id, v)} hint="Recipes using it will ask for the finished item, not its ingredients.">I obtain this instead of crafting it</Switch>}

      {recipes.length > 0 && (
        <section><h3>{recipes.length > 1 ? 'Recipes' : 'Recipe'}</h3>
          {recipes.map((r) => <div key={r.id} className={recipes.length > 1 ? `choice${r === chosen ? ' on' : ''}` : ''}><RecipeCard recipe={r} />{recipes.length > 1 && (r === chosen ? <small className="good">Used in calculations</small> : <button type="button" onClick={() => chooseRecipe(id, r.id)}>Use this recipe</button>)}</div>)}
          {place && <p><b>Where:</b> {place.where}{place.unlock ? `. Unlock: ${place.unlock}` : ''}</p>}
        </section>
      )}
      <section><h3>How to get it</h3>
        {item.purchases.length > 0 && <table><thead><tr><th>Shop</th><th>Price</th></tr></thead><tbody>{item.purchases.map((p, i) => <tr key={i}><td>{p.shop}{p.note && <small>{p.note}</small>}</td><td>{full(p.amount)} {p.amount === 1 ? CURRENCY[p.currency].one : CURRENCY[p.currency].label}{p.per > 1 ? ` for ${full(p.per)}` : ''}</td></tr>)}</tbody></table>}
        {!recipes.length && !item.purchases.length && item.foundAt && <p>{item.foundAt}</p>}
        <Acquire id={id} />
      </section>
      {used.length > 0 && <section><h3>Used in</h3><div className="ings">{used.map((r) => <button type="button" key={r.id} data-tip={r.item} onClick={() => openDetail(r.item)}><Pic id={r.item} size={40} tip={false} /><b>{full(r.ingredients.find((i) => i.item === id)!.qty)}</b><small>{getItem(r.item).name}</small></button>)}</div></section>}
      {related.length > 0 && <section><h3>Related items</h3><div className="pics">{related.map((r) => <button type="button" className="pic-btn" key={r.id} data-tip={r.id} aria-label={r.name} onClick={() => openDetail(r.id)}><Pic id={r.id} size={40} tip={false} /></button>)}</div></section>}
      <section><h3>Your notes</h3><textarea rows={2} aria-label={`Notes on ${item.name}`} placeholder="Only saved on this computer" value={s.itemNotes[id] ?? ''} maxLength={1000} onChange={(e) => setItemNote(id, e.target.value)} /></section>
      <footer className="dim">{item.wiki && <a href={item.wiki} target="_blank" rel="noreferrer">Open on the wiki <I n="out" size={13} /></a>}<span>{item.revision ? `Wiki page last edited ${item.revision.date}. ` : ''}Checked {item.verified}.</span></footer>
    </article>
  );
}
