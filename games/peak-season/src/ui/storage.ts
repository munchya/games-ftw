import type { Saved } from '../sim/resort';

export type Store = Pick<Storage, 'getItem' | 'setItem'>;

const KEY = 'peak-season.save.v1.kopaonik';

/** `store` is a function because just reading `window.localStorage` can throw. */
export function readSave(store: () => Store): Saved | null {
  try {
    const saved = JSON.parse(store().getItem(KEY) ?? 'null') as Saved | null;
    return saved?.version === 1 && Array.isArray(saved.lifts) && typeof saved.business?.money === 'number' ? saved : null;
  } catch {
    return null;
  }
}

/** Returns whether it worked, so the player can be told. */
export function writeSave(store: () => Store, saved: Saved): boolean {
  try {
    store().setItem(KEY, JSON.stringify(saved));
    return true;
  } catch {
    return false;
  }
}
