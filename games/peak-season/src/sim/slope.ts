import { COLOR_LIMITS, COLORS, MAX_CLIMB, MIN_SLOPE_LENGTH, type SlopeColor, SLOPE_WIDTH, SUSTAINED, VILLAGE_JOIN } from '../data/slopes';
import { type Land, type Work, workAlong } from './land';
import { distance, type Point, type Terrain } from './terrain';

export interface PathPoint extends Point {
  /** Meters from the start, seen from above. */
  at: number;
}

export interface SlopePlan {
  /** The clicked points it was drawn from. */
  points: Point[];
  /** Evenly spaced points from top to bottom. */
  path: PathPoint[];
  /** Meters across. */
  width: number;
  length: number;
  drop: number;
  /** Steepest sustained part. */
  steepest: number;
  /** The color each path point would have on its own; null is too steep. */
  colors: (SlopeColor | null)[];
  color: SlopeColor;
  problem: string | null;
  /** What the land needs first, on a map that knows. */
  work: Work | null;
}

const SPACING = 20;
/** The same where bends have to be round. */
const BEND = 1.5;

export function colorFor(grade: number): SlopeColor | null {
  return COLORS.find(color => grade < COLOR_LIMITS[color]) ?? null;
}

/** A smooth curve through every clicked point (centripetal Catmull-Rom, which never loops back). A `closed` one ends at its first point and has no corner there. */
function curve(points: Point[], closed = false): Point[] {
  const out: Point[] = [points[0]];
  for (let i = 0; i < points.length - 1; i++) {
    const p1 = points[i];
    const p2 = points[i + 1];
    const p0 = points[i - 1] ?? (closed ? points[points.length - 2] : null) ?? { x: 2 * p1.x - p2.x, z: 2 * p1.z - p2.z };
    const p3 = points[i + 2] ?? (closed ? points[1] : null) ?? { x: 2 * p2.x - p1.x, z: 2 * p2.z - p1.z };
    const t1 = Math.sqrt(distance(p0, p1));
    const t2 = t1 + Math.sqrt(distance(p1, p2));
    const t3 = t2 + Math.sqrt(distance(p2, p3));
    const mix = (a: Point, b: Point, from: number, to: number, t: number): Point => {
      const f = (t - from) / (to - from);
      return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f };
    };
    const pieces = Math.max(2, Math.ceil(distance(p1, p2) / 10));
    for (let k = 1; k <= pieces; k++) {
      const t = t1 + ((t2 - t1) * k) / pieces;
      const a = mix(mix(p0, p1, 0, t1, t), mix(p1, p2, t1, t2, t), 0, t2, t);
      const b = mix(mix(p1, p2, t1, t2, t), mix(p2, p3, t2, t3, t), t1, t3, t);
      out.push(mix(a, b, t1, t2, t));
    }
  }
  return out;
}

function evenly(points: Point[], spacing = SPACING): PathPoint[] {
  const at = [0];
  for (let i = 1; i < points.length; i++) at.push(at[i - 1] + distance(points[i - 1], points[i]));
  const total = at[at.length - 1];
  const count = Math.max(1, Math.round(total / spacing));
  let i = 0;
  return Array.from({ length: count + 1 }, (_, k) => {
    const want = (total * k) / count;
    while (i < points.length - 2 && at[i + 1] < want) i++;
    const f = (want - at[i]) / (at[i + 1] - at[i] || 1);
    return { x: points[i].x + (points[i + 1].x - points[i].x) * f, z: points[i].z + (points[i + 1].z - points[i].z) * f, at: want };
  });
}

/** An evenly spaced smooth path through some points. */
export const smoothPath = (points: Point[]): PathPoint[] => evenly(curve(points));
/** The same, through some points and back to the first one. */
export const smoothLoop = (points: Point[]): PathPoint[] => evenly(curve([...points, points[0]], true));
/** A loop with its corners rounded, so that even its inner side has room to turn: each point is the middle of the `reach` meters before and after it. */
export function rounded(loop: PathPoint[], reach: number): PathPoint[] {
  const length = loop[loop.length - 1].at;
  const count = Math.max(4, Math.round(length));
  const soften = (points: Point[], side: number) => points.map((_, i) => {
    let [x, z] = [0, 0];
    for (let k = i - side; k <= i + side; k++) {
      const p = points[(k + count) % count];
      x += p.x;
      z += p.z;
    }
    return { x: x / (side * 2 + 1), z: z / (side * 2 + 1) };
  });
  // Once more, so that bends also begin and end softly.
  const soft = soften(soften(Array.from({ length: count }, (_, i) => along(loop, (i / count) * length)), Math.ceil(reach)), Math.ceil(reach / 2));
  return evenly([...soft, soft[0]], BEND);
}

/** Position on a path, `at` meters from its start. */
export function along(path: PathPoint[], at: number): Point {
  const spacing = path[1].at;
  const i = Math.min(path.length - 2, Math.max(0, Math.floor(at / spacing)));
  const f = Math.min(1, Math.max(0, at / spacing - i));
  return { x: path[i].x + (path[i + 1].x - path[i].x) * f, z: path[i].z + (path[i + 1].z - path[i].z) * f };
}

export function planSlope(terrain: Terrain, clicked: Point[], width = SLOPE_WIDTH, land: Land | null = null): SlopePlan {
  const points = clicked.filter((p, i) => i === 0 || distance(p, clicked[i - 1]) > 1);
  if (points.length < 2) {
    return { points, path: [], width, length: 0, drop: 0, steepest: 0, colors: [], color: 'green', problem: 'Click further down the mountain', work: null };
  }
  const path = smoothPath(points);
  const heights = path.map(p => terrain.height(p.x, p.z));
  const length = path[path.length - 1].at;
  const drop = heights[0] - heights[heights.length - 1];

  const window = Math.min(path.length - 1, Math.max(1, Math.round(SUSTAINED / path[1].at)));
  const worst = path.map(() => 0);
  for (let i = 0; i + window < path.length; i++) {
    const grade = Math.abs(heights[i] - heights[i + window]) / (path[i + window].at - path[i].at);
    for (let k = i; k <= i + window; k++) worst[k] = Math.max(worst[k], grade);
  }
  const steepest = Math.max(...worst);

  let lowest = heights[0];
  let climb = 0;
  for (const h of heights) {
    lowest = Math.min(lowest, h);
    climb = Math.max(climb, h - lowest);
  }

  const color = colorFor(steepest);
  let problem: string | null = null;
  if (!path.every(p => terrain.inside(p))) problem = 'That is off the map';
  else if (drop <= 0) problem = 'Slopes must go downhill';
  else if (climb > MAX_CLIMB) problem = 'Part of it goes uphill';
  else if (!color) problem = 'Too steep, try going around';
  else if (length < MIN_SLOPE_LENGTH) problem = `Too short: needs at least ${MIN_SLOPE_LENGTH} m`;
  const work = land && workAlong(land, path, width, VILLAGE_JOIN / 2);
  // Obstacles matter more than a start that is still too short.
  if (work?.problem && (!problem || problem.startsWith('Too short'))) problem = work.problem;
  return { points, path, width, length, drop, steepest, colors: worst.map(colorFor), color: color ?? 'black', problem, work };
}
