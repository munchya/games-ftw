import type { LiftType } from '../data/lifts';
import { REAL_LIFTS, type LiftLine } from './liftline';
import { distance, type Point } from './terrain';

/** Someone on skis, as far as the way to a lift is concerned. */
export interface Glider extends Point {
  heading: number;
  speed: number;
}
/** How a lift runs for the player: meters per second as it picks up speed, and how gently it slows down before the top. Nobody wants to sit there for ten minutes. */
const PACE = { slowest: 8, fastest: 36, seconds: 30, more: 3.2, gentle: 0.55, calm: 2.5, nextChair: 9 };
/** Meters to look ahead for trees and thin towers, and the angles that are tried when there is one. */
const LOOK = Array.from({ length: 16 }, (_, i) => i + 1);
const AROUND = [0, 0.3, -0.3, 0.6, -0.6, 0.95, -0.95, 1.4, -1.4];

const turned = (to: number, from: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** Skis by itself to a spot, around whatever stands in the way: what to press. `arrive` is how fast they may be there. */
export function pilot(me: Glider, to: Point, arrive: number, blocked: (p: Point) => boolean): { steer: number; brake: boolean } {
  const wish = Math.atan2(to.x - me.x, to.z - me.z);
  const far = distance(me, to);
  const free = (angle: number) => LOOK.every(d => d > far || !blocked({ x: me.x + Math.sin(angle) * d, z: me.z + Math.cos(angle) * d }));
  const off = turned(wish + (AROUND.find(a => free(wish + a)) ?? 0), me.heading);
  const most = Math.max(arrive, Math.min(12, far * 0.45));
  return { steer: Math.abs(off) < 0.07 ? 0 : Math.max(-0.7, Math.min(0.7, -off * 2.2)), brake: me.speed > (Math.abs(off) > 0.9 ? Math.max(4.5, most / 2) : most) };
}

/** Where to ski next to get to the entrance of a lift, which is on its right: nobody skis through the chairs, so from the other side the way leads below them where they are high up, or around the back. */
export function wayIn(line: LiftLine, me: Point): Point {
  const { half } = line.size;
  const { right, up } = line.where(me);
  if (right > half + 1) return line.entry;
  if (up > 17) return line.at(half + 10, 22);
  return up > -half - 4 ? line.at(Math.min(right, -half - 7), -half - 8) : right < -half - 2 ? line.at(half + 1, -half - 9) : line.entry;
}

/** Which way the entrance is from where somebody looks, and how far: coming down the hill, the right side of a lift is on their left. */
export function wayText(line: LiftLine, me: Glider): string {
  const to = wayIn(line, me);
  const off = turned(Math.atan2(to.x - me.x, to.z - me.z), me.heading);
  const far = Math.max(5, Math.round(distance(line.entry, me) / 5) * 5);
  const text = `Lift entrance, ${far} m`;
  return Math.abs(off) < 0.3 ? `↑ ${text}` : Math.abs(off) > 2.4 ? `↓ ${text} behind you` : off > 0 ? `← ${text}` : `${text} →`;
}

/** Where to ski next from the top of a lift to a slope: out to the right, never uphill and never through the station. To the other side it goes below the chairs, where they hang high up. */
export function wayOut(line: LiftLine, me: Point, to: Point): Point {
  const { size: { half }, plan: { length } } = line;
  const [{ right, up }, goal] = [line.where(me), line.where(to)];
  const below = length - up;
  if (goal.up > length + 6 || right < -half - 3) return to;
  if (right < half + 6 && below < 9) return line.at(half + 10, length - 11);
  if (goal.right > half + 2) return to;
  return below < 19 ? line.at(half + 9, length - 24) : line.at(-half - 9, length - 28);
}

/** The last meters to the spot where the chair comes, in a smooth curve that ends looking up the lift. */
export class GlideIn {
  private done = 0;
  readonly seconds: number;
  private readonly points: [Point, Point, Point, Point];
  turn: number;

  constructor(from: Glider, to: Point, angle: number) {
    const [fast, far] = [Math.max(2, Math.min(9, from.speed)), distance(from, to)];
    this.seconds = Math.max(0.9, Math.min(3.6, (far * 1.7) / fast));
    const reach = Math.min(far * 0.5 + 0.5, (fast * this.seconds) / 4);
    this.points = [from, { x: from.x + Math.sin(from.heading) * reach, z: from.z + Math.cos(from.heading) * reach }, { x: to.x - Math.sin(angle) * (1 + far * 0.4), z: to.z - Math.cos(angle) * (1 + far * 0.4) }, to].map(({ x, z }) => ({ x, z })) as [Point, Point, Point, Point];
    this.turn = from.heading;
  }

  get left(): number {
    return Math.max(0, this.seconds - this.done);
  }
  /** Where they are after some more seconds. */
  step(seconds: number): Point {
    this.done += seconds;
    // Fast at first, and slowly to a stop.
    const t = 1 - (1 - Math.min(1, this.done / this.seconds)) ** 1.6;
    const [a, b, c, d] = this.points;
    const mix = (k: 'x' | 'z') => (1 - t) ** 3 * a[k] + 3 * (1 - t) ** 2 * t * b[k] + 3 * (1 - t) * t * t * c[k] + t ** 3 * d[k];
    const slope = (k: 'x' | 'z') => (1 - t) ** 2 * (b[k] - a[k]) + 2 * (1 - t) * t * (c[k] - b[k]) + t * t * (d[k] - c[k]);
    const [dx, dz] = [slope('x'), slope('z')];
    if (Math.hypot(dx, dz) > 1e-4) this.turn += turned(Math.atan2(dx, dz), this.turn) * Math.min(1, seconds * 9);
    return { x: mix('x'), z: mix('z') };
  }
}

/** Meters per second at which the lift runs for the player. `toLoad` and `toEnd` are meters to where they get on and off, `wait` seconds until they stand there. */
export function liftPace(type: LiftType, length: number, own: number, { toLoad, toEnd, wait, since }: { toLoad: number; toEnd: number; wait: number; since: number }, hurry = 1): number {
  const { slow } = REAL_LIFTS[type];
  // The next chair doesn't take long, but it is not there before they are, and comes in slowly.
  if (toLoad > 0) return Math.min(PACE.nextChair / slow, Math.max(own, toLoad * 1.1 / slow), wait > 0 ? Math.max(0.2, toLoad / slow / wait) : Infinity);
  const most = Math.min(PACE.fastest, Math.max(PACE.slowest, length / PACE.seconds)) * hurry;
  return Math.max(own, Math.min(most, own + Math.max(0, since - PACE.calm) * PACE.more, own + Math.max(0, toEnd - 14) * PACE.gentle));
}
