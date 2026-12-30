import type { SlopeColor, SlopeUse } from './slopes';
import { NORDIC } from './trail';

export type GuestKind = 'beginner' | 'regular' | 'expert';

export interface GuestSpec {
  name: string;
  /** Part of all guests. */
  share: number;
  /** Meters per second on skis. */
  speed: number;
  /** How much they enjoy each color, 0 to 1. Colors left out are too hard for them. */
  likes: Partial<Record<SlopeColor, number>>;
  /** Jacket color. */
  color: number;
}

export const GUESTS: Record<GuestKind, GuestSpec> = {
  beginner: { name: 'Beginner', share: 0.35, speed: 5.5, likes: { green: 1, blue: 0.75 }, color: 0xffb703 },
  regular: { name: 'Regular', share: 0.45, speed: 8, likes: { green: 0.45, blue: 1, red: 0.9 }, color: 0xe63975 },
  expert: { name: 'Expert', share: 0.2, speed: 11, likes: { green: 0.15, blue: 0.5, red: 0.95, black: 1 }, color: 0x4338ca },
};
export const GUEST_KINDS = Object.keys(GUESTS) as GuestKind[];

/** How much a kind of guest enjoys something to ski on, 0 to 1, or undefined if it is too hard for them. */
export function likesOf(kind: GuestKind, { color, use = 'ski' }: { color: SlopeColor; use?: SlopeUse }): number | undefined {
  if (use === 'sledge') return { beginner: 1, regular: 0.65, expert: 0.3 }[kind];
  if (use === 'powder') return { beginner: undefined, regular: 0.9, expert: 1 }[kind];
  if (use === 'trail') return (NORDIC.likes[kind] as Partial<Record<SlopeColor, number>>)[color];
  const plain = GUESTS[kind].likes[color];
  return plain !== undefined && use === 'park' ? { beginner: 0.25, regular: 0.85, expert: 1 }[kind] : plain;
}

/** Snowboarders: which part of each kind they are, and what they like more or less than skiers do. */
export const BOARD = {
  share: { beginner: 0.2, regular: 0.3, expert: 0.3 } satisfies Record<GuestKind, number>,
  /** Beginners dare more in the snow park, the others love it. */
  park: { beginner: 0.6, regular: 1, expert: 1 } satisfies Record<GuestKind, number>,
  /** On flat green slopes a snowboard gets stuck. */
  flat: 0.6,
  /** Button lifts pull sideways between the legs, so they would rather take another lift. */
  button: 0.5,
  /** They are this much keener on leaving the slopes for powder. */
  powder: 1.5,
};

/** Whether a guest came with a snowboard. It follows from who they are, so it never changes. */
export function boards({ id, kind, tour, group }: { id: number; kind: GuestKind; tour?: boolean; group?: string }): boolean {
  return !tour && group !== 'nordic' && ((Math.imul(id, 2654435761) >>> 0) / 2 ** 32) < BOARD.share[kind];
}

/** How much one guest enjoys a slope: what their kind likes, and what is good or bad on a snowboard. */
export function enjoys(guest: { id: number; kind: GuestKind; tour?: boolean; group?: string }, slope: { color: SlopeColor; use?: SlopeUse }): number {
  const liked = likesOf(guest.kind, slope);
  if (liked === undefined) return 0;
  if (!boards(guest) || slope.use === 'sledge') return liked;
  if (slope.use === 'park') return BOARD.park[guest.kind];
  if (slope.use === 'powder') return 1;
  // Those who are still learning are glad about a flat slope.
  return slope.color === 'green' && guest.kind !== 'beginner' ? liked * BOARD.flat : liked;
}

/** Tumbles that end well: how many for each km skied, and how many seconds until they are up again. */
export const FALL = {
  perKm: { beginner: 0.13, regular: 0.05, expert: 0.025 } satisfies Record<GuestKind, number>,
  /** Jumps go wrong more often. */
  park: 2.5,
  seconds: 2.6,
};

export const CROWD = {
  /** Most skiers simulated at once. */
  max: 600,
  /** Real guests each skier stands for. */
  each: 6,
  /** Movement runs this much faster than real life. */
  timeScale: 7,
  /** Lifts load as if time ran this fast, so slower movement doesn't mean longer queues. */
  loading: 9,
  /** On a full slope guests ski this much slower, and would rather go elsewhere. */
  slower: 0.15,
  avoid: 1,
  /** Meters per second on foot, before the time scale. */
  walk: 2.2,
  /** Across the village guests take the ski bus if it is farther than `from` meters. One leaves every few seconds, more often in the evening. */
  bus: { from: 350, speed: 9, every: 6, evening: 1.5 },
};

export const MOOD = {
  start: 0.55,
  /** What each second in a queue costs once patience runs out. */
  queueCost: 0.014,
  /** A full-length run that suits the guest perfectly adds this much. */
  run: 0.095,
  /** How much of that is left when they already know the slope. */
  repeat: 0.4,
  /** The first time down each slope. */
  newSlope: 0.06,
  /** A run down a slope that is just full; half full costs nothing, far too full twice as much. */
  crowdedSlope: 0.03,
  /** Fresh skis or a lesson. */
  lesson: 0.08,
  /** A good night's sleep. */
  rested: 0.06,
  noSkis: -0.08,
  hungry: -0.12,
  /** An accident nobody came for. */
  accident: -0.15,
  tooExpensive: -0.08,
  /** Leaves for home below this. */
  leaveBelow: 0.2,
};

export const NEEDS = {
  /** Part of each kind of guest who come without skis. */
  rental: { beginner: 0.8, regular: 0.4, expert: 0.05 } satisfies Record<GuestKind, number>,
  /** Part of the beginners who want a lesson. */
  lesson: 0.5,
  /** Seconds until a guest looks for food, and until they get cross. */
  hungryAfter: 100,
  crossAfter: 200,
  /** How many times each table is used in an evening. */
  dinners: 3,
  /** Seconds a meal takes. */
  meal: 17,
  /** Chance of an accident on each run when ski patrol can't cover every slope. */
  accident: 0.04,
};
