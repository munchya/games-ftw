import { ROAD, SQUARE } from './layout';
import { closest } from './network';
import type { Resort } from './resort';
import { distance, type Point } from './terrain';
import { uphill } from './ways';

/** Meters from the middle of the place for the ceremony to its edge. All of it is level. */
export const PLAZA = 9.5;
/** Meters around it for the snow that leads down to the ground, and for everybody who walks past. */
export const PAST = 3;
/** How many meters farther from the square are as bad as one more meter of snow to pile up. */
const WORTH = 14;
const REACH = 240;
/** A large place may cost this much more than a small one. Otherwise fewer people have to do. */
const MORE = 4;

export interface Site extends Point {
  /** Where the winners look: down into the valley, so that the mountain is behind them. */
  turn: number;
  /** How high the level ground is, in meters above the sea. */
  level: number;
  /** Meters from its middle to its edge. */
  plaza: number;
}
type Taken = { at: Point; room: number };

/** The lowest and the highest ground of a round place. */
function heights({ terrain }: Pick<Resort, 'terrain'>, p: Point, plaza: number): [number, number] {
  const all = [terrain.height(p.x, p.z), ...[0.5, 1].flatMap(part => Array.from({ length: 12 }, (_, i) => terrain.height(p.x + Math.sin((i / 6) * Math.PI) * plaza * part, p.z + Math.cos((i / 6) * Math.PI) * plaza * part)))];
  return [Math.min(...all), Math.max(...all)];
}

/** The flattest free place of a size on the village square, or close to it, and how bad it is. */
function placeFor(resort: Resort, taken: readonly Taken[], plaza: number): { best: Point; least: number } {
  const { village, terrain, land, road, rail, lifts, groomed, layout } = resort;
  const room = plaza + 1.5;
  const free = (p: Point): boolean => {
    if (!terrain.inside(p, room) || taken.some(t => distance(t.at, p) < t.room + room)) return false;
    // Cars come right up to the middle of the square.
    if (closest(road, p).away < ROAD / 2 + room || (rail && closest(rail, p).away < 6 + room)) return false;
    if (groomed.some(s => closest(s.path, p).away < s.width / 2 + room)) return false;
    if (lifts.some(l => closest([{ ...l.bottom, at: 0 }, { ...l.top, at: l.length }], p).away < 6 + room)) return false;
    if (distance(p, village) + plaza > SQUARE && layout.streets.some(s => closest(s.path, p).away < s.half + room)) return false;
    return !land || !(land.houseNear(p, room) || ['water', 'forest', 'wild'].includes(land.at(p)) || (distance(p, village) + plaza > SQUARE && land.roadNear(p, room)));
  };
  let best: Point = village;
  let least = Infinity;
  for (let away = 0; away <= REACH && away / WORTH < least; away += 3) {
    const around = Math.max(1, Math.round(away * 1.2));
    for (let k = 0; k < around; k++) {
      const a = (k / around) * Math.PI * 2;
      const p = { x: village.x + Math.sin(a) * away, z: village.z + Math.cos(a) * away };
      const [low, high] = heights(resort, p, plaza);
      const cost = high - low + Math.max(0, away + plaza - SQUARE) / WORTH;
      if (cost < least && free(p)) [best, least] = [p, cost];
    }
  }
  return { best, least };
}
/** Where winners get their medals. `taken` is everything that stands in the village, as large as it is for someone on skis, and `wish` how large the place should be. */
export function ceremonySite(resort: Resort, taken: readonly Taken[], wish = PLAZA): Site {
  const { terrain, village } = resort;
  const usual = placeFor(resort, taken, PLAZA);
  const large = wish > PLAZA ? placeFor(resort, taken, wish) : usual;
  const fits = Number.isFinite(large.least) && large.least <= usual.least + MORE;
  const [{ best }, plaza] = fits ? [large, wish] : [usual, PLAZA];
  const up = uphill(terrain, village);
  return { x: best.x, z: best.z, turn: Math.atan2(-up.x, -up.z), level: heights(resort, best, plaza)[1] + 0.35, plaza };
}
