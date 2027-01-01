import { RIDE } from '../data/ride';
import { closest, slopeAt } from './network';
import type { SlopeState } from './resort';
import { distance, type Point, type Terrain } from './terrain';

type Run = Pick<SlopeState, 'id' | 'path' | 'length' | 'width' | 'closed'>;

/** Seconds on another slope until it is the one being skied, and the least speed for that, in meters per second. */
const SETTLE = 1;
const MOVING = 1.5;
/** Meters before its end where nobody begins a slope any more. Many slopes end at the same lift. */
const LATE = 120;
/** Meters it has to be lower for each meter away, to get there without walking. */
const FALL = 0.04;

/** Notices when someone who skis freely has crossed over to another slope. */
export class Roam {
  private on: number | null = null;
  private since = 0;

  /** The slope they have changed to just now, if any. */
  step<T extends Run>(slopes: readonly T[], current: number, p: Point & { speed: number }, seconds: number): T | null {
    const open = slopes.filter(s => s.closed <= 0);
    const old = open.find(s => s.id === current);
    // Where two slopes meet, the old one counts.
    const away = old ? closest(old.path, p).away : Infinity;
    const now = old && away < old.width / 2 + RIDE.edge ? null : slopeAt(open as never[], p) as T | null;
    if (!now || p.speed < MOVING || closest(now.path, p).at > now.length - LATE) {
      this.on = null;
      return null;
    }
    if (this.on !== now.id) [this.on, this.since] = [now.id, 0];
    this.since += seconds;
    if (this.since < SETTLE) return null;
    this.on = null;
    return now;
  }
}

/** The closest place on an open slope for someone beside all of them: downhill from there, if there is one. */
export function nearestRun<T extends Run>(slopes: readonly T[], p: Point, terrain: Terrain): { slope: T; at: Point; away: number } | null {
  const high = terrain.height(p.x, p.z);
  let best: { slope: T; at: Point; away: number; down: boolean } | null = null;
  for (const slope of slopes) {
    if (slope.closed > 0) continue;
    for (const at of slope.path) {
      if (at.at > slope.length - LATE) break;
      const away = distance(at, p);
      if (best?.down && away >= best.away) continue;
      const down = high - terrain.height(at.x, at.z) > away * FALL;
      if (!best || (down && !best.down) || (down === best.down && away < best.away)) best = { slope, at, away, down };
    }
  }
  return best && { slope: best.slope, at: best.at, away: best.away };
}
