import type { Land } from './land';
import { closest } from './network';
import { along, type PathPoint, smoothPath } from './slope';
import { distance, type Point, type Terrain } from './terrain';
import { uphill } from './ways';

/** A street for walking, lined with houses. */
export interface Street {
  path: PathPoint[];
  /** Meters from its middle to its side. */
  half: number;
  main: boolean;
}

/** Where an old house stands. */
export interface Lot {
  at: Point;
  /** Direction the front faces, in radians. */
  turn: number;
}

/** The plan of the old village. */
export interface Layout {
  /** The main street first. */
  streets: Street[];
  lots: Lot[];
  church: Lot;
}

/** Meters from the middle of the square to its side. */
export const SQUARE = 38;
/** Half the width of the road that cars use. */
export const ROAD = 8;
/** The part of the road that has houses along it, in meters from the square. */
export const ROAD_HOUSES = { from: 66, to: 200 };
const MAIN = { long: 234, half: 14 };
const LANE = { long: 162, half: 9 };
const LANES = 2;
const STEP = 18;
/** Streets leave the square, or another street, at least this far apart, as an angle. */
const APART = 0.85;
/** Meters between two houses in a row, and from the side of the street to the middle of a house. */
const GAP = 32;
const DEEP = 13;
/** Meters around a house that nothing else may touch. */
const ROOM = 13;

const angleBetween = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const headingOf = (a: Point, b: Point): number => Math.atan2(b.x - a.x, b.z - a.z);
const step = (p: Point, heading: number, far: number): Point => ({ x: p.x + Math.sin(heading) * far, z: p.z + Math.cos(heading) * far });

/** A point beside a path, and the direction from there to the path. */
export function beside(path: PathPoint[], at: number, away: number): Lot {
  const p = along(path, at);
  const heading = headingOf(along(path, at - 6), along(path, at + 6));
  return { at: step(p, heading + Math.PI / 2, away), turn: heading - (Math.sign(away) * Math.PI) / 2 };
}

const known = new WeakMap<Terrain, { village: Point; land: Land | null; layout: Layout }>();

/** Lays streets on the flattest free ground around the square and puts houses along them. Depends only on the place, so nothing has to be saved. */
export function layoutOf(terrain: Terrain, village: Point, road: PathPoint[], land: Land | null): Layout {
  const found = known.get(terrain);
  if (found && found.land === land && found.village.x === village.x && found.village.z === village.z) return found.layout;
  const layout = plan(terrain, village, road, land);
  known.set(terrain, { village: { ...village }, land, layout });
  return layout;
}

function plan(terrain: Terrain, village: Point, road: PathPoint[], land: Land | null): Layout {
  const up = uphill(terrain, village);
  const mountain = Math.atan2(up.x, up.z);
  const outside = road.filter(p => p.at > SQUARE + 12);
  const streets: Street[] = [];

  /** How bad a step of a street is, or infinite where it can't go. */
  const cost = (p: Point, heading: number, half: number): number => {
    if (!terrain.inside(p, 60)) return Infinity;
    if (land && (land.houseNear(p, half + 1) || ['water', 'rock', 'wild', 'marsh'].includes(land.at(p)))) return Infinity;
    const [left, right, back] = [step(p, heading + Math.PI / 2, 20), step(p, heading - Math.PI / 2, 20), step(p, heading, -STEP)];
    const height = (q: Point) => terrain.height(q.x, q.z);
    let bad = (Math.abs(height(left) - height(right)) / 40) * 2.5 + (Math.abs(height(p) - height(back)) / STEP) * 3;
    // Nobody could build where it is steep.
    bad += Math.max(0, terrain.grade(p.x, p.z) - 0.2) * 8;
    if (closest(outside, p).away < 34) bad += 2;
    if (land?.houseNear(p, half + 22)) bad += 0.5;
    if (land?.roadNear(p, 24)) bad += 1.5;
    if (land?.streamNear(p, half + 6)) bad += 0.5;
    if (streets.some(s => s.path[0].at === 0 && closest(s.path.slice(3), p).away < s.half + half + 34)) bad += 2;
    return bad;
  };
  /** Bends to wherever the ground is best. */
  const walk = (from: Point, heading: number, long: number, half: number): { points: Point[]; bad: number } => {
    const points = [from];
    let [bad, way] = [0, heading];
    for (let gone = 0; gone < long; gone += STEP) {
      const last = points[points.length - 1];
      const next = [0, 0.14, -0.14, 0.28, -0.28]
        .map(turn => way + turn)
        .filter(h => angleBetween(h, heading) < 0.75)
        .map(h => ({ h, p: step(last, h, STEP), bad: 0 }))
        .map(o => ({ ...o, bad: cost(o.p, o.h, half) + Math.abs(o.h - way) * 0.3 }))
        .sort((a, b) => a.bad - b.bad)[0];
      if (!next || next.bad === Infinity) break;
      points.push(next.p);
      bad += next.bad;
      way = next.h;
    }
    return { points, bad: bad / Math.max(1, points.length - 1) };
  };
  const lay = ({ long, half }: typeof MAIN, main: boolean): void => {
    const starts = [
      { from: village, taken: [headingOf(village, along(road, 50)), ...streets.map(s => headingOf(village, along(s.path, 50)))] },
      // Lanes may also leave the main street half way.
      ...streets.filter(s => s.main && s.path[s.path.length - 1].at > 150).map(({ path }) => {
        const way = headingOf(along(path, 100), along(path, 120));
        return { from: along(path, 110), taken: [way, way + Math.PI] };
      }),
    ];
    let best: { points: Point[]; bad: number } | null = null;
    for (const { from, taken } of starts) {
      for (let k = 0; k < 32; k++) {
        const heading = (k / 32) * Math.PI * 2;
        if (taken.some(t => angleBetween(t, heading) < APART)) continue;
        const { points, bad } = walk(from, heading, long, half);
        const length = (points.length - 1) * STEP;
        if (length < 90) continue;
        const total = bad + (long - length) * 0.004 - (main ? Math.cos(angleBetween(heading, mountain)) * 0.12 : 0);
        if (!best || total < best.bad) best = { points, bad: total };
      }
    }
    // Rather no lane than one across a cliff.
    if (best && best.bad < (main ? 3 : 1.6)) streets.push({ path: smoothPath(best.points), half, main });
  };
  lay(MAIN, true);
  for (let i = 0; i < LANES; i++) lay(LANE, false);

  const clear = (at: Point): boolean =>
    terrain.inside(at, 40) &&
    terrain.grade(at.x, at.z) < 0.42 &&
    distance(at, village) > SQUARE + 18 &&
    !(land && (land.houseNear(at, ROOM + 1) || land.at(at) === 'water' || land.roadNear(at, ROOM + 3))) &&
    closest(road, at).away > ROAD + ROOM - 1 &&
    streets.every(s => closest(s.path, at).away > s.half + DEEP - 2.5);
  // The church looks over the square from where no street begins.
  const ways = [road, ...streets.map(s => s.path)].map(path => headingOf(village, along(path, 46)));
  const free = (a: number) => Math.min(...ways.map(w => angleBetween(w, a)));
  const opposite = headingOf(village, along(road, 46)) + Math.PI;
  const angles = Array.from({ length: 48 }, (_, i) => (i / 48) * Math.PI * 2);
  const good = angles.filter(a => free(a) > 0.62);
  const angle = (good.length > 0 ? good : [angles.reduce((a, b) => (free(b) > free(a) ? b : a))]).reduce((a, b) => (angleBetween(b, opposite) < angleBetween(a, opposite) ? b : a));
  const church: Lot = { at: step(village, angle, 50), turn: angle + Math.PI };

  const lots: Lot[] = [];
  const row = (path: PathPoint[], half: number, from: number, to: number) => {
    for (const side of [1, -1]) {
      // Tries a bit further on where something is in the way.
      for (let at = from; at < to; ) {
        const lot = beside(path, at, side * (half + DEEP));
        const fits = clear(lot.at) && distance(lot.at, church.at) > 34 && lots.every(l => distance(l.at, lot.at) > GAP - 3);
        if (fits) lots.push(lot);
        at += fits ? GAP : 5;
      }
    }
  };
  for (const { path, half } of streets) row(path, half, SQUARE + 14, path[path.length - 1].at - 6);
  row(road, ROAD + 5, ROAD_HOUSES.from, Math.min(ROAD_HOUSES.to, road[road.length - 1].at - 20));
  return { streets, lots, church };
}
