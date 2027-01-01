import type { LiftType } from '../data/lifts';
import { type CablePoint, cableTowers, type LiftPlan } from './lift';
import type { Point, Terrain } from './terrain';

/** A lift in its real size, for someone on skis. In meters; on the map lifts are drawn larger. */
export const REAL_LIFTS: Record<LiftType, {
  /** From the middle to each cable. */
  half: number;
  /** From the cable down to the seat, or to the floor of a cabin, and how high the cable runs above the snow in a station. */
  drop: number;
  high: number;
  /** How high it runs at the towers. */
  tower: number;
  /** Meters from one chair to the next. */
  gap: number;
  seats: number;
  /** Meters between two people. */
  wide: number;
  /** How much slower than on the line they pass a station. Only lifts that let go of the cable can do that. */
  slow: number;
}> = {
  button: { half: 1.3, drop: 0, high: 3.9, tower: 9.5, gap: 16, seats: 1, wide: 0, slow: 1 },
  chair: { half: 2.7, drop: 2.85, high: 3.65, tower: 14, gap: 22, seats: 3, wide: 0.68, slow: 1 },
  fast: { half: 3.2, drop: 2.85, high: 3.65, tower: 14, gap: 27, seats: 4, wide: 0.68, slow: 0.35 },
  gondola: { half: 3.1, drop: 3.25, high: 3.62, tower: 14, gap: 60, seats: 6, wide: 0.6, slow: 0.25 },
};
/** Meters from the middle of a station: where people get on and off. Then where the cable leaves it, and where it has reached the height of the towers. */
const LOAD = 3;
/** The long stations of lifts that let go of the cable keep it level for longer. */
const leaves = (slow: number): { inside: number; risen: number } => (slow === 1 ? { inside: 9, risen: 32 } : { inside: 13.2, risen: 36 });
/** Meters in which chairs are slowed down. */
const SLOWING = 40;
/** Meters to the right of the cable, and along it, in which someone on skis gets on, and how fast they may be for that. */
export const ENTRY = { right: 9, left: 1.3, behind: 7.5, ahead: 7, speed: 13 };

/** A place on the cable: where, which way it goes there as an angle, and how far it is from being in a station, 0 to 1. */
export interface OnCable extends Point {
  y: number;
  turn: number;
  free: number;
}

/** The way of the cable, all around: up on the right, around the big wheel, and down on the left. */
export class LiftLine {
  readonly size: (typeof REAL_LIFTS)[LiftType];
  /** The towers that stand in the real size. */
  readonly towers: CablePoint[];
  /** Unit vector up the lift, and that as an angle. */
  readonly ahead: Point;
  readonly angle: number;
  /** Meters on the cable, as the crow flies, where people get on and off. */
  readonly load: number;
  readonly unload: number;
  /** A quarter of the way around the wheel. */
  readonly quarter: number;
  private readonly inside: number;
  private readonly knots: { z: number; y: number }[];
  /** The whole way of the cable on the left (0) and the right (1), from station to station. */
  private readonly lines: { z: number; y: number }[][];

  constructor(private readonly terrain: Terrain, readonly plan: LiftPlan) {
    const { bottom, top, length, type } = plan;
    this.size = REAL_LIFTS[type];
    const { inside, risen } = leaves(this.size.slow);
    this.inside = inside;
    this.ahead = { x: (top.x - bottom.x) / length, z: (top.z - bottom.z) / length };
    this.angle = Math.atan2(this.ahead.x, this.ahead.z);
    this.quarter = (Math.PI * this.size.half) / 2;
    const all = cableTowers(terrain, plan).map(t => ({ ...t, y: t.y - 14 + this.size.tower, far: Math.hypot(t.x - bottom.x, t.z - bottom.z) }));
    const high = (z: number): number => {
      const i = Math.max(1, all.findIndex(t => t.far >= z));
      const [a, b] = [all[i - 1], all[i]];
      return a.y + ((b.y - a.y) * (z - a.far)) / (b.far - a.far || 1);
    };
    // Close to a station one more tower lifts the cable up, unless there is one anyway.
    const middle = all.slice(1, -1).filter(t => t.far > 24 && t.far < length - 24);
    for (const z of [risen, length - risen]) if (!middle.some(t => Math.abs(t.far - z) < 14)) middle.push({ ...this.at(0, z), y: Math.max(high(z), this.ground(this.at(0, z)) + this.size.tower * 0.8), far: z });
    middle.sort((a, b) => a.far - b.far);
    this.towers = middle.map(({ x, z, y }) => ({ x, z, y }));
    this.knots = middle.map(t => ({ z: t.far, y: t.y }));
    this.lines = [-1, 1].map(side => {
      const end = (z: number) => ({ z, y: this.ground(this.at(side * this.size.half, z)) + this.size.high });
      return [end(inside), ...this.knots, end(length - inside)];
    });
    this.load = this.along(LOAD);
    this.unload = this.along(length - LOAD - 1);
  }

  private ground({ x, z }: Point): number {
    return this.terrain.height(x, z);
  }
  /** A spot `right` meters to the right of the middle, seen up the lift, and `z` meters up. */
  at(right: number, z: number): Point {
    const { bottom } = this.plan;
    return { x: bottom.x + this.ahead.x * z - this.ahead.z * right, z: bottom.z + this.ahead.z * z + this.ahead.x * right };
  }
  /** The other way: how far to the right and how far up a spot is. */
  where(p: Point): { right: number; up: number } {
    const [dx, dz] = [p.x - this.plan.bottom.x, p.z - this.plan.bottom.z];
    return { right: dz * this.ahead.x - dx * this.ahead.z, up: dx * this.ahead.x + dz * this.ahead.z };
  }
  /** Meters on the cable that lead to `z` meters up. */
  private along(z: number): number {
    return this.quarter + (z / this.plan.length) * (this.plan.length - 2 * this.quarter);
  }

  /** Chairs that let go of the cable are slower in the stations, and closer together there. From meters of an even pace to meters on the cable. */
  pass(even: number): number {
    const { length } = this.plan;
    const { slow } = this.size;
    if (slow === 1) return even;
    const a = Math.min(SLOWING, length / 4);
    const short = a * (slow + (1 - slow) / 2);
    const start = (s: number) => slow * s + ((1 - slow) * s * s) / (2 * a);
    if (even < a) return even < 0 ? even * slow : start(even);
    if (even > length - a) return even > length ? length + (even - length) * slow : length - start(length - even);
    return short + ((even - a) / (length - 2 * a)) * (length - 2 * short);
  }

  /** The height of the cable, `z` meters up, above a spot. */
  private height(z: number, spot: Point, side: number): number {
    const { length } = this.plan;
    const { high } = this.size;
    if (z <= this.inside || z >= length - this.inside) return this.ground(spot) + high;
    const knots = this.lines[side];
    const i = Math.max(1, knots.findIndex(k => k.z >= z));
    const [a, b] = [knots[i - 1], knots[i]];
    const part = (z - a.z) / (b.z - a.z || 1);
    // It hangs down a bit between two towers.
    const sag = i === 1 || i === knots.length - 1 ? 0 : Math.min(1.6, (b.z - a.z) * 0.012);
    // Where the hill rises faster than the cable, it is led over it.
    return Math.max(a.y + (b.y - a.y) * part - sag * 4 * part * (1 - part), this.ground(spot) + high);
  }

  /** The cable after `done` meters from the bottom, or with `down` from the top. */
  spot(done: number, down = false): OnCable {
    const { quarter, plan: { length }, size: { half } } = this;
    // Past an end it goes on along the other side.
    if (done < 0) return this.spot(length + done, !down);
    if (done > length) return this.spot(done - length, !down);
    let [right, z, turn] = [half, ((done - quarter) / (length - 2 * quarter)) * length, 0];
    if (done < quarter) {
      const a = (done / quarter) * (Math.PI / 2);
      [right, z, turn] = [half * Math.sin(a), -half * Math.cos(a), a - Math.PI / 2];
    } else if (done > length - quarter) {
      const a = ((done - length + quarter) / quarter) * (Math.PI / 2);
      [right, z, turn] = [half * Math.cos(a), length + half * Math.sin(a), a];
    }
    const from = Math.min(z, length - z);
    if (down) [right, z] = [-right, length - z];
    const p = this.at(right, z);
    return { ...p, y: this.height(z, p, right > 0 ? 1 : 0), turn: this.angle + (down ? Math.PI : 0) + turn, free: Math.min(1, Math.max(0, (from - this.inside) / 12)) };
  }

  /** Where people wait for their chair, with the floor of a cabin next to them, and where they ski off at the top. */
  get boarding(): Point {
    return this.at(this.size.half + (this.plan.type === 'gondola' ? 1.5 : 0), LOAD);
  }
  get leaving(): Point {
    return this.at(this.size.half + (this.plan.type === 'gondola' ? 1.5 : 0), this.plan.length - LOAD - 1);
  }
  /** Where the way in begins, to the right of the lift. */
  get entry(): Point {
    return this.at(this.size.half + 3.4, -3);
  }

  /** The two ways in, marked on the snow: from the slope above, past the right side of the station, and from the other side around its back. Each ends where the chair comes. */
  get lanes(): Point[][] {
    const { half } = this.size;
    const on = this.where(this.boarding).right;
    return [
      [[half + 13, 31], [half + 10.5, 20], [half + 8.6, 12], [half + 6.6, 4], [half + 4.4, -2.3], [on + 1, -5.2], [on, -3.4]],
      [[-half - 9, -3], [-half - 6.5, -10.5], [-half, -14.5], [on - 2, -13.5], [on, -9], [on, -3.4]],
    ].map(way => way.map(([right, up]) => this.at(right, up)));
  }

  /** Whether someone on skis who is here gets on: beside the cable or just behind it, on the right. */
  takes(p: Point & { speed: number }): boolean {
    const { right, up } = this.where(p);
    const { half } = this.size;
    return p.speed < ENTRY.speed && right > half - ENTRY.left && right < half + ENTRY.right && up > -ENTRY.behind && up < ENTRY.ahead;
  }
}
