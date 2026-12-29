/** How it feels when the player skis. A bit stronger than in real life, so there is always something to do. */
export const RIDE = {
  /** Meters per second squared. */
  gravity: 23,
  /** Air resistance standing and in a tuck; with gravity this decides the top speed. */
  drag: { up: 0.0038, tuck: 0.0021 },
  brake: 16,
  /** Everyone starts with a good push. */
  start: 12,
  /** Skating over flat ground: how hard, and up to which speed, on their own and when the player wants to go faster. */
  push: { force: 7, until: 12, faster: 18, gentle: 2 },
  /** Radians per second at walking pace, and how much less at 30 m/s. */
  turn: { slow: 2.1, fast: 1.15 },
  /** Seconds until the skis are fully on their edges. */
  edging: 0.16,
  /** Part of the sideways speed that carving turns into forward speed. */
  carve: 0.62,
  jump: 6.6,
  /** Bumps throw a skier off the ground only when it falls away faster than this. */
  stick: 1.6,
  /** Landing harder than this, or hitting something faster than this, ends in the snow. */
  land: 21,
  crash: 4,
  fall: 2.1,
  /** Seconds after a fall in which nothing can be hit, to get away from the tree. */
  safe: 1.4,
  /** The shape of a jump in a snow park, in meters: along the way, and how high it is there. Its edge is the last point. */
  jumpShape: [[-13.5, 0], [-6.75, 1.2], [0, 3.8], [6.75, 6.1]] as [number, number][],
  jumpWidth: 16,
  /** How close to the middle of someone else counts as running into them. */
  person: 0.75,
  /** Meters around a tower of a lift in which nobody gets through. */
  tower: 2.6,
  /** Meters to the sides that a slope's snow reaches over its edge. */
  edge: 4,
};

/** Friction (as part of gravity), and how firmly edges hold, on each kind of ground. */
export const SURFACES = {
  groomed: { friction: 0.015, grip: 7 },
  worn: { friction: 0.045, grip: 4 },
  powder: { friction: 0.085, grip: 3.2 },
  ice: { friction: 0.008, grip: 0.9 },
  rough: { friction: 0.3, grip: 5 },
};
