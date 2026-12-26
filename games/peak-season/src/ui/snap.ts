import { VILLAGE_JOIN } from '../data/slopes';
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
