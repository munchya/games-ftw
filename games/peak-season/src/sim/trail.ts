import { TRAIL, TRAIL_GRADES, type TrailColor } from '../data/trail';
import { awayFrom, type Land, type Piece, workAlong } from './land';
import { along, type PathPoint, type SlopePlan, smoothPath } from './slope';
import { distance, type Point, type Terrain } from './terrain';

export interface TrailPlan extends SlopePlan {
  /** Meters it goes up in one lap. */
  climb: number;
}

const GRADES = Object.keys(TRAIL_GRADES) as TrailColor[];
const gradeFor = (steepest: number, climb = 0): TrailColor | null => GRADES.find(g => steepest < TRAIL_GRADES[g].steepest && climb <= TRAIL_GRADES[g].climb) ?? null;

/** Another part of the loop only counts when it is this far away along it, in meters. */
const APART = 90;
/** Two parts may touch for this many meters, which is plenty for a crossing. */
const TOUCH = 60;

function alongItself(path: PathPoint[], width: number): boolean {
  const STEP = 10;
  const length = path[path.length - 1].at;
  let beside = 0;
  for (let at = 0; at < length; at += STEP) {
    const p = along(path, at);
    const near = path.some((b, i) => {
      if (!i) return false;
      const a = path[i - 1];
      const apart = Math.abs((a.at + b.at) / 2 - at);
      return Math.min(apart, length - apart) > APART && awayFrom([a, b] as Piece, p) < width + 4;
    });
    beside = near ? beside + STEP : 0;
    if (beside > TOUCH) return true;
  }
  return false;
}

/** A loop through the clicked points and back to the first one. */
export function planTrail(terrain: Terrain, clicked: Point[], inVillage: (p: Point) => boolean, land: Land | null = null): TrailPlan {
  const points = clicked.filter((p, i) => i === 0 || distance(p, clicked[i - 1]) > 1);
  while (points.length > 1 && distance(points[0], points[points.length - 1]) <= 1) points.pop();
  const { width } = TRAIL;
  const outside = points.length > 0 && !inVillage(points[0]) ? 'Start it inside the orange line around the village' : null;
  if (points.length < 2) {
    return { points, path: [], width, length: 0, drop: 0, climb: 0, steepest: 0, colors: [], color: 'blue', problem: outside ?? 'Click where the trail goes next', work: null };
  }
  const path = smoothPath([...points, points[0]]);
  const heights = path.map(p => terrain.height(p.x, p.z));
  const length = path[path.length - 1].at;
  const drop = Math.max(...heights) - Math.min(...heights);
  const climb = heights.reduce((sum, h, i) => sum + (i ? Math.max(0, h - heights[i - 1]) : 0), 0);

  // The first and last point are the same one, so a stretch may run on through the start.
  const pieces = path.length - 1;
  const window = Math.min(pieces, Math.max(1, Math.round(TRAIL.sustained / path[1].at)));
  const worst = path.map(() => 0);
  for (let i = 0; i < pieces; i++) {
    const grade = Math.abs(heights[i] - heights[(i + window) % pieces]) / (window * path[1].at);
    for (let k = i; k <= i + window; k++) worst[k % pieces] = Math.max(worst[k % pieces], grade);
  }
  worst[pieces] = worst[0];
  const steepest = Math.max(...worst);

  const color = gradeFor(steepest, climb / (length / 1000));
  let problem: string | null = null;
  if (!path.every(p => terrain.inside(p))) problem = 'That is off the map';
  else if (outside) problem = outside;
  else if (!color) problem = 'Too steep, try going around';
  else if (length > TRAIL.most) problem = `Too long: ${TRAIL.most / 1000} km at most`;
  else if (points.length > 2 && alongItself(path, width)) problem = 'Part of it runs along itself';
  const work = land && workAlong(land, path, width, 0, true);
  problem ??= work?.problem ?? null;
  // What is not finished yet matters least.
  if (points.length < 3) problem ??= 'A loop needs at least 3 points';
  else if (length < TRAIL.least) problem ??= `Too short: needs at least ${TRAIL.least} m`;
  return { points, path, width, length, drop, climb, steepest, colors: worst.map(w => gradeFor(w)), color: color ?? 'black', problem, work };
}
