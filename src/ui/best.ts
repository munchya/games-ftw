export interface Best {
  cleared: number;
  lives: number;
}

export type Store = Pick<Storage, 'getItem' | 'setItem'>;

const KEY = 'games-ftw.best.two-trails';

const isCount = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0;

/** `store` is a function because just reading `window.localStorage` can throw. */
export function loadBest(store: () => Store): Best | null {
  try {
    const saved = JSON.parse(store().getItem(KEY) ?? 'null');
    return isCount(saved?.cleared) && isCount(saved?.lives) ? { cleared: saved.cleared, lives: saved.lives } : null;
  } catch {
    return null;
  }
}

/** Returns whether this is a new best. */
export function saveBest(store: () => Store, { cleared, lives }: Best): boolean {
  const best = loadBest(store);
  if (best && (cleared < best.cleared || (cleared === best.cleared && lives <= best.lives))) return false;
  try {
    store().setItem(KEY, JSON.stringify({ cleared, lives }));
  } catch {
    // Playing on without saving beats crashing.
  }
  return true;
}
