import { seeded } from '../../../shared/random';
import { BRUSH, DISTANCE, FINISH, type LevelName, LEVELS, PACES as FIELD, RACE_KINDS, RACES, type RaceKind, RUNOUT, type SlopeRace, START, type TrailRace } from '../data/race';
import { closest } from './network';
import { type Input, Ride, type RideWorld } from './ride';
import type { SlopeState, TrailState } from './resort';
import { along, type PathPoint } from './slope';
import { Start } from './start';
import { pace as skier, Strider } from './stride';
import { distance, type Point, type Terrain } from './terrain';
import { TRAIL } from '../data/trail';
import { filmOf, type Track } from './track';

/** A place on a slope: the unit vectors downhill (f) and to the right (r) of someone who skis there. */
export interface Frame extends Point {
  fx: number;
  fz: number;
  rx: number;
  rz: number;
}
/** The same directions as the strips of snow are drawn with, so painted lines and gates fit together. */
export function frame(path: PathPoint[], at: number): Frame {
  const length = path[path.length - 1].at;
  const [p, a, b] = [along(path, at), along(path, Math.max(0, at - 14)), along(path, Math.min(length, at + 14))];
  const run = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const [fx, fz] = [(b.x - a.x) / run, (b.z - a.z) / run];
  return { ...p, fx, fz, rx: -fz, rz: fx };
}

export interface Gate extends Frame {
  /** Meters along the slope. */
  at: number;
  /** Meters to the right of the middle: where racers have to pass, from and to. */
  from: number;
  to: number;
  /** Where poles stand; the first is the one to turn around. */
  poles: number[];
  /** Which side of the turning pole is the right one: 1 is its right. 0 means through the middle. */
  side: -1 | 0 | 1;
  color: 'red' | 'blue';
  finish?: boolean;
}

/** The closed room behind a finish. */
export interface Runout {
  /** Meters along the slope where the nets begin, and where the cushions do. */
  from: number;
  end: number;
  /** Meters from the middle to the net on the left and on the right, at evenly spaced places from `from` to behind the cushions. */
  sides: { at: number; left: number; right: number }[];
}
export interface Course {
  kind: RaceKind;
  path: PathPoint[];
  start: number;
  finish: number;
  /** How often it goes around a trail. */
  laps?: number;
  /** In the order they are passed; the last one is the finish. */
  gates: Gate[];
  /** Where racers slow down after it. Trails just go on. */
  runout?: Runout;
  /** Meters to the right of the middle that the line painted on the snow runs at. */
  line(at: number): number;
}

export const raceable = (slope: Pick<SlopeState, 'length' | 'use'>, kind: RaceKind): boolean => slope.use === ((RACE_KINDS as readonly RaceKind[]).includes(kind) ? 'ski' : 'trail') && slope.length >= RACES[kind].least;

/** Meters that a course keeps away from towers of lifts, and along the slope how far gates move for one. */
const CLEAR = { slalom: { away: 4.6, reach: 110, tight: 24 }, downhill: { away: 9.5, reach: 230, tight: 100 } };

/** What a course has to go around. A tower is small, a station has a size in meters around its middle. */
export interface InTheWay extends Point {
  r?: number;
}

/** The finish of a slope and the room behind it: as far down as possible, but never so that racers end up in a lift. */
function runoutOn({ path, length, width }: Pick<SlopeState, 'path' | 'length' | 'width'>, kind: SlopeRace, towers: readonly InTheWay[]): { finish: number; runout: Runout } {
  const { long, parts, climb, least, edge, narrow, clear, before, deep } = RUNOUT;
  const piece = path[1].at;
  const most = width / 2 - edge;
  const last = length - deep - 2;
  const start = Math.min(40, length / 8);
  const highest = Math.max(start + (length - start) * least, length - climb - long[kind]);
  const near = towers.filter(t => closest(path, t).away < width / 2 + (t.r ?? 1) + clear && closest(path, t).at > highest - 60);
  const known = new Map<number, number>();
  /** Free meters to one side of the middle. */
  const free = (at: number, side: 1 | -1): number => {
    const key = Math.round(at * 10) * side;
    let room = known.get(key) ?? -2;
    if (room === -2) {
      room = -1;
      while (room < most && near.every(t => distance(spotOn(path, at, side * Math.min(most, room + 1)), t) > (t.r ?? 1) + clear)) room = Math.min(most, room + 1);
      known.set(key, room);
    }
    return room;
  };
  const plan = (lowest: number, part: number) => {
    const finish = Math.floor((lowest - long[kind] * part) / piece) * piece;
    const end = finish + long[kind] * part;
    const from = finish - before;
    const pieces = Math.ceil((end + deep - from) / 4);
    const sides = Array.from({ length: pieces + 1 }, (_, i) => {
      const at = from + ((end + deep - from) * i) / pieces;
      return { at, left: free(at, -1), right: free(at, 1) };
    });
    // Nets lead softly around what stands at the side.
    for (const way of [1, -1]) {
      for (let i = way > 0 ? 1 : pieces - 1; i >= 0 && i <= pieces; i += way) {
        sides[i].left = Math.min(sides[i].left, sides[i - way].left + 2);
        sides[i].right = Math.min(sides[i].right, sides[i - way].right + 2);
      }
    }
    return { finish, runout: { from, end, sides } };
  };
  for (const part of parts) {
    for (let end = last; ; end -= 2) {
      const one = plan(end, part);
      if (one.finish < highest) break;
      if (one.runout.sides.every(s => Math.min(s.left, s.right) >= narrow[kind])) return one;
    }
  }
  // Something stands everywhere. Then the nets go around it as well as they can.
  const one = plan(last, parts[parts.length - 1]);
  for (const s of one.runout.sides) [s.left, s.right] = [Math.max(narrow[kind], s.left), Math.max(narrow[kind], s.right)];
  return one;
}

/** The same slope always gets the same course. `towers` are what stands in the way. */
export function courseOn(slope: Pick<SlopeState, 'id' | 'path' | 'length' | 'width'>, kind: SlopeRace, towers: readonly InTheWay[] = []): Course {
  const { path, length, width } = slope;
  const { gap, aside, width: wide, most } = RACES[kind];
  const random = seeded(slope.id * 31 + Math.round(length) + (kind === 'slalom' ? 7 : 0));
  const between = ([low, high]: [number, number]) => low + (high - low) * random();
  // Whole pieces of the path, so the painted line can use the same ones.
  const piece = path[1].at;
  const { finish, runout } = runoutOn(slope, kind, towers);
  const start = Math.max(Math.ceil(Math.min(40, length / 8) / piece), Math.ceil((finish - most) / piece)) * piece;
  const room = Math.max(1, width / 2 - 4 - wide / 2);
  const gates: Gate[] = [];
  let side: 1 | -1 = random() < 0.5 ? 1 : -1;
  const first = kind === 'slalom' ? 22 : 70;
  for (let at = start + first; at < finish - (kind === 'slalom' ? 16 : 55); at += between(gap)) {
    const color = kind === 'slalom' && gates.length % 2 ? 'blue' : 'red';
    // Positive when the slope turns left.
    const [a, b] = [frame(path, at - 20), frame(path, at + 20)];
    const bend = a.fx * b.rx + a.fz * b.rz;
    if (kind === 'slalom') {
      const sharp = Math.abs(bend) > 0.45;
      if (sharp) side = bend > 0 ? 1 : -1;
      // Around a corner there is one long turn, not many short ones.
      const pole = sharp ? 0 : side * between(aside);
      gates.push({ ...frame(path, at), at, side, color, poles: [pole], from: side > 0 ? pole : pole - wide, to: side > 0 ? pole + wide : pole });
    } else {
      // In bends the gate is on the inside, where a fast line cuts the corner.
      if (Math.abs(bend) > 0.2) side = bend < 0 ? 1 : -1;
      const middle = side * Math.min(room, between(aside));
      gates.push({ ...frame(path, at), at, side: 0, color, poles: [middle - wide / 2, middle + wide / 2], from: middle - wide / 2, to: middle + wide / 2 });
    }
    side = side > 0 ? -1 : 1;
  }
  const half = FINISH[kind];
  gates.push({ ...frame(path, finish), at: finish, side: 0, color: 'red', poles: [-half, half], from: -half, to: half, finish: true });
  // The start moves aside like a gate.
  const grid: Gate = { ...frame(path, start), at: start, side: 0, color: 'red', poles: [0], from: 0, to: 0 };
  const run = (g: Gate) => (g.side ? g.poles[0] + g.side * 1.15 : (g.from + g.to) / 2);
  for (const tower of towers) {
    const { at, away } = closest(path, tower);
    // A station also is in the way of a start right below it.
    if (away > width / 2 + (tower.r ?? 6) || at < start - (tower.r ?? 0) - 4 || at > finish) continue;
    const f = frame(path, at);
    const aside = (tower.x - f.x) * f.rx + (tower.z - f.z) * f.rz;
    const { away: small, reach, tight } = CLEAR[kind];
    const free = tower.r ? tower.r + 3 : small;
    const near = [grid, ...gates].filter(g => !g.finish && Math.abs(g.at - at) < reach);
    // All of them go to the side with more room.
    const way = aside > 0 ? -1 : 1;
    const short = Math.max(0, ...near.filter(g => Math.abs(g.at - at) < tight).map(g => free - (run(g) - aside) * way));
    for (const g of near) {
      const wish = short * way * Math.min(1, (reach - Math.abs(g.at - at)) / (reach - tight));
      const most = Math.max(0, width / 2 - 1.5 - Math.max(...g.poles.map(p => p * way)));
      const move = Math.sign(wish) * Math.min(Math.abs(wish), most);
      g.poles = g.poles.map(p => p + move);
      g.from += move;
      g.to += move;
    }
  }
  // Racers pass close to the pole they turn around.
  const knots = [{ at: start, x: grid.poles[0] }, ...gates.map(g => ({ at: g.at, x: run(g) }))];
  const line = (at: number): number => {
    const i = knots.findIndex(k => k.at > at);
    if (i <= 0) return knots[i < 0 ? knots.length - 1 : 0].x;
    const [a, b] = [knots[i - 1], knots[i]];
    return a.x + (b.x - a.x) * (0.5 - Math.cos(((at - a.at) / (b.at - a.at)) * Math.PI) / 2);
  };
  return { kind, path, start, finish, runout, gates, line };
}

/** Meters that skiers may glide on after the finish of a trail. */
const OUT = 200;
/** A race on a trail: its laps one after the other. A sprint is the last part of one lap. */
export function trailCourse({ path, length }: Pick<TrailState, 'path' | 'length'>, kind: TrailRace): Course {
  const { most, gap, width } = RACES[kind];
  const laps = kind === 'sprint' ? 1 : Math.ceil(DISTANCE / length);
  const finish = laps * length;
  const start = kind === 'sprint' ? Math.max(0, length - most) : 0;
  const pieces = path.length - 1;
  const all = laps * pieces + Math.min(pieces, Math.ceil(OUT / path[1].at));
  // The last point of a lap is the first one of the next.
  const way = Array.from({ length: all + 1 }, (_, i) => ({ ...path[i % pieces], at: Math.floor(i / pieces) * length + path[i % pieces].at }));
  const gates: Gate[] = [];
  const add = (at: number, finish = false) => gates.push({ ...frame(way, at), at, from: -width / 2, to: width / 2, poles: [], side: 0, color: 'red', finish });
  for (let at = start + gap[0]; at < finish - gap[0] / 4; at += gap[0]) add(at);
  add(finish, true);
  return { kind, path: way, start, finish, laps, gates, line: () => TRAIL.tracks };
}

/** The spot on a course a bit to the right of the middle. */
export function spotOn(path: PathPoint[], at: number, aside: number): Frame {
  const f = frame(path, at);
  return { ...f, x: f.x + f.rx * aside, z: f.z + f.rz * aside };
}

/** Where a racer waits, and which way they look. */
export const gridOf = ({ path, start, line }: Course): [Point, Point] => [spotOn(path, start, line(start)), spotOn(path, start + 9, line(start + 9))];

const ease = (from: number, to: number, v: number): number => {
  const f = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return f * f * (3 - 2 * f);
};
/** How high the snow of the start is piled up at a spot: a level platform, with a steep ramp down to the slope. */
export function startHill({ path, start, line }: Course, terrain: Terrain): (p: Point) => number {
  const f = spotOn(path, start, line(start));
  const toward = spotOn(path, start + 9, line(start + 9));
  const run = Math.hypot(toward.x - f.x, toward.z - f.z);
  const [fx, fz] = [(toward.x - f.x) / run, (toward.z - f.z) / run];
  const { back, front, ramp, half, foot } = START;
  // Level with the slope behind it, so it is the higher the steeper the slope is.
  const level = Math.max(terrain.height(f.x, f.z) + 0.8, terrain.height(f.x - fx * back, f.z - fz * back) + 0.15);
  const edge = level - terrain.height(f.x + fx * front, f.z + fz * front);
  return p => {
    const [dx, dz] = [p.x - f.x, p.z - f.z];
    const [ahead, aside] = [dx * fx + dz * fz, Math.abs(dx * fz - dz * fx)];
    if (ahead < -back - 4 || ahead > ramp || aside > foot) return 0;
    const high = ahead > front ? edge * (1 - ease(front, ramp, ahead)) : Math.max(0, level - terrain.height(p.x, p.z)) * ease(-back - 4, -back, ahead);
    return high * (1 - ease(half, foot, aside));
  };
}

export interface Best {
  time: number;
  splits: number[];
}

/** Watches someone go down a course: which gates they pass, and how long it takes. */
export class Race {
  /** Seconds since the start, exact at the finish. */
  time = 0;
  /** Which gate comes next. */
  next = 0;
  /** The first gate they went past on the wrong side, counted from 1. Their time doesn't count. */
  missed: number | null = null;
  done = false;
  /** Seconds after a third and two thirds of the way. */
  splits: number[] = [];
  /** Seconds at each gate that was passed or missed. */
  passed: number[] = [];
  /** The poles touched since somebody last asked. */
  touched: { gate: number; pole: number }[] = [];
  private last: Point;
  private was: number;

  constructor(
    readonly course: Course,
    start: Point,
    /** Meters along the course, from someone who knows. The closest point says little on a trail that comes past the same place again. */
    private readonly progress: (() => number) | null = null,
  ) {
    this.last = { x: start.x, z: start.z };
    this.was = progress?.() ?? 0;
  }

  /** Which lap it is, counted from 1. */
  get lap(): number {
    const { finish, laps = 1 } = this.course;
    return Math.min(laps, Math.floor((this.was / finish) * laps + 1e-6) + 1);
  }

  /** Call after each small step of the skier. */
  step({ x, z }: Point, seconds: number): void {
    if (this.done) return;
    const { last, course } = this;
    this.last = { x, z };
    this.time += seconds;
    const gate = course.gates[this.next];
    const before = (last.x - gate.x) * gate.fx + (last.z - gate.z) * gate.fz;
    const after = (x - gate.x) * gate.fx + (z - gate.z) * gate.fz;
    const near = Math.hypot(x - gate.x, z - gate.z) < 45;
    let f = 1;
    let good = false;
    if (this.progress) {
      const [from, to] = [this.was, this.progress()];
      this.was = to;
      if (to < gate.at) return;
      f = to > from ? Math.max(0, (gate.at - from) / (to - from)) : 1;
      good = true;
    } else if (near && before < 0 && after >= 0) {
      f = before / (before - after);
      const [px, pz] = [last.x + (x - last.x) * f - gate.x, last.z + (z - last.z) * f - gate.z];
      const aside = px * gate.rx + pz * gate.rz;
      good = aside > gate.from && aside < gate.to;
      gate.poles.forEach((pole, i) => {
        if (!gate.finish && Math.abs(aside - pole) < BRUSH) this.touched.push({ gate: this.next, pole: i });
      });
      // Falling and sliding through is fine, going around is not.
    } else {
      // Far to the side, or around a bend: past it without ever having been in it.
      const way = closest(course.path, { x, z }).at;
      if (way < gate.at + 14) return;
    }
    if (!good) this.missed ??= this.next + 1;
    this.next++;
    this.passed.push(this.time - seconds * (1 - f));
    const third = (course.gates.length / 3) * (this.splits.length + 1);
    if (gate.finish) {
      this.time -= seconds * (1 - f);
      this.done = true;
    } else if (this.splits.length < 2 && this.next >= third) this.splits.push(this.time - seconds * (1 - f));
  }
}

/** Meters between two gates of a slalom. */
const GAP = (RACES.slalom.gap[0] + RACES.slalom.gap[1]) / 2;

/** Steers down a course the way a good racer would. `pace` is the speed they don't want to exceed, in meters per second. */
export function pilot(ride: Ride, { path, line, finish, kind }: Course, pace: number): Input {
  const { speed } = ride;
  const { at } = closest(path, ride);
  const ahead = Math.min(finish + 20, at + (kind === 'slalom' ? 2 + speed * 0.28 : 6 + speed * 0.62));
  // Looking ahead cuts corners, so between poles they aim a little wider. The gates may all stand to one side, away from a tower.
  const here = line(ahead);
  const middle = (line(ahead - GAP) + 2 * here + line(ahead + GAP)) / 4;
  const goal = spotOn(path, ahead, kind === 'slalom' ? here + (here - middle) * 0.4 : here);
  const want = Math.atan2(goal.x - ride.x, goal.z - ride.z);
  const going = speed > 3 ? Math.atan2(ride.vx, ride.vz) : ride.heading;
  const off = Math.atan2(Math.sin(want - going), Math.cos(want - going));
  return { steer: Math.max(-1, Math.min(1, -off * 5)), tuck: speed < pace && Math.abs(off) < 0.12, brake: speed > pace, jump: false };
}

const PACES: Record<SlopeRace, number[]> = { slalom: [24, 17, 12, 9.5], downhill: [60, 32, 24, 17] };
/** The fastest clean run of the computer, which the others are measured by. Null if even it can't get down. */
export function cleanRun(course: Course, world: RideWorld, pacing?: Pacing): Track | null {
  const step = 1 / 60;
  if (course.kind === 'sprint' || course.kind === 'distance') return cleanLap(course, world, pacing);
  for (const pace of PACES[course.kind]) {
    const ride = new Ride(world, ...gridOf(course), RACES[course.kind].skis);
    const race = new Race(course, ride);
    const go = new Start(ride);
    const film = filmOf(course.kind);
    while (!race.done && race.missed === null && ride.time < 600) {
      if (go.since >= START.beat) go.push();
      go.step(step);
      const input = pilot(ride, course, pace);
      ride.step({ ...input, tuck: input.tuck && go.over }, step);
      race.step(ride, step);
      film.note(ride, race.time);
    }
    // Slower paces are only for courses too hard for this one.
    if (race.done && race.missed === null) return film.done(ride, race.time, race.passed);
  }
  return null;
}
/** How fast a good racer is on a trail and how steep it is, at each piece of so many meters after the start. */
export interface Pacing {
  speed: number[];
  climb: number[];
}
export const PIECE = 5;
/** The same on a trail, where the computer moves in rhythm. Fills in `pacing`, if somebody needs it. */
export function cleanLap(course: Course, world: RideWorld, pacing?: Pacing): Track | null {
  const step = 1 / 60;
  const ride = new Ride(world, ...gridOf(course), RACES[course.kind].skis);
  const strider = new Strider(ride, course.path, course.start);
  const race = new Race(course, ride, () => strider.at);
  const film = filmOf(course.kind);
  while (!race.done) {
    if (ride.time > 3600) return null;
    strider.step(skier(strider), step);
    race.step(ride, step);
    const piece = Math.floor((strider.at - course.start) / PIECE);
    if (pacing && piece >= pacing.speed.length) {
      pacing.speed.push(ride.speed);
      pacing.climb.push(ride.climb);
    }
    film.note(ride, race.time);
  }
  return film.done(ride, race.time, race.passed);
}
export const clean = (course: Course, world: RideWorld): number | null => cleanRun(course, world)?.time ?? null;

export interface Placed {
  name: string;
  from: string;
  time: number;
  you?: boolean;
}
/** Everyone's times, the fastest first. `best` is a clean run by the computer. */
export function standings(slope: number, best: number, mine: number | null, level: LevelName = 'world', kind: RaceKind = 'slalom'): Placed[] {
  const random = seeded(slope * 97 + 5);
  const { racers, pace } = LEVELS[level];
  const all: Placed[] = racers.map(([name, from], i) => ({ name, from, time: best * pace[kind] * FIELD[i] * (1 + random() * 0.012) }));
  if (mine !== null) all.push({ name: 'You', from: '', time: mine, you: true });
  return all.sort((a, b) => a.time - b.time);
}

/** Who to chase: the next one ahead of the player's best time, or whoever wins bronze if there is none. Null when nobody is faster. */
export function rivalFor(field: readonly Placed[], best: number | null): Placed | null {
  const others = field.filter(p => !p.you);
  return best === null ? (others[2] ?? null) : (others.filter(p => p.time < best).at(-1) ?? null);
}

/** 1:04.38 */
export function clockText(time: number): string {
  const hundredths = Math.floor(time * 100 + 1e-6);
  const [minutes, rest] = [Math.floor(hundredths / 6000), hundredths % 6000];
  return `${minutes}:${(rest / 100).toFixed(2).padStart(5, '0')}`;
}
