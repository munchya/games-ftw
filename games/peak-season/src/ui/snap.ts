import { JOIN, VILLAGE_JOIN } from '../data/slopes';
import { TRAIL } from '../data/trail';
import type { LiftType } from '../data/lifts';
import { type LiftPlan, STATION_GAP } from '../sim/lift';
import { closest } from '../sim/network';
import type { Resort } from '../sim/resort';
import { along } from '../sim/slope';
import { distance, type Point } from '../sim/terrain';

export interface Snap {
  at: Point;
  /** What the spot connects to, or null for open ground. */
  to: string | null;
}

const REACH = 70;
/** Meters from one station to the next. */
const NEXT = STATION_GAP + 4;

/** Pulls a spot onto a lift station or slope close by, so things connect without pixel hunting. */
export function snap(resort: Resort, p: Point): Snap {
  let best: Snap = { at: p, to: null };
  let away = REACH;
  for (const lift of resort.lifts) {
    for (const station of [lift.bottom, lift.top]) {
      const d = distance(station, p);
      if (d < away) [best, away] = [{ at: { ...station }, to: lift.name }, d];
    }
  }
  if (best.to) return best;
  for (const slope of resort.slopes) {
    const near = closest(slope.path, p);
    if (near.away < away) [best, away] = [{ at: along(slope.path, near.at), to: slope.name }, near.away];
  }
  if (!best.to && distance(p, resort.village) <= VILLAGE_JOIN) return { at: p, to: 'the village' };
  return best;
}

/** Whether a click brings a trail back to its start. */
export function closesLoop(points: readonly Point[], p: Point): boolean {
  return points.length > 2 && distance(points[0], p) <= TRAIL.closes;
}

/** Where a new station can stand for a click: beside the station that is there already, the closest to the pointer first. */
function sites(resort: Resort, p: Point): { spots: Point[]; to: string | null } {
  const near = snap(resort, p);
  const stations = resort.lifts.flatMap(l => [l.bottom, l.top]);
  const station = stations.find(s => distance(s, near.at) < 1);
  if (!station) return { spots: [near.at], to: near.to };
  const away = distance(station, p);
  const inside = resort.area.has(station);
  // Where several stand already, there is room behind them. Inside the village everything is connected anyway.
  const beside = [1, 1.3, 2, 2.6, 3.2]
    .flatMap(ring => Array.from({ length: 16 }, (_, i) => ({ x: station.x + Math.sin((i / 8) * Math.PI) * NEXT * ring, z: station.z + Math.cos((i / 8) * Math.PI) * NEXT * ring })))
    .filter(s => stations.some(o => distance(o, s) < JOIN - 1) || (inside && resort.area.has(s)))
    .sort((a, b) => distance(a, p) - distance(b, p));
  const all = away >= STATION_GAP && away < JOIN ? [p, ...beside] : beside;
  const { land } = resort;
  const free = all.filter(s => resort.terrain.inside(s) && !resort.liftBlocked(s, s) && !(land && (land.houseNear(s, 9) || land.roadNear(s, 9) || land.at(s) === 'water')));
  return { spots: free.length > 0 ? free : [all[0]], to: near.to };
}

/** Where the first end of a lift goes. */
export function stationAt(resort: Resort, p: Point): Snap {
  const { spots, to } = sites(resort, p);
  return { at: spots[0], to };
}

/** The lift between two clicks. Ends next to other stations move around them until the lift fits. */
export function fitLift(resort: Resort, type: LiftType, a: Point, b: Point): { a: Snap; b: Snap; plan: LiftPlan } {
  const [from, to] = [sites(resort, a), sites(resort, b)];
  const pairs = from.spots.flatMap((s, i) => to.spots.map((e, k) => ({ s, e, cost: i + k }))).sort((x, y) => x.cost - y.cost);
  const result = ({ s, e }: { s: Point; e: Point }) => ({ a: { at: s, to: from.to }, b: { at: e, to: to.to }, plan: resort.planLift(type, s, e) });
  const first = result(pairs[0]);
  if (!first.plan.problem) return first;
  // A few tries are enough: what is wrong with all of them is not the exact spot, so that is what the player should read.
  let best: typeof first | null = null;
  for (const pair of pairs.filter(({ s, e }) => !resort.liftBlocked(s, e)).slice(0, 40)) {
    const next = result(pair);
    if (!next.plan.problem) return next;
    best ??= next;
  }
  return best ?? first;
}
