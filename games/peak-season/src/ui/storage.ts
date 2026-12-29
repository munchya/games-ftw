import { type MountainId, MOUNTAINS } from '../data/mountains';
import type { Saved } from '../sim/resort';

export type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** Every mountain has its own saved resort. */
const keyOf = (id: MountainId): string => `peak-season.save.v1.${id}`;

/** `store` is a function because just reading `window.localStorage` can throw. */
export function readSave(store: () => Store, id: MountainId): Saved | null {
  try {
    const saved = JSON.parse(store().getItem(keyOf(id)) ?? 'null') as Saved | null;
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
export function writeSave(store: () => Store, id: MountainId, saved: Saved): boolean {
  try {
    store().setItem(keyOf(id), JSON.stringify(saved));
    return true;
  } catch {
    return false;
  }
}

const LAST = 'peak-season.mountain';

/** The mountain played last. */
export function readMountain(store: () => Store): MountainId {
  try {
    const id = store().getItem(LAST);
    return id !== null && Object.hasOwn(MOUNTAINS, id) ? (id as MountainId) : 'kopaonik';
  } catch {
    return 'kopaonik';
  }
}

export function writeMountain(store: () => Store, id: MountainId): void {
  try {
    store().setItem(LAST, id);
  } catch {
    // Then the next visit starts with the first mountain.
  }
}

const GEAR = 'peak-season.gear';
/** Which skis and which board the player likes, counted in the lists of brands. */
export interface Liked {
  ski: number;
  board: number;
}
export function readGear(store: () => Store, skis: number, boards: number): Liked {
  try {
    const { ski, board } = JSON.parse(store().getItem(GEAR) ?? '{}') as Partial<Liked>;
    const known = (n: number | undefined, count: number) => (Number.isInteger(n) && n! >= 0 && n! < count ? n! : 0);
    return { ski: known(ski, skis), board: known(board, boards) };
  } catch {
    return { ski: 0, board: 0 };
  }
}
export function writeGear(store: () => Store, liked: Liked): void {
  try {
    store().setItem(GEAR, JSON.stringify(liked));
  } catch {
    // Then the next visit starts with the first ones.
  }
}
