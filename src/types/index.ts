export type Category =
  | 'collector' | 'container' | 'mask' | 'guard' | 'belt' | 'boots' | 'amulet' | 'accessory' | 'planter' | 'sprinkler'
  | 'consumable' | 'dice' | 'pass' | 'treat' | 'drive' | 'vial' | 'balloon' | 'wax' | 'egg' | 'bee' | 'beequip' | 'currency' | 'other';

export type CurrencyId = 'honey' | 'ticket' | 'cog' | 'snowflake' | 'gingerbread' | 'robux' | 'brick';

export interface Purchase { shop: string; currency: CurrencyId; amount: number; per: number; note?: string; page: string }

export interface Item {
  id: string; name: string; plural: string; aliases: string[]; category: Category; equipment: boolean;
  /** raw: used in recipes but has none. intermediate: has a recipe and is used in others. final: has a recipe only. */
  role: 'raw' | 'intermediate' | 'final' | 'none';
  description: string; stats?: string[]; cap?: number; removed?: boolean; purchases: Purchase[]; foundAt?: string;
  wiki: string; page: string; revision: { id: number; date: string } | null; verified: string; image: string | null;
}

export interface Recipe {
  id: string; item: string; label?: string; output: number; kind: 'blender' | 'shop' | 'purchase' | 'generator'; station: string;
  ingredients: { item: string; qty: number }[]; currencies: Partial<Record<CurrencyId, number>>;
  /** square: nth purchase costs base × n². min: price rises by an undocumented amount, so totals are a lower bound. */
  scaling?: { type: 'square' | 'min'; note: string }; requirement?: string; sources: string[];
}

export type Certainty = 'guaranteed' | 'chance' | 'mixed' | 'unspecified' | 'outdated';
export interface Method { category: string; text: string; details?: string[]; certainty: Certainty; rate?: string; seasonal?: boolean }
export interface Drop { source: string; page: string; category: string; qty: string | null; rate: string | null; note: string; certainty: Certainty; seasonal?: boolean }
export interface Acquisition { methods: Method[]; drops: Drop[] }
export interface Location { where: string; unlock: string | null; page: string }

export type Counts = Record<string, number>;
export type Theme = 'dark' | 'light' | 'wiki';

export interface Settings {
  theme: Theme; density: 'comfortable' | 'cosy' | 'compact'; reducedMotion: boolean; abbreviate: boolean;
  /** Deduct owned items when calculating. */ useInventory: boolean;
  /** Checklists read and write the inventory instead of their own counts. */ syncChecklist: boolean;
  /** Items already owned count toward goals for that same item. */ ownedGoals: boolean;
  offlineVoucher: boolean; dailyHours: number; tickets: number;
}

export type CheckMode = 'direct' | 'raw' | 'intermediate' | 'missing' | 'process';
export type CheckSort = 'recipe' | 'name' | 'quantity' | 'category' | 'completion';
export interface CheckEntry { have: number; prev?: number; note?: string; pinned?: boolean }
export interface Checklist { entries: Record<string, CheckEntry> }

export type Priority = 'high' | 'normal' | 'low';
export interface Goal { id: string; item: string; qty: number; priority: Priority; name?: string; note?: string; done?: boolean }
export interface Plan { id: string; name: string; goals: Goal[]; checklists: Record<string, Checklist>; archived?: boolean; createdAt: number; updatedAt: number }

export interface Current { item: string; qty: number; expanded: string[]; view: CalcView }
export type CalcView = 'direct' | 'tree' | 'raw' | 'missing' | 'order';
export interface ChecklistPrefs { /** Rises when a default changes, so old copies of it are not kept. */ v: 2; mode: CheckMode; sort: CheckSort; hideDone: boolean; collapseDone: boolean; collapsedStages: string[] }
export interface SavedCalc { id: string; item: string; qty: number; name: string }

export type HiveColour = 'mixed' | 'blue' | 'red' | 'white';
export interface GuideState { stage: string; colour: HiveColour; done: string[] }

export interface AppState {
  version: 1; settings: Settings; current: Current;
  /** Items the user obtains directly instead of crafting. */ direct: string[]; /** Set once the default list of found items was applied. */ directV: 1;
  recipeChoice: Record<string, string>;
  inventory: Counts; favourites: string[]; recent: string[]; searches: string[]; saved: SavedCalc[];
  /** Checklists for calculations that are not in a plan, keyed by item id. */ quick: Record<string, Checklist>;
  plans: Plan[]; activePlan: string; prefs: ChecklistPrefs; itemNotes: Record<string, string>;
  /** The stage of the guide that was open last, and its ticked steps. */ guide: GuideState;
}
