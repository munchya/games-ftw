export type RaceKind = 'slalom' | 'downhill';

export interface RaceSpec {
  name: string;
  hint: string;
  /** Meters of slope it needs, and how much of a longer one it uses: always the lowest part. */
  least: number;
  most: number;
  /** Meters along the slope between two gates. */
  gap: [number, number];
  /** Meters between the poles that have to be passed. */
  width: number;
  /** Meters that the gates stand to the sides of the middle. */
  aside: [number, number];
  /** How the skis for it differ from the usual ones: how fast they turn, how much the air holds them back, and how long they are in meters. */
  skis: { turn: number; drag: number; edging: number; length: number };
}

/** Sizes of gates follow the rules of the International Ski Federation; there is more room between them, to leave time to react. */
export const RACES: Record<RaceKind, RaceSpec> = {
  slalom: {
    name: 'Slalom', hint: 'Short, quick turns around single poles', least: 280, most: 720, gap: [17, 21], width: 6, aside: [2.2, 3.2],
    skis: { turn: 1.5, drag: 4.2, edging: 0.62, length: 1.65 },
  },
  downhill: {
    name: 'Downhill', hint: 'As fast as you dare, between pairs of red panels', least: 600, most: 4500, gap: [85, 115], width: 10, aside: [2, 8],
    skis: { turn: 1, drag: 0.98, edging: 1.1, length: 2.15 },
  },
};
export const RACE_KINDS = Object.keys(RACES) as RaceKind[];

/** Seconds from the first beep to the start. */
export const COUNTDOWN = 3;
/** Pushing off with both poles. Times are in seconds, pushes in meters per second. */
export const START = {
  /** How long the push phase lasts. */
  seconds: 3,
  /** How long the pull on the poles takes: the first one, out of the crouch, and all others. */
  first: 0.34,
  drive: 0.24,
  /** The arms need this long until the next push. A bit too soon is fine, and it is perfect for a while after that. */
  beat: 0.46,
  soon: 0.09,
  window: 0.24,
  /** The first push right after the signal, one in rhythm, one that came late, and what holding the key gives. */
  perfect: 3.1,
  good: 2.2,
  late: 1.7,
  steady: 1.45,
  /** Seconds after the signal that are still a perfect start, and how long before it a press already counts. */
  quick: 0.4,
  eager: 0.25,
  /** Poles do less the faster the skis already are: nothing at this speed, but never less than this part. */
  fast: 17,
  least: 0.3,
  /** How long a racer may wait after the signal. */
  patience: 8,
  /** The platform reaches this many meters behind and in front of the racer, and its ramp ends this far down. */
  back: 3.4,
  front: 0.9,
  ramp: 11,
  /** Meters from the middle to where the platform begins to slope, and to where it ends. */
  half: 2.3,
  foot: 4.6,
};
/** Meters from the middle to the poles at the finish. */
export const FINISH = { slalom: 5.5, downhill: 8 };
/** Meters from the feet to a pole that the body still brushes. */
export const BRUSH = 0.95;

/** Made-up racers, and how much slower each is than a clean run by the computer. */
export const RIVALS: { name: string; from: string; pace: number }[] = [
  { name: 'L. Brunner', from: 'SUI', pace: 1.0 },
  { name: 'M. Hollaus', from: 'AUT', pace: 1.02 },
  { name: 'J. Savić', from: 'SRB', pace: 1.045 },
  { name: 'T. Fauré', from: 'FRA', pace: 1.07 },
  { name: 'K. Morita', from: 'JPN', pace: 1.1 },
  { name: 'E. Dalberg', from: 'NOR', pace: 1.14 },
  { name: 'P. Rinaldi', from: 'ITA', pace: 1.19 },
  { name: 'A. Kovač', from: 'SLO', pace: 1.26 },
  { name: 'S. Whitlock', from: 'USA', pace: 1.35 },
];
