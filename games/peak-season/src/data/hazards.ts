/** Lifts get old and stop now and then. */
export const REPAIR = {
  /** Seconds of running until a lift that was never serviced is worn out. */
  life: 900,
  /** Chance of stopping each second: at least `least`, and up to `worn` more when it is worn out. Storms make it worse. */
  chance: { least: 0.0002, worn: 0.0035, storm: 2 },
  /** Nothing breaks in the first weeks. */
  calmWeeks: 2,
  /** Seconds until the lift's own staff get it going, and with the repair crew, who first have to drive there. */
  slow: 40,
  crew: { seconds: 14, drive: 6, cost: 20_000 },
  /** How much newer a repair makes a lift. */
  better: 0.4,
  /** Servicing costs this part of what the lift cost. */
  service: 0.025,
  /** What each second stuck in the air costs a guest's mood. */
  stuck: -0.004,
};

/** Danger of avalanches, from 1 to 5, by centimeters of new snow that hasn't settled. Slopes close about once a winter. */
export const AVALANCHE = {
  levels: [9, 23, 32, 42],
  names: ['Low', 'Moderate', 'Considerable', 'High', 'Very high'],
  /** Slopes with a part at least this steep close from this level on. */
  steep: 0.34,
  closes: 4,
  /** Seconds one ski patrol team works on a slope before it can open. */
  work: 18,
  /** A helicopter does it at once. */
  helicopter: 15_000,
  /** Seconds in which new snow settles to about a third. */
  settles: 32,
};

/** Skiing off the slopes, in new snow. */
export const POWDER = {
  /** Centimeters of new snow it takes, and seconds in which that is a third gone. */
  enough: 6,
  lasts: 100,
  /** Highest danger at which groups still go. */
  most: 3,
  /** Part of regulars and experts who go when they are at the top of a lift with a good line. */
  chance: { regular: 0.09, expert: 0.38 },
  /** Others who follow the first one, and the seconds in which they join. */
  group: { most: 3, seconds: 5 },
  mood: 0.1,
  /** How much of the untouched snow each skier uses up. */
  tracks: 0.035,
  /** Chance on each run that a slab of snow breaks loose, at the highest danger they still go out in. */
  slab: 0.015,
  caught: -0.2,
};

/** Groups who walk up on touring skis and ski down again. */
export const TOUR = {
  /** Seconds between two groups, and how many people they have. */
  every: 22,
  size: [2, 4] as [number, number],
  /** Most groups on the way at once. */
  groups: 3,
  /** Meters a second uphill, before the time scale. */
  speed: 2.4,
  /** Length of the way in meters. */
  length: [800, 2200] as [number, number],
};
