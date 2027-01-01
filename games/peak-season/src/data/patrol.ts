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
  /** The same once the lifts are closed: nobody waits for a pair that has to come a second time. */
  evening: 40,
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

/** Small things on a slope that are no accident. Ski patrol stops for them when they come past. */
export const FAVORS = {
  /** A ski slid away after a fall. */
  ski: { seconds: 5, ask: 'My ski slid all the way down there!', thanks: 'Ski patrol brought my ski back. So kind!' },
  binding: { seconds: 6, ask: 'My binding won’t close any more.', thanks: 'Ski patrol fixed my binding with a screwdriver.' },
  /** After a few words they ski down together, slowly. */
  tired: { seconds: 4, ask: 'My legs are so tired. I need a break.', thanks: 'I was so tired, and ski patrol came down with me.' },
  way: { seconds: 4, ask: 'Where am I? This map makes no sense.', thanks: 'Ski patrol showed me the way.' },
  fast: { seconds: 4, ask: 'Oh no, they want to talk to me.', thanks: 'Okay, okay. I’ll ski slower.' },
  /** Nobody asks for this one: a marker at the edge has come loose. */
  pole: { seconds: 5, ask: '', thanks: '' },
} as const;
export type FavorKind = keyof typeof FAVORS;

export const FAVOR = {
  /** How many for each km skied, and how many times more often where a pair is on its way down to them, up to `ahead` meters away. */
  perKm: 0.03,
  seen: 40,
  ahead: [60, 500],
  /** At once there is one more than pairs to help, and never more than one more than this. */
  most: 7,
  /** Meters to the next one, or to an accident. */
  apart: 110,
  /** Seconds after which they get along without help. */
  alone: 16,
  mood: 0.02,
  /** Part of the stops at which a pair finds a loose marker, and how many they put up are remembered. */
  pole: 0.3,
  poles: 8,
  /** Meters per second down with somebody tired. */
  along: 4,
  /** From the edge of the slope, and what others leave free around it, in meters. */
  edge: 5,
  room: 4,
};
