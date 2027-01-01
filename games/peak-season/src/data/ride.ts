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
  /** Uphill, pushing gets slower with every bit of climb, and at `steepest` meters for each meter nobody gets ahead by it. Whoever comes to less than `stall` there turns around, this many radians per second. */
  uphill: { steepest: 0.15, stall: 1.5, turn: 1.8 },
  /** Skating uphill with both poles, as in biathlon. It looks like that from `from` meters up for each meter on. On gentle hills they make up to `slow + quick` meters per second, less the steeper it gets, and nothing at `steepest`: that is only climbed at an angle. One push takes `beat` seconds, and whoever stops there stands for `rest` seconds until the tips swing down, or for as long as they like once they have climbed. */
  climb: { from: 0.05, slow: 1.8, quick: 5.2, fade: 6, steepest: 0.8, beat: 1.05, rest: 6 },
  /** Radians per second at walking pace, and how much less at 30 m/s. */
  turn: { slow: 2.1, fast: 1.15 },
  /** Seconds until the skis are fully on their edges. */
  edging: 0.16,
  /** Part of the sideways speed that carving turns into forward speed. */
  carve: 0.62,
  /** Holding a turn for `after` seconds sets the skis on their edges, which then bite within about `bite` seconds and let go within `loose`. They need at least `speed`, and snow that grips more than `firm.from`; from `firm.to` on they hold completely. */
  cut: { after: 0.22, bite: 0.13, loose: 0.1, speed: 8, firm: { from: 4.6, to: 6.2 }, grip: 34 },
  /** Meters per second that a carved turn adds each second, `flat` at first and `deep` more under full strain, and how many the strain gives back when they come out of it. Edges that slip give nothing. */
  drive: { flat: 1.5, deep: 6, out: 2.5 },
  /** What a carved turn does to the edges: they hold a push of `free` (speed times radians per second) forever, and every `more` above it fills the strain by 1 each second. It is gone `rest` seconds after letting go. From `warn` on they slip, and at 1 the skier falls. */
  strain: { free: 18, more: 24, rest: 0.4, warn: 0.6 },
  /** The same without a race, where a whole turn from one side to the other is never too much. Only holding on at full speed is. */
  relaxed: { free: 24, more: 60 },
  jump: 6.6,
  /** Legs follow the ground when it falls away, in meters per second. Only an edge from which they would fly higher than a knee throws them off, and this much of it the legs still take. */
  stick: 6.5,
  give: 1.6,
  /** Landing harder than this, or hitting something faster than this, ends in the snow. */
  land: 21,
  crash: 4,
  /** Meters per second away from what was hit. */
  back: 5,
  fall: 2.6,
  /** The last seconds of a fall, in which they get up and turn to where they go on. */
  rise: 0.5,
  /** Running into things this often within so many meters means that somebody is trapped, and so does touching them for so many seconds without getting farther than `room`. */
  trapped: { times: 3, near: 25, seconds: 9, room: 12 },
  /** Seconds after a fall in which nobody else can be hit, and a soft bump is not the next fall. */
  safe: 3,
  /** The shape of a jump in a snow park, in meters: along the way, and how high it is there. It curves up softly, then goes straight. Its edge is the last point. */
  jumpShape: [[-13.5, 0], [-12.5, 0.034], [-11.5, 0.134], [-10.5, 0.302], [-9.5, 0.537], [-8.36, 0.887], [6.75, 6.1]] as [number, number][],
  jumpWidth: 16,
  /** Its sides fall away this steeply, and its edge evens out this much of a slope that is lower on one side, in meters for each meter. */
  jumpBank: 2.2,
  jumpLevel: 0.3,
  /** What stands where a snow park has rails: a wide box and a narrow rail, each with snow to get onto it. Meters to the left of the middle, and half their width. */
  rails: [
    { aside: 2.4, half: 0.75, shape: [[-9, 0], [-6, 0.55], [6, 0.55]] },
    { aside: -2.4, half: 0.4, shape: [[-9, 0], [-6, 0.6], [6, 0.6]] },
  ] as { aside: number; half: number; shape: [number, number][] }[],
  /** Meters: a side higher than this is a wall, and nobody moves farther than this without looking for things in the way. */
  step: 0.35,
  reach: 0.28,
  /** Meters before the end of a slope where the way down is over, in front of the lift. */
  finish: 38,
  /** How close to the middle of someone else counts as running into them. */
  person: 0.75,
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
