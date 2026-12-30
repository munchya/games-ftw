import { TRAIL, TRAIL_GRADES, type TrailColor } from '../data/trail';
import { awayFrom, type Land, type Piece, workAlong } from './land';
import { along, type PathPoint, rounded, type SlopePlan, smoothLoop } from './slope';
import { distance, type Point, type Terrain } from './terrain';

export interface TrailPlan extends SlopePlan {
  /** Meters it goes up in one lap. */
  climb: number;
  /** Meters above the sea at its lowest point. */
  lowest: number;
}

const GRADES = Object.keys(TRAIL_GRADES) as TrailColor[];
const gradeFor = (steepest: number, climb = 0): TrailColor | null => GRADES.find(g => steepest < TRAIL_GRADES[g].steepest && climb <= TRAIL_GRADES[g].climb) ?? null;

/** Whether a path stays closer than `room` meters to another one for longer than it takes to cross it. */
export function runsAlong(path: PathPoint[], other: PathPoint[], room: number): boolean {
  const STEP = 10;
  const length = path[path.length - 1].at;
  let beside = 0;
  for (let at = 0; at < length; at += STEP) {
    const p = along(path, at);
    const near = other.some((b, i) => {
      if (!i) return false;
      const a = other[i - 1];
      if (awayFrom([a, b] as Piece, p) >= room) return false;
      if (path !== other) return true;
      const apart = Math.abs((a.at + b.at) / 2 - at);
      return Math.min(apart, length - apart) > TRAIL.apart;
    });
    beside = near ? beside + STEP : 0;
    if (beside > TRAIL.touch) return true;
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
    return { points, path: [], width, length: 0, drop: 0, climb: 0, lowest: 0, steepest: 0, colors: [], color: 'blue', problem: outside ?? 'Click where the trail goes next', work: null };
  }
  // Whether it can be built and how hard it is depends on this rough line, and people ski on a finer one with round bends.
  const rough = smoothLoop(points);
  const path = rounded(rough, TRAIL.round);
  const heights = rough.map(p => terrain.height(p.x, p.z));
  const length = path[path.length - 1].at;
  const planned = rough[rough.length - 1].at;
  const lowest = path.reduce((least, p) => Math.min(least, terrain.height(p.x, p.z)), Infinity);
  const drop = Math.max(...heights) - lowest;
  const climb = heights.reduce((sum, h, i) => sum + (i ? Math.max(0, h - heights[i - 1]) : 0), 0);

  // The first and last point are the same one, so a stretch may run on through the start.
  const pieces = rough.length - 1;
  const window = Math.min(pieces, Math.max(1, Math.round(TRAIL.sustained / rough[1].at)));
  const worst = rough.map(() => 0);
  for (let i = 0; i < pieces; i++) {
    const grade = Math.abs(heights[i] - heights[(i + window) % pieces]) / (window * rough[1].at);
    for (let k = i; k <= i + window; k++) worst[k % pieces] = Math.max(worst[k % pieces], grade);
  }
  worst[pieces] = worst[0];
  const steepest = Math.max(...worst);

  const color = gradeFor(steepest, climb / (planned / 1000));
  let problem: string | null = null;
  if (!path.every(p => terrain.inside(p))) problem = 'That is off the map';
  else if (outside) problem = outside;
  else if (!color) problem = 'Too steep, try going around';
  else if (planned > TRAIL.most) problem = `Too long: ${TRAIL.most / 1000} km at most`;
  else if (points.length > 2 && runsAlong(rough, rough, width + 4)) problem = 'Part of it runs along itself';
  const work = land && workAlong(land, path, width, 0, true);
  problem ??= work?.problem ?? null;
  // Slopes are wide enough to get past a corner, but here the tracks are at the edge.
  for (let at = 0; land && !problem && at < length; at += 2) if (land.houseNear(along(path, at), width / 2 + TRAIL.houses)) problem = 'Houses are in the way';
  // What is not finished yet matters least.
  if (points.length < 3) problem ??= 'A loop needs at least 3 points';
  else if (planned < TRAIL.least) problem ??= `Too short: needs at least ${TRAIL.least} m`;
  return { points, path, width, length, drop, climb, lowest, steepest, colors: path.map(({ at }) => gradeFor(worst[Math.round((at / length) * pieces)])), color: color ?? 'black', problem, work };
}
