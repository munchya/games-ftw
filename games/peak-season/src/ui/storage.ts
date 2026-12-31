import { type MountainId, MOUNTAINS } from '../data/mountains';
import { SHELLS, SUITS } from '../data/suits';
import type { Saved } from '../sim/resort';
import { CHALLENGE_IDS, CHALLENGES, type ChallengeId } from '../data/challenges';
import type { Graphics } from '../view/light';
import { isTrack, type Track } from '../sim/track';

export type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** Every mountain has its own saved resort, and so has every challenge. */
export type Slot = MountainId | `challenge-${ChallengeId}`;
export const slotOf = (mountain: MountainId, challenge?: ChallengeId | null): Slot => (challenge ? `challenge-${challenge}` : mountain);
const keyOf = (id: Slot): string => `peak-season.save.v1.${id}`;

/** `store` is a function because just reading `window.localStorage` can throw. */
export function readSave(store: () => Store, id: Slot): Saved | null {
  try {
    const saved = JSON.parse(store().getItem(keyOf(id)) ?? 'null') as Saved | null;
    return saved?.version === 1 && Array.isArray(saved.lifts) && typeof saved.business?.money === 'number' ? saved : null;
  } catch {
    return null;
  }
}

const PLAYING = 'peak-season.playing';

/** Remembers in this tab what someone is playing, so a reload can go straight back to the game. */
export function markPlaying(store: () => Storage, playing: Slot | null): void {
  try {
    if (playing) store().setItem(PLAYING, playing);
    else store().removeItem(PLAYING);
  } catch {
    // Without storage the start screen shows after a reload, as it does the first time.
  }
}

export function wasPlaying(store: () => Store, mountain: MountainId): Slot | null {
  try {
    const slot = store().getItem(PLAYING);
    // Older versions only wrote down that there was a game.
    if (slot === '1' || slot === mountain) return mountain;
    return CHALLENGE_IDS.filter(id => CHALLENGES[id].mountain === mountain).map(id => slotOf(mountain, id)).find(s => s === slot) ?? null;
  } catch {
    return null;
  }
}

const WON = 'peak-season.challenges';
/** The most stars for each challenge that was won. */
export function readWon(store: () => Store): Partial<Record<ChallengeId, number>> {
  try {
    const won = JSON.parse(store().getItem(WON) ?? '{}') as Record<string, unknown>;
    return Object.fromEntries(CHALLENGE_IDS.flatMap(id => (Number.isInteger(won?.[id]) ? [[id, Math.min(3, Math.max(0, won[id] as number))]] : [])));
  } catch {
    return {};
  }
}
export function writeWon(store: () => Store, id: ChallengeId, stars: number): void {
  try {
    const won = readWon(store);
    store().setItem(WON, JSON.stringify({ ...won, [id]: Math.max(stars, won[id] ?? 0) }));
  } catch {
    // Then the stars are gone after a reload.
  }
}

/** The player's best runs, to race against. They are large, so they are kept apart from the resort, and only the latest ones. */
const GHOSTS = 16;
const ghostsOf = (slot: Slot): string => `peak-season.ghosts.v1.${slot}`;
export function readGhost(store: () => Store, slot: Slot, key: string, time: number): Track | null {
  try {
    const track = (JSON.parse(store().getItem(ghostsOf(slot)) ?? '{}') as Record<string, unknown>)[key];
    // A slope of an earlier resort can have the same number.
    return isTrack(track) && Math.abs(track.time - time) < 0.001 ? track : null;
  } catch {
    return null;
  }
}
export function writeGhost(store: () => Store, slot: Slot, key: string, track: Track): void {
  try {
    let old: Record<string, unknown> = {};
    try {
      old = JSON.parse(store().getItem(ghostsOf(slot)) ?? '{}') as Record<string, unknown>;
    } catch {
      // Unreadable ones are replaced.
    }
    delete old[key];
    store().setItem(ghostsOf(slot), JSON.stringify(Object.fromEntries([...Object.entries(old).slice(1 - GHOSTS), [key, track]])));
  } catch {
    // The time itself is saved with the resort; only the ghost is missing.
  }
}

/** Returns whether it worked, so the player can be told. */
export function writeSave(store: () => Store, id: Slot, saved: Saved): boolean {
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
/** Which skis, for slopes and for trails, and which board the player likes, counted in the lists of brands. */
export interface Liked {
  ski: number;
  board: number;
  nordic: number;
  /** Which race suit, or the number after the last one for a jacket and trousers, and which helmet. */
  suit: number;
  shell: number;
}
export function readGear(store: () => Store, skis: number, boards: number, nordics: number): Liked {
  try {
    const { ski, board, nordic, suit, shell } = JSON.parse(store().getItem(GEAR) ?? '{}') as Partial<Liked>;
    const known = (n: number | undefined, count: number) => (Number.isInteger(n) && n! >= 0 && n! < count ? n! : 0);
    return { ski: known(ski, skis), board: known(board, boards), nordic: known(nordic, nordics), suit: known(suit, SUITS.length + 1), shell: known(shell, SHELLS.length) };
  } catch {
    return { ski: 0, board: 0, nordic: 0, suit: 0, shell: 0 };
  }
}
export function writeGear(store: () => Store, liked: Liked): void {
  try {
    store().setItem(GEAR, JSON.stringify(liked));
  } catch {
    // Then the next visit starts with the first ones.
  }
}

const GRAPHICS = 'peak-season.graphics';
export function readGraphics(store: () => Store): Graphics {
  try {
    const wanted = store().getItem(GRAPHICS);
    return wanted === 'high' || wanted === 'simple' ? wanted : 'auto';
  } catch {
    return 'auto';
  }
}
export function writeGraphics(store: () => Store, graphics: Graphics): void {
  try {
    store().setItem(GRAPHICS, graphics);
  } catch {
    // Then it is automatic again after a reload.
  }
}
