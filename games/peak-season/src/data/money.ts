import type { LiftType } from './lifts';

export type ModeName = 'bluebird' | 'boss';

export interface Mode {
  name: string;
  hint: string;
  money: number;
  /** Building prices are multiplied by this. */
  costs: number;
  /** How much more than fair guests accept paying. */
  tolerance: number;
  /** Queue seconds nobody minds. */
  patience: number;
  /** What the bank lends when asked. */
  credit: number;
  /** Interest on loans, for each week. */
  interest: number;
  /** Whether running out of money can close the resort. */
  canClose: boolean;
  /** How many stars less guest groups ask for, and how much of a bad spot counts. */
  easier: number;
  harm: number;
}

export const MODES: Record<ModeName, Mode> = {
  bluebird: {
    name: 'Bluebird Day',
    hint: 'Relaxed. Lots of money, building costs 40% less, and the bank always helps. You can’t lose.',
    money: 12_000_000, costs: 0.6, tolerance: 1.2, patience: 14, credit: 0, interest: 0, canClose: false, easier: 0.4, harm: 0.5,
  },
  boss: {
    name: 'Mountain Boss',
    hint: 'A real business. Less money, loans with interest, demanding guests, and only one rescue if you go broke.',
    money: 6_000_000, costs: 1, tolerance: 1, patience: 9, credit: 6_000_000, interest: 0.005, canClose: true, easier: 0, harm: 1,
  },
};

export const LIFT_COSTS: Record<LiftType, { base: number; perMeter: number; perRise: number; staff: number; power: number }> = {
  button: { base: 150_000, perMeter: 160, perRise: 300, staff: 4, power: 90 },
  chair: { base: 420_000, perMeter: 330, perRise: 550, staff: 9, power: 280 },
  fast: { base: 1_050_000, perMeter: 580, perRise: 800, staff: 13, power: 520 },
  gondola: { base: 1_900_000, perMeter: 800, perRise: 900, staff: 18, power: 700 },
};
export const SLOPE_COST_PER_METER = 110;

/** Preparing the land, in euros: for each square meter of forest or loose rock, and each road or stream to cross. */
export const LAND_COSTS = { forest: 3, scree: 5, road: 90_000, stream: 25_000 };

/** Length of a week in seconds at normal speed. */
export const WEEK = 42;
export const WEEKS_IN_WINTER = 16;
/** Ski days a week for each person on the mountain: people come and go three times a day, all 7 days. */
export const SKI_DAYS = 21;

export const PRICES = {
  pass: { start: 42, min: 10, max: 150, step: 2 },
  /** Per person and day. */
  meal: 13,
  rental: 19,
  lesson: 38,
  /** An evening in the bar or the spa. */
  bar: 14,
  spa: 45,
  /** Times as much as a normal meal. */
  fine: 3,
};

/** Price and service levels the player can choose. */
export const LEVELS = {
  low: { price: 0.75, draw: 1.12, mood: 0.04 },
  normal: { price: 1, draw: 1, mood: 0 },
  high: { price: 1.3, draw: 0.84, mood: -0.06 },
};
export type Level = keyof typeof LEVELS;
export const SERVICE: Record<Level, { wages: number; mood: number }> = {
  low: { wages: 0.8, mood: -0.08 },
  normal: { wages: 1, mood: 0 },
  high: { wages: 1.35, mood: 0.07 },
};

export const RUNNING = {
  /** Euros a week. */
  wage: 1000,
  perKilowatt: 24,
  /** Part of the building price. */
  upkeep: 0.004,
  office: 18_000,
  slopePerMeter: 3,
};

export const LOAN_STEP = 1_000_000;
export const RESCUE = { amount: 2_000_000, interest: 0.01 };
export const RESALE = 0.5;
export const CAMPAIGN = { cost: 160_000, weeks: 4, draw: 1.3 };
/** Skiers who come for the day without needing a hotel. */
export const DAY_GUESTS = 70;
