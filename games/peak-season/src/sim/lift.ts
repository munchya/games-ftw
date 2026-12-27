import { LIFTS, type LiftType, MIN_LIFT_LENGTH, MIN_LIFT_RISE } from '../data/lifts';
import { awayFrom, type Land, type Work, workForLift } from './land';
import { distance, type Point, type Terrain } from './terrain';

export interface LiftPlan {
  type: LiftType;
  bottom: Point;
  top: Point;
  /** Meters along the ground in a straight line, seen from above. */
  length: number;
  rise: number;
  /** Why it can't be built, or null. */
  problem: string | null;
  work: Work | null;
}

/** Plans a lift between two spots; the lower one becomes the bottom. */
export function planLift(terrain: Terrain, type: LiftType, a: Point, b: Point, land: Land | null = null): LiftPlan {
  const climbs = terrain.height(b.x, b.z) >= terrain.height(a.x, a.z);
  const bottom = climbs ? a : b;
  const top = climbs ? b : a;
  const length = distance(a, b);
  const rise = terrain.height(top.x, top.z) - terrain.height(bottom.x, bottom.z);
  const { name, maxLength, maxGrade } = LIFTS[type];
  let problem: string | null = null;
  if (!terrain.inside(a) || !terrain.inside(b)) problem = 'That is off the map';
  else if (length < MIN_LIFT_LENGTH) problem = `Too short: needs at least ${MIN_LIFT_LENGTH} m`;
  else if (length > maxLength) problem = `Too long: a ${name.toLowerCase()} reaches ${maxLength} m`;
  else if (rise < MIN_LIFT_RISE) problem = 'Too flat: the top must be higher up';
  else if (rise / length > maxGrade) problem = `Too steep for a ${name.toLowerCase()}`;
  const work = land && workForLift(land, bottom, top, type === 'button');
  return { type, bottom, top, length, rise, problem: problem ?? work?.problem ?? null, work };
}

/** Meters two stations need between them. Less than `JOIN`, so guests can still change from one lift to the other. */
export const STATION_GAP = 50;
/** Meters between a station and the cable of another lift. */
const CABLE_GAP = 28;
/** Two lifts may only be closer than this for as long as it takes to cross. */
const BESIDE = { gap: 26, most: 200 };

/** Why a lift can't stand where others are, or null. Lifts may cross, but not run over each other. */
export function liftClash(others: readonly { name: string; bottom: Point; top: Point }[], a: Point, b: Point): string | null {
  for (const { name, bottom, top } of others) {
    if ([a, b].some(p => distance(p, bottom) < STATION_GAP || distance(p, top) < STATION_GAP)) return `A station of ${name} is here`;
    if ([a, b].some(p => awayFrom([bottom, top], p) < CABLE_GAP)) return `${name} is here`;
    if ([bottom, top].some(p => awayFrom([a, b], p) < CABLE_GAP)) return `It would run over a station of ${name}`;
    const run = distance(a, b);
    let beside = 0;
    for (let d = 5; d < run; d += 10) {
      const p = { x: a.x + ((b.x - a.x) * d) / run, z: a.z + ((b.z - a.z) * d) / run };
      if (awayFrom([bottom, top], p) < BESIDE.gap) beside += 10;
    }
    if (beside > BESIDE.most) return `It would run along ${name}: keep more distance`;
  }
  return null;
}

export interface CablePoint extends Point {
  /** Height of the cable in meters above sea level. */
  y: number;
}

const TOWER_HEIGHT = 14;
const CLEARANCE = 7;
const LONGEST_SPAN = 240;
const CHECK_EVERY = 15;

/** Tower tops from bottom to top, placed so the cable between them stays clear of the ground. */
export function cableTowers(terrain: Terrain, { bottom, top, length }: Pick<LiftPlan, 'bottom' | 'top' | 'length'>): CablePoint[] {
  const count = Math.max(1, Math.ceil(length / CHECK_EVERY));
  const ground = Array.from({ length: count + 1 }, (_, i) => {
    const x = bottom.x + ((top.x - bottom.x) * i) / count;
    const z = bottom.z + ((top.z - bottom.z) * i) / count;
    return { x, z, y: terrain.height(x, z) };
  });
  const clear = (from: number, to: number): boolean => {
    for (let i = from + 1; i < to; i++) {
      const cable = ground[from].y + ((ground[to].y - ground[from].y) * (i - from)) / (to - from) + TOWER_HEIGHT;
      if (cable < ground[i].y + CLEARANCE) return false;
    }
    return true;
  };
  const reach = Math.floor(LONGEST_SPAN / (length / count));
  const towers = [0];
  while (towers[towers.length - 1] < count) {
    const from = towers[towers.length - 1];
    let to = Math.min(count, from + reach);
    while (to > from + 1 && !clear(from, to)) to--;
    towers.push(to);
  }
  return towers.map(i => ({ ...ground[i], y: ground[i].y + TOWER_HEIGHT }));
}
