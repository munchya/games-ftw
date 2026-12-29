/** Tricks off the jumps and rails of a snow park. Angles in radians, times in seconds. */
export const TRICKS = {
  /** Jumps carry a little longer than in real life, so there is time to do something. */
  float: 0.72,
  /** Fastest turning around the way up, and over the head. */
  spin: 8.4,
  flip: 7.8,
  /** How far off a landing may be. */
  sloppy: { spin: 0.9, flip: 1.05 },
  /** Rails pull in whoever comes close: meters before the rail, and to its side. */
  catch: { from: 27, aside: 2.5 },
  /** Seconds until a combo is over. The next jump is about 95 m away. */
  combo: 11,
  most: 4,
  points: { air: 50, grab: 100, grabSecond: 260, flip: 600, meter: 14, slide: 1.6, clean: 1.2, again: 0.5, mixed: 0.3 },
};
