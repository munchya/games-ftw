/** Ski patrollers work in pairs. */
export const PATROL = {
  /** Pairs the village has, and how many come with each station. */
  pairs: 1,
  perStation: 2,
  /** Meters per second on skis: looking around, on the way to an accident, and with the sled. */
  speed: { patrol: 6.5, call: 14, sled: 7 },
  /** The same between lifts and slopes, and by car through the village, if it is farther than `far` meters. */
  skate: 5,
  drive: { speed: 11, far: 350 },
  /** On the slope they stop after about this many meters, and look around for this many seconds. */
  every: 230,
  look: 7,
  /** Seconds they look around at the top of a lift, at most: a single pair, and many. */
  rest: 6,
  stay: 22,
  /** Meters the second one is behind the first. */
  behind: 14,
};

export const ACCIDENT = {
  /** How many for each km skied. Everything below makes them more likely. */
  perKm: 0.009,
  worn: 1.5,
  crowded: 0.8,
  /** On the hardest color someone dares to ski. */
  hard: 1,
  /** None in the first weeks, and never more than this many at once. */
  calmWeeks: 1,
  most: 6,
  /** Meters between two on the same slope, and to both of its ends. */
  apart: 150,
  ends: 90,
  /** Seconds until ski patrol hears about it: on a slope they watch, and on one they don't. */
  heard: { watched: 1.5, far: 12 },
  /** Seconds of help in the snow. */
  help: 9,
  /** Seconds of waiting that are fine, after which everybody minds, and after which friends bring them down. */
  patience: 32,
  enough: 120,
};

/** The part of a slope that is closed around an accident, in meters. */
export const CLOSURE = {
  /** From the crossed skis down to the end of it. */
  above: 20,
  below: 10,
  /** Where skiers begin to move over, and where they are back. */
  before: 50,
  after: 32,
  /** From the injured person toward the middle. */
  room: 6,
  /** How much slower others ski past. */
  slower: 0.75,
};
