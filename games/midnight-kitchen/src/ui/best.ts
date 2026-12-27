import type { Difficulty, MapId } from '../sim/types';

export interface Best {
  cleared: number;
  lives: number;
}

export type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Every map has its own best on every difficulty. */
export interface Slot {
  map: MapId;
  difficulty: Difficulty;
}

/** The kitchen on normal keeps the key from when it was the only game there was. */
const FIRST = 'games-ftw.best.two-trails';
const keyOf = ({ map, difficulty }: Slot) => (map === 'kitchen' && difficulty === 'normal' ? FIRST : `games-ftw.best.${map}.${difficulty}`);

const isCount = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0;

/** `store` is a function because just reading `window.localStorage` can throw. */
export function loadBest(store: () => Store, slot: Slot): Best | null {
  try {
    const saved = JSON.parse(store().getItem(keyOf(slot)) ?? 'null');
    return isCount(saved?.cleared) && isCount(saved?.lives) ? { cleared: saved.cleared, lives: saved.lives } : null;
  } catch {
    return null;
  }
}

/** Returns whether this is a new best. */
export function saveBest(store: () => Store, slot: Slot, { cleared, lives }: Best): boolean {
  const best = loadBest(store, slot);
  if (best && (cleared < best.cleared || (cleared === best.cleared && lives <= best.lives))) return false;
  try {
    store().setItem(keyOf(slot), JSON.stringify({ cleared, lives }));
  } catch {
    // Playing on without saving beats crashing.
  }
  return true;
}
