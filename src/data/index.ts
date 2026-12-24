import itemsJson from './items.json';
import recipesJson from './recipes.json';
import locationsJson from './locations.json';
import type { Acquisition, Category, CurrencyId, Item, Location, Recipe } from '../types';

export interface Db { items: Map<string, Item>; recipes: Map<string, Recipe[]>; usedIn: Map<string, Recipe[]> }

export function makeDb(items: Item[], recipes: Recipe[]): Db {
  const db: Db = { items: new Map(items.map((i) => [i.id, i])), recipes: new Map(), usedIn: new Map() };
  for (const r of recipes) {
    db.recipes.set(r.item, [...(db.recipes.get(r.item) ?? []), r]);
    for (const i of r.ingredients) db.usedIn.set(i.item, [...(db.usedIn.get(i.item) ?? []), r]);
  }
  return db;
}

export const db = makeDb(itemsJson as Item[], recipesJson as unknown as Recipe[]);
export const locations = locationsJson as Record<string, Location>;
export const allItems = [...db.items.values()];
export const getItem = (id: string): Item => db.items.get(id) ?? {
  id, name: id, plural: id, aliases: [], category: 'other', equipment: false, role: 'none', description: '', purchases: [], wiki: '', page: '', revision: null, verified: '', image: null,
};
export const hasRecipe = (id: string) => (db.recipes.get(id)?.length ?? 0) > 0;
/** Has a recipe that takes materials, as opposed to a plain honey purchase. */
export const isCraftable = (id: string) => db.recipes.get(id)?.some((r) => r.ingredients.length > 0) ?? false;
export const DB_VERSION = allItems[0]?.verified ?? '';

let acquisitionPromise: Promise<Record<string, Acquisition>> | null = null;
export const loadAcquisition = () => (acquisitionPromise ??= import('./acquisition.json').then((m) => m.default as unknown as Record<string, Acquisition>));

export const CATEGORY_LABEL: Record<Category, string> = {
  collector: 'Collector', container: 'Container', mask: 'Mask', guard: 'Guard', belt: 'Belt', boots: 'Boots', amulet: 'Amulet', accessory: 'Glider', planter: 'Planter', sprinkler: 'Sprinkler',
  consumable: 'Consumable', dice: 'Dice', pass: 'Pass', treat: 'Treat', drive: 'Drive', vial: 'Nectar vial', balloon: 'Balloon', wax: 'Wax', egg: 'Egg and jelly', bee: 'Bee', beequip: 'Beequip', currency: 'Currency', other: 'Other',
};

export interface Filter { id: string; label: string; test: (i: Item) => boolean }
const cat = (...c: Category[]) => (i: Item) => c.includes(i.category);
export const FILTERS: Filter[] = [
  { id: 'all', label: 'All items', test: () => true },
  { id: 'craftable', label: 'Craftable', test: (i) => isCraftable(i.id) },
  { id: 'raw', label: 'Raw materials', test: (i) => i.role === 'raw' },
  { id: 'consumables', label: 'Consumables', test: cat('consumable', 'dice', 'pass', 'treat', 'drive', 'vial', 'balloon', 'wax', 'egg') },
  { id: 'equipment', label: 'All equipment', test: (i) => i.equipment },
  { id: 'collectors', label: 'Collectors', test: cat('collector') },
  { id: 'containers', label: 'Containers', test: cat('container') },
  { id: 'masks', label: 'Masks', test: cat('mask') },
  { id: 'guards', label: 'Guards', test: cat('guard') },
  { id: 'belts', label: 'Belts', test: cat('belt') },
  { id: 'boots', label: 'Boots', test: cat('boots') },
  { id: 'planters', label: 'Planters', test: cat('planter') },
  { id: 'sprinklers', label: 'Sprinklers', test: cat('sprinkler') },
  { id: 'amulets', label: 'Amulets', test: cat('amulet') },
  { id: 'beequips', label: 'Beequips', test: cat('beequip') },
  { id: 'other', label: 'Other', test: cat('other', 'currency', 'accessory', 'bee') },
];

export const CURRENCY: Record<CurrencyId, { label: string; one: string; item: string }> = {
  honey: { label: 'Honey', one: 'Honey', item: 'honey' }, ticket: { label: 'Tickets', one: 'Ticket', item: 'ticket' }, cog: { label: 'Cogs', one: 'Cog', item: 'cog' },
  snowflake: { label: 'Snowflakes', one: 'Snowflake', item: 'snowflake' }, gingerbread: { label: 'Gingerbread Bears', one: 'Gingerbread Bear', item: 'gingerbread-bear' },
  robux: { label: 'Robux', one: 'Robux', item: '' }, brick: { label: 'Bricks', one: 'Brick', item: 'brick' },
};
