import { STRIDE, TRAIL } from './trail';

/** Races down a slope, and races on a cross-country trail. */
export type SlopeRace = 'slalom' | 'downhill';
export type TrailRace = 'sprint' | 'distance';
export type RaceKind = SlopeRace | TrailRace;

/** How a pair of skis differs from the usual ones. */
export interface Tune {
  /** How fast they turn, how much the air holds them back, and how slowly they get on their edges. */
  turn: number;
  drag: number;
  edging: number;
  /** Sledges and cross-country skis have no edges to carve with. */
  carves?: boolean;
  /** With poles, for the way up a hill. */
  climbs?: boolean;
  /** Without a race, edges hold for much longer before they slip. */
  relaxed?: boolean;
  /** Cross-country skis: nothing pushes but the skier, and they hold instead of sliding backwards. */
  own?: boolean;
  /** Meters per second squared, if it is not the one that makes slopes exciting. */
  gravity?: number;
}

export interface RaceSpec {
  name: string;
  hint: string;
  /** Meters of slope or trail it needs, and how much of a longer one it uses: always the last part. */
  least: number;
  most: number;
  /** Meters along the slope between two gates. */
  gap: [number, number];
  /** Meters between the poles that have to be passed. */
  width: number;
  /** Meters that the gates stand to the sides of the middle. */
  aside: [number, number];
  /** The skis for it, and how long they are in meters. */
  skis: Tune & { length: number };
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
  sprint: {
    name: 'Sprint', hint: '1.2 km at most, all out', least: TRAIL.least, most: 1200, gap: [250, 250], width: TRAIL.width, aside: [0, 0],
    skis: { ...STRIDE.skis, length: 1.95 },
  },
  distance: {
    name: 'Distance', hint: 'Several laps. Save some energy for the last climb', least: TRAIL.least, most: Infinity, gap: [250, 250], width: TRAIL.width, aside: [0, 0],
    skis: { ...STRIDE.skis, length: 1.95 },
  },
};
export const RACE_KINDS: readonly SlopeRace[] = ['slalom', 'downhill'];
export const TRAIL_KINDS = ['sprint', 'distance'] as const;
/** A distance race has as many laps as it takes to ski this many meters. */
export const DISTANCE = 3000;

/** Why nobody can race right now. */
export const NO_RACES = 'No races at night, the groomers are out. They start again in the morning.';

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
export const FINISH: Record<RaceKind, number> = { slalom: 5.5, downhill: 8, sprint: TRAIL.width / 2, distance: TRAIL.width / 2 };
/** Behind the finish of a slope: room to slow down, with nets along both sides and air cushions across its end. */
export const RUNOUT = {
  /** Meters from the finish to the cushions, if nothing stands there. */
  long: { slalom: 70, downhill: 100 } as Record<SlopeRace, number>,
  /** Where there is less room it may be shorter: these parts of it are tried one after the other. */
  parts: [1, 0.8, 0.6, 0.45],
  /** Meters that the finish may move up for it, and the part of the race that has to be left. */
  climb: 260,
  least: 0.6,
  /** Meters from the edge of the slope to the nets, from the middle to them at least, and from them to whatever stands outside. */
  edge: 2,
  narrow: { slalom: 7, downhill: 9.5 } as Record<SlopeRace, number>,
  clear: 2,
  /** The nets begin this far before the finish. */
  before: 10,
  /** How deep and high the cushions are, and how far someone sinks into them. */
  deep: 2.4,
  high: 1.9,
  sink: 1.4,
  /** Friction of the loose snow there, and of a cushion. */
  snow: 0.2,
  cushion: 7,
  /** Meters before the cushions where racers want to stand, and how hard they brake for it, in meters per second squared. */
  stop: 7,
  brake: 10.5,
};
/** Meters from the feet to a pole that the body still brushes. */
export const BRUSH = 0.95;

/** Who the player races against. */
export type LevelName = 'village' | 'national' | 'world';
export const LEVEL_NAMES: LevelName[] = ['village', 'national', 'world'];
/** Who comes to see the medals. `rows` of `each` people stand behind the fence on both sides, `behind` rows of them behind the photographers, and one of so many waves a `flag`. */
export interface Gathering {
  rows: number;
  each: number;
  behind: number;
  flag: number;
  kneeling: number;
  standing: number;
  officials: number;
  television: boolean;
  papers: number;
  /** Meters from the middle of the place to its edge. */
  room: number;
}
export const GATHERINGS: Record<LevelName, Gathering> = {
  village: { rows: 1, each: 5, behind: 0, flag: 0, kneeling: 2, standing: 1, officials: 1, television: false, papers: 140, room: 9.5 },
  national: { rows: 2, each: 8, behind: 0, flag: 8, kneeling: 5, standing: 2, officials: 2, television: true, papers: 420, room: 9.5 },
  world: { rows: 4, each: 8, behind: 3, flag: 4, kneeling: 6, standing: 6, officials: 2, television: true, papers: 700, room: 11 },
};
export interface RaceLevel {
  name: string;
  hint: string;
  /** Everyone's times, compared with a clean run by the computer. */
  pace: Record<RaceKind, number>;
  /** Euros for gold, silver and bronze, the first time in a winter. */
  prizes: [number, number, number];
  /** Their names, from the fastest to the slowest. All of them are made up. */
  racers: [name: string, from: string][];
}
export const LEVELS: Record<LevelName, RaceLevel> = {
  village: {
    name: 'Village cup', hint: 'Bakers, teachers and ski instructors. A medal here opens the national race.', pace: { slalom: 1.2, downhill: 1.2, sprint: 1.2, distance: 1.2 }, prizes: [25_000, 15_000, 8_000],
    racers: [['The ski teacher', ''], ['The postie', ''], ['The baker', ''], ['The groomer driver', ''], ['The hotel cook', ''], ['The lift engineer', ''], ['The doctor', ''], ['The music teacher', ''], ['The mayor', '']],
  },
  national: {
    name: 'National race', hint: 'The best of the country. A medal here opens the World Cup.', pace: { slalom: 1.08, downhill: 1.08, sprint: 1.08, distance: 1.08 }, prizes: [80_000, 45_000, 25_000],
    racers: [['N. Keller', ''], ['V. Marin', ''], ['S. Oberhofer', ''], ['D. Lazić', ''], ['R. Bonvin', ''], ['H. Mori', ''], ['F. Egger', ''], ['T. Vidmar', ''], ['C. Moretti', '']],
  },
  world: {
    name: 'World Cup', hint: 'The fastest racers there are.', pace: { slalom: 1, downhill: 0.975, sprint: 1, distance: 1 }, prizes: [250_000, 140_000, 80_000],
    racers: [['L. Brunner', 'SUI'], ['M. Hollaus', 'AUT'], ['J. Savić', 'SRB'], ['T. Fauré', 'FRA'], ['K. Morita', 'JPN'], ['E. Dalberg', 'NOR'], ['P. Rinaldi', 'ITA'], ['A. Kovač', 'SLO'], ['S. Whitlock', 'USA']],
  },
};
/** How much slower than the pace of their race each of them is, from the fastest to the slowest. */
export const PACES = [1.0, 1.02, 1.045, 1.07, 1.1, 1.14, 1.19, 1.26, 1.35];
export const MEDALS = ['Gold', 'Silver', 'Bronze'] as const;
