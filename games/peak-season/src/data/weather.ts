import type { ModeName } from './money';

export type Sky = 'sunny' | 'cloudy' | 'snow' | 'storm' | 'warm';

export interface SkySpec {
  name: string;
  /** Degrees in the village. */
  degrees: number;
  /** Centimeters of snow gained or lost each second. */
  snow: number;
  /** How many of the interested guests still come. */
  draw: number;
}

export const SKIES: Record<Sky, SkySpec> = {
  sunny: { name: 'Sunny', degrees: -4, snow: -0.18, draw: 1.1 },
  cloudy: { name: 'Cloudy', degrees: -5, snow: -0.1, draw: 1 },
  snow: { name: 'Snowing', degrees: -7, snow: 1, draw: 0.97 },
  storm: { name: 'Storm', degrees: -12, snow: 1.8, draw: 0.65 },
  warm: { name: 'Thaw', degrees: 5, snow: -1.1, draw: 0.95 },
};

/** How often each kind of weather comes, and how good or bad a winter can be. */
export const CLIMATE: Record<ModeName, { chance: Record<Sky, number>; luck: [number, number] }> = {
  bluebird: { chance: { sunny: 0.42, cloudy: 0.22, snow: 0.26, storm: 0.03, warm: 0.07 }, luck: [1, 1.4] },
  boss: { chance: { sunny: 0.33, cloudy: 0.25, snow: 0.22, storm: 0.08, warm: 0.12 }, luck: [0.6, 1.4] },
};

export const SNOW = {
  /** Centimeters at the start of an average winter. */
  start: 60,
  /** Slopes with less than this suffer. */
  enough: 25,
  /** Snow cannons: centimeters each second when it is cold, the most they pile up, and what they need. */
  cannon: { perSecond: 0.5, most: 45, costPerMeter: 240, powerPerMeter: 0.11 },
  /** Part of the usual speed at which chairlifts and gondolas load in a storm. */
  stormLifts: 0.4,
};

export const NIGHT = {
  /** Weeks between two nights that are shown. */
  every: 3,
  seconds: 26,
  /** Seconds in which it gets dark, and light again. */
  dusk: 4,
  /** Snow groomers the village has, and how many come with each garage. */
  groomers: 1,
  perGarage: 2,
};

/** How much of the smooth snow each skier ruins on a slope of normal width. */
export const WEAR = 0.028;
