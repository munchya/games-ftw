/** Cross-country trails: loops from the village. */
export const TRAIL = {
  /** Meters across: two pairs of tracks and room to skate between them. */
  width: 8,
  /** Shortest and longest, in meters. */
  least: 800,
  most: 6000,
  /** Steepness counts over this many meters, and may be this much at most. */
  sustained: 60,
  steepest: 0.18,
  /** A click this close to the start closes the loop. */
  closes: 60,
  /** Bridges and pipes for something this narrow cost this part of what a slope pays. */
  crossing: 0.3,
  /** Two parts may be next to each other, or on a slope, for this many meters: plenty to cross it. */
  touch: 60,
  /** Parts of the same trail only count as two when they are this far apart along it. */
  apart: 90,
  /** Meters each skier needs to feel free. */
  room: 45,
  costPerMeter: 45,
  /** How fast skiers wear it out, compared with a slope. */
  wear: 0.5,
};

/** Easiest first: how steep each may be, and how many meters it may climb per kilometer. */
export const TRAIL_GRADES = {
  blue: { name: 'Easy', steepest: 0.06, climb: 25 },
  red: { name: 'Medium', steepest: 0.1, climb: 45 },
  black: { name: 'Hard', steepest: 0.18, climb: Infinity },
};
export type TrailColor = keyof typeof TRAIL_GRADES;
