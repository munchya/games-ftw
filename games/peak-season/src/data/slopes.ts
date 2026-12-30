/** Easiest first. */
export const COLORS = ['green', 'blue', 'red', 'black'] as const;
export type SlopeColor = (typeof COLORS)[number];

/** Steepest sustained part each color allows, as drop per meter across. */
export const COLOR_LIMITS: Record<SlopeColor, number> = { green: 0.15, blue: 0.25, red: 0.4, black: 0.6 };

/** "Sustained" means over this many meters. */
export const SUSTAINED = 100;
export const MIN_SLOPE_LENGTH = 150;
/** Meters across: what a slope starts with, and what it can be changed to. */
export const SLOPE_WIDTH = 48;
export const WIDTHS = { min: 36, max: 72, step: 6 };
/** Slopes were this much narrower in resorts saved before 28 December 2026. */
export const WIDENED = 12;
/** Meters a slope may climb back up over a bump. */
export const MAX_CLIMB = 6;

/** Ends this close together are joined, in meters. */
export const JOIN = 60;
export const VILLAGE_JOIN = 200;

/** Normal slope, snow park with jumps, sledge run or cross-country trail. Powder is open mountain where nobody built anything. */
export type SlopeUse = 'ski' | 'park' | 'sledge' | 'powder' | 'trail';
export const USES = {
  ski: { name: 'Ski slope', hint: 'For everyone' },
  park: { name: 'Snow park', hint: 'Jumps and rails, for good skiers' },
  sledge: { name: 'Sledge run', hint: 'Narrow and cheap, for families' },
  trail: { name: 'Cross-country trail', hint: 'A loop from the village, up and down' },
} satisfies Partial<Record<SlopeUse, { name: string; hint: string }>>;
/** What a slope down the mountain can be built as. Trails are loops with their own rules. */
export type BuiltUse = Exclude<keyof typeof USES, 'trail'>;
export const PARK_COST_PER_METER = 130;
export const SLEDGE = {
  width: 12,
  /** Steepest part a sledge can take. */
  steepest: 0.3,
  /** Euros to rent one. Each drawn run stands for about two weeks of them. */
  price: 8,
  days: 14,
};
