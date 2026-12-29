import { LIFTS, type LiftType } from '../data/lifts';
import type { SlopeColor } from '../data/slopes';
import { planLift } from './lift';
import type { Resort } from './resort';
import { planSlope } from './slope';
import { distance, type Point, type Terrain } from './terrain';

/** A good place for a lift out of the village, with room for a slope back down. */
export interface Way {
  from: Point;
  to: Point;
  rise: number;
  length: number;
  /** The color of a slope straight back, or with one bend. */
  color: SlopeColor;
}

const DIRECTIONS = 24;
/** Meters from one length that is tried to the next, and the longest one. */
const STEP = 150;
const LONGEST = 2200;
/** What a guest who learns to ski, or most of the others, would say about the way back. */
const LIKED: Record<SlopeColor, number> = { green: 0.95, blue: 1.1, red: 0.9, black: 0.3 };
/** Two ways this close in direction are the same advice, as an angle. */
const APART = 0.6;

/** The direction from the village to the most high ground around it, as a unit vector. */
export function uphill(terrain: Terrain, village: Point): Point {
  const home = terrain.height(village.x, village.z);
  const gains = Array.from({ length: DIRECTIONS }, (_, i) => {
    const angle = (i / DIRECTIONS) * Math.PI * 2;
    return [500, 900, 1300, 1700, 2100].reduce((sum, r) => {
      const p = { x: village.x + Math.sin(angle) * r, z: village.z + Math.cos(angle) * r };
      return sum + (terrain.inside(p) ? terrain.height(p.x, p.z) - home : 0);
    }, 0);
  });
  // A broad mountain counts more than a single rock.
  const broad = gains.map((_, i) => [-3, -2, -1, 0, 1, 2, 3].reduce((sum, k) => sum + gains[(i + k + DIRECTIONS) % DIRECTIONS], 0));
  const angle = (broad.indexOf(Math.max(...broad)) / DIRECTIONS) * Math.PI * 2;
  return { x: Math.sin(angle), z: Math.cos(angle) };
}

/** The last spot inside the village on the way out, with some room to the border. */
function starts(resort: Resort, way: Point): Point[] {
  const { village, area } = resort;
  const spot = (d: number): Point => ({ x: village.x + way.x * d, z: village.z + way.z * d });
  let edge = 0;
  while (edge < 900 && area.has(spot(edge + 50))) edge += 50;
  return [Math.max(0, edge - 60), edge * 0.45].map(spot);
}

/** The best directions to build a lift from the village, the best one first. */
export function waysUp(resort: Resort, type: LiftType, most = 3): Way[] {
  const { terrain, land } = resort;
  const money = resort.business.money;
  const found: { from: Point; to: Point; rise: number; length: number; angle: number; worth: number }[] = [];
  for (let i = 0; i < DIRECTIONS; i++) {
    const angle = (i / DIRECTIONS) * Math.PI * 2;
    const way = { x: Math.sin(angle), z: Math.cos(angle) };
    for (const from of starts(resort, way)) {
      for (let length = 350; length <= Math.min(LONGEST, LIFTS[type].maxLength); length += STEP) {
        const to = { x: from.x + way.x * length, z: from.z + way.z * length };
        if (!terrain.inside(to, 60)) break;
        const plan = planLift(terrain, type, from, to, land);
        // Turned around means that the way out of the village goes down.
        if (plan.problem || plan.bottom !== from || plan.rise < 50 || resort.liftBlocked(from, to)) continue;
        const dear = resort.liftCost(plan) > money ? 0.4 : 1;
        // High up is good, but not at the end of a long flat stretch.
        found.push({ from, to, rise: plan.rise, length, angle, worth: plan.rise * Math.min(1, plan.rise / length / 0.16) * dear });
      }
    }
  }
  found.sort((a, b) => b.worth - a.worth);
  const best: (Way & { angle: number; worth: number })[] = [];
  let left = 160;
  for (const { angle, worth, ...lift } of found) {
    if (left <= 0 || (best.length >= most && worth * 1.1 < best[best.length - 1].worth)) break;
    if (best.some(b => Math.abs(Math.atan2(Math.sin(b.angle - angle), Math.cos(b.angle - angle))) < APART)) continue;
    left--;
    const color = wayBack(resort, lift.to, lift.from);
    if (!color) continue;
    best.push({ ...lift, color, angle, worth: worth * LIKED[color] });
    best.sort((a, b) => b.worth - a.worth);
    best.length = Math.min(best.length, most);
  }
  return best.map(({ from, to, rise, length, color }) => ({ from, to, rise, length, color }));
}

/** The easiest color a slope can have from the top back to the village, or null if there is no good way. */
function wayBack({ terrain, land }: Resort, top: Point, bottom: Point): SlopeColor | null {
  const run = distance(top, bottom);
  const side = { x: -(bottom.z - top.z) / run, z: (bottom.x - top.x) / run };
  let best: { color: SlopeColor; steepest: number } | null = null;
  for (const bend of [0, 0.22, -0.22]) {
    const middle = { x: (top.x + bottom.x) / 2 + side.x * run * bend, z: (top.z + bottom.z) / 2 + side.z * run * bend };
    const plan = planSlope(terrain, bend ? [top, middle, bottom] : [top, bottom], undefined, land);
    if (!plan.problem && (!best || plan.steepest < best.steepest)) best = plan;
  }
  return best?.color ?? null;
}
