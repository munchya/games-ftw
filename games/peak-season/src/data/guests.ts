import type { SlopeColor } from './slopes';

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

export const CROWD = {
  /** Most skiers simulated at once. */
  max: 600,
  /** Real guests each skier stands for. */
  each: 6,
  /** Movement runs this much faster than real life. */
  timeScale: 15,
  /** Meters per second on foot, before the time scale. */
  walk: 2.2,
};

export const MOOD = {
  start: 0.55,
  /** Seconds of queue nobody minds, then what each further second costs. */
  patience: 9,
  queueCost: 0.014,
  /** A full-length run that suits the guest perfectly adds this much. */
  run: 0.07,
  /** How much of that is left when they already know the slope. */
  repeat: 0.4,
  /** The first time down each slope. */
  newSlope: 0.06,
  crowdedSlope: 0.05,
  /** Leaves for home below this. */
  leaveBelow: 0.2,
};
