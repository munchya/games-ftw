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

const PLAYING = 'peak-season.playing';

/** Remembers in this tab that someone is playing, so a reload can go straight back to the game. */
export function markPlaying(store: () => Storage, playing: boolean): void {
  try {
    if (playing) store().setItem(PLAYING, '1');
    else store().removeItem(PLAYING);
  } catch {
    // Without storage the start screen shows after a reload, as it does the first time.
  }
}

export function wasPlaying(store: () => Store): boolean {
  try {
    return store().getItem(PLAYING) === '1';
  } catch {
    return false;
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
