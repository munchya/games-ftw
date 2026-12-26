/** Easiest first. */
export const COLORS = ['green', 'blue', 'red', 'black'] as const;
export type SlopeColor = (typeof COLORS)[number];

/** Steepest sustained part each color allows, as drop per meter across. */
export const COLOR_LIMITS: Record<SlopeColor, number> = { green: 0.15, blue: 0.25, red: 0.4, black: 0.6 };

/** "Sustained" means over this many meters. */
export const SUSTAINED = 100;
export const MIN_SLOPE_LENGTH = 150;
/** Meters across: what a slope starts with, and what it can be changed to. */
export const SLOPE_WIDTH = 36;
export const WIDTHS = { min: 24, max: 60, step: 6 };
/** Meters a slope may climb back up over a bump. */
export const MAX_CLIMB = 6;

/** Ends this close together are joined, in meters. */
export const JOIN = 60;
export const VILLAGE_JOIN = 200;
