import { DIFFICULTY_IDS } from '../data/difficulty';
import { MAP_IDS } from '../data/maps';
import { EMPTY_STOCK, ITEM_IDS, type ItemId, PANTRY, type Stock } from '../data/pantry';
import { STAR_IDS, type StarId, TIDY_LIVES } from '../data/stars';
import { WAVES } from '../data/waves';
import { loadBest, type Slot, type Store } from './best';

const KEY = 'games-ftw.midnight-kitchen.progress';

/** What lasts from game to game. */
export interface Progress {
  /** By map and difficulty. */
  stars: Record<string, StarId[]>;
  stock: Stock;
}

const SLOTS: Slot[] = MAP_IDS.flatMap(map => DIFFICULTY_IDS.map(difficulty => ({ map, difficulty })));
const keyOf = ({ map, difficulty }: Slot) => `${map}.${difficulty}`;

export const ALL_STARS = SLOTS.length * STAR_IDS.length;

/** Stars a best from before there were any would have earned. */
function fromBest(store: () => Store, slot: Slot): StarId[] {
  const best = loadBest(store, slot);
  if (!best || best.cleared < WAVES.length) return [];
  return best.cleared === WAVES.length && best.lives >= TIDY_LIVES[slot.difficulty] ? ['saved', 'tidy'] : ['saved'];
}

const spent = (stock: Stock) => ITEM_IDS.reduce((sum, id) => sum + PANTRY[id].costs.slice(0, stock[id]).reduce((a, b) => a + b, 0), 0);

/** Every item with a level it can have; none for anything else. */
export function cleanStock(value: any): Stock {
  return Object.fromEntries(ITEM_IDS.map(id => {
    const level = value?.[id];
    return [id, Number.isInteger(level) && level >= 0 && level <= PANTRY[id].costs.length ? level : 0];
  })) as Stock;
}

/** `store` is a function because just reading `window.localStorage` can throw. */
export function loadProgress(store: () => Store): Progress {
  let saved: any = null;
  try {
    saved = JSON.parse(store().getItem(KEY) ?? 'null');
  } catch {
    // Blocked or garbled: start with what the bests say.
  }
  const stars = Object.fromEntries(SLOTS.map(slot => {
    const kept = saved?.stars?.[keyOf(slot)];
    const old = fromBest(store, slot);
    return [keyOf(slot), STAR_IDS.filter(id => old.includes(id) || (Array.isArray(kept) && kept.includes(id)))];
  }));
  const progress: Progress = { stars, stock: cleanStock(saved?.stock) };
  if (left(progress) < 0) progress.stock = { ...EMPTY_STOCK };
  return progress;
}

function write(store: () => Store, { stars, stock }: Progress): boolean {
  try {
    store().setItem(KEY, JSON.stringify({ version: 1, stars, stock }));
    return true;
  } catch {
    // Playing on without saving beats crashing.
    return false;
  }
}

export const starsOf = ({ stars }: Progress, slot: Slot): StarId[] => stars[keyOf(slot)];

export const earned = ({ stars }: Progress): number => Object.values(stars).reduce((sum, s) => sum + s.length, 0);

/** Stars still to spend. */
export const left = (progress: Progress): number => earned(progress) - spent(progress.stock);

/** Stars for the next level of an item; null when there is none. */
export const nextCost = ({ stock }: Progress, id: ItemId): number | null => PANTRY[id].costs[stock[id]] ?? null;

/** Adds the stars of a win; returns those that are new. */
export function award(store: () => Store, slot: Slot, stars: StarId[]): StarId[] {
  const progress = loadProgress(store);
  const had = starsOf(progress, slot);
  const fresh = stars.filter(id => !had.includes(id));
  if (fresh.length === 0) return [];
  progress.stars[keyOf(slot)] = STAR_IDS.filter(id => had.includes(id) || fresh.includes(id));
  write(store, progress);
  return fresh;
}

export function buy(store: () => Store, id: ItemId): boolean {
  const progress = loadProgress(store);
  const cost = nextCost(progress, id);
  if (cost === null || cost > left(progress)) return false;
  progress.stock[id]++;
  return write(store, progress);
}

/** Puts everything back for all the stars it cost. */
export function takeBack(store: () => Store): void {
  write(store, { ...loadProgress(store), stock: { ...EMPTY_STOCK } });
}

/** Writes down the stars old bests are worth, before a later best can replace them. */
export function settle(store: () => Store): void {
  write(store, loadProgress(store));
}
