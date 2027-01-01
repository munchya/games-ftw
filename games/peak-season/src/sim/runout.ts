import { RUNOUT } from '../data/race';
import { closest } from './network';
import { type Course, frame, type Runout, spotOn } from './race';
import type { Obstacle, RideWorld } from './ride';
import { distance, type Point } from './terrain';

/** Meters to the outside of a net in which someone is brought back, and how close to it the middle of a skier gets. */
const CATCH = 1.2;
const BODY = 0.4;

/** How far the nets are from the middle at a place. */
export function sidesAt({ sides }: Runout, at: number): { left: number; right: number } {
  const step = sides[1].at - sides[0].at;
  const k = Math.min(sides.length - 2, Math.max(0, Math.floor((at - sides[0].at) / step)));
  const part = Math.min(1, Math.max(0, (at - sides[k].at) / step));
  const [a, b] = [sides[k], sides[k + 1]];
  return { left: a.left + (b.left - a.left) * part, right: a.right + (b.right - a.right) * part };
}

/** The room behind a finish as someone on skis meets it. */
export class Arena {
  private readonly middle: Point;
  private readonly reach: number;

  constructor(
    private readonly path: Course['path'],
    readonly runout: Runout,
  ) {
    const { from, end } = runout;
    this.middle = spotOn(path, (from + end) / 2, 0);
    this.reach = (end - from) / 2 + 60;
  }

  /** Meters along the slope and to the right of its middle. Null far away from here. */
  where(p: Point): { at: number; aside: number } | null {
    if (distance(p, this.middle) > this.reach) return null;
    const { at } = closest(this.path, p);
    const { from, end } = this.runout;
    if (at < from || at > end + RUNOUT.deep + 0.5) return null;
    const f = frame(this.path, at);
    return { at, aside: (p.x - f.x) * f.rx + (p.z - f.z) * f.rz };
  }

  /** How deep someone is in the cushions, in meters. */
  deep(p: Point): number {
    const spot = this.where(p);
    return spot ? Math.max(0, spot.at - this.runout.end) : 0;
  }

  obstacle(p: Point): Obstacle | null {
    const spot = this.where(p);
    if (!spot) return null;
    const { at, aside } = spot;
    const { end } = this.runout;
    const { left, right } = sidesAt(this.runout, at);
    const f = frame(this.path, at);
    const over = (aside > 0 ? aside - right : -aside - left) + BODY;
    if (over > 0 && over < CATCH) {
      const side = aside > 0 ? 1 : -1;
      return { x: p.x, z: p.z, r: 0, nx: -f.rx * side, nz: -f.rz * side, soft: true };
    }
    return over <= 0 && at > end + RUNOUT.sink ? { x: p.x, z: p.z, r: 0, nx: -f.fx, nz: -f.fz, soft: true } : null;
  }

  /** The same world with nets, cushions and loose snow in it. */
  into(world: RideWorld): RideWorld {
    return {
      ...world,
      obstacle: p => this.obstacle(p) ?? world.obstacle(p),
      surface: p => {
        const ground = world.surface(p);
        const spot = this.where(p);
        if (!spot) return ground;
        const { from, end } = this.runout;
        // The snow gets looser little by little, and only behind the finish.
        const loose = Math.min(1, Math.max(0, (spot.at - from - RUNOUT.before) / 8));
        return { ...ground, friction: ground.friction + (spot.at > end ? RUNOUT.cushion : RUNOUT.snow * loose) };
      },
    };
  }
}
