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
export function pilot(me: Glider, to: Point, arrive: number, blocked: (p: Point) => boolean): { steer: number; brake: boolean; most: number } {
  const wish = Math.atan2(to.x - me.x, to.z - me.z);
  const far = distance(me, to);
  const free = (angle: number) => LOOK.every(d => d > far || !blocked({ x: me.x + Math.sin(angle) * d, z: me.z + Math.cos(angle) * d }));
  const off = turned(wish + (AROUND.find(a => free(wish + a)) ?? 0), me.heading);
  const most = Math.max(arrive, Math.min(12, far * 0.45));
  // Only whoever is much too fast turns the skis across. Otherwise brakes would go on and off all the time.
  const slow = Math.abs(off) > 0.9 ? Math.max(4.5, most / 2) : most;
  return { steer: Math.abs(off) < 0.07 ? 0 : Math.max(-0.7, Math.min(0.7, -off * 2.2)), brake: me.speed > slow + 5, most: slow };
}

/** Where to ski next to get to the entrance of a lift, which is on its right: nobody skis through the chairs, so from the other side the way leads below them where they are high up, or around the back. */
export function wayIn(line: LiftLine, me: Point): Point {
  const { half } = line.size;
  const { right, up } = line.where(me);
  // From below around the end of the rope, not between it and the gates.
  if (up < -8.5 && right > -half - 2 && right < half + 14.5) return line.at(half + 16.5, -13);
  if (right > half + 1) return line.entry;
  if (up > 17) return line.at(half + 10, 22);
  return up > -half - 4 ? line.at(Math.min(right, -half - 7), -half - 11) : line.at(half + 1, -half - 12);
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

/** How somebody skis the last meters to a chair: meters per second in the curve and when they are there, how hard they slow down and push, and the tightest and widest curve in meters. */
const ENTER = { cruise: 4.3, before: 6.3, hall: 2.2, last: 0.7, slows: 2.4, pushes: 3, tight: 1.5, wide: 3.2, straight: 1.4 };
/** A part of the way: a curve to the left (1) or right (-1), or straight on (0), and its meters. */
interface Bit {
  turn: -1 | 0 | 1;
  long: number;
  /** The size of the curve, and how fast they may be there. */
  r: number;
  fast: number;
}
const round = (a: number): number => ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);

/** The shortest ways from one place and direction to another with curves of this size: a curve, straight on, and a curve. */
function curves(from: Glider, to: Point, angle: number, r: number, fast: number): Bit[][] {
  const ways: Bit[][] = [];
  // To the left of somebody who looks along `a` is (cos a, -sin a), and turning left makes the angle grow.
  const middle = (p: Point, a: number, side: number) => ({ x: p.x + Math.cos(a) * r * side, z: p.z - Math.sin(a) * r * side });
  for (const a of [1, -1] as const) for (const b of [1, -1] as const) {
    const [m, n] = [middle(from, from.heading, a), middle(to, angle, b)];
    const far = distance(m, n);
    let way = Math.atan2(n.x - m.x, n.z - m.z);
    let straight = far;
    if (a !== b) {
      if (far < 2 * r) continue;
      straight = Math.sqrt(far * far - 4 * r * r);
      way += a * Math.atan2(2 * r, straight);
    }
    ways.push([{ turn: a, long: round((way - from.heading) * a) * r, r, fast }, { turn: 0, long: straight, r, fast }, { turn: b, long: round((angle - way) * b) * r, r, fast }]);
  }
  return ways;
}

/** The last meters to the spot where the chair comes, skied in a clean curve that ends looking up the lift. */
export class GlideIn {
  private done = 0;
  private gone = 0;
  /** Which part of the way they are on, and how far along it. */
  private now = 0;
  private on = 0;
  readonly seconds: number;
  private readonly bits: Bit[];
  private readonly long: number;
  private at: Point;
  turn: number;
  /** Meters per second, and how hard the curve is, as the part of their weight that pulls to the left. */
  speed: number;
  pull = 0;
  /** How far they turn in all until they are in the lane, as an angle. More than most of a circle looks silly. */
  readonly winds: number;
  /** Whether they push with their poles because they are too slow. */
  pushing = false;

  /** `gate` is where they have to go through first, and its lane leads at a right angle to the way of the chairs. */
  constructor(from: Glider, to: Point, angle: number, gate: Point | null = null) {
    const across = angle + Math.PI / 2;
    const before = gate ?? { x: to.x - Math.sin(angle) * ENTER.straight, z: to.z - Math.cos(angle) * ENTER.straight };
    const [goal, fast] = gate ? [across, ENTER.before] : [angle, ENTER.cruise];
    let best: { bits: Bit[]; cost: number } | null = null;
    for (let r = ENTER.wide; r >= ENTER.tight - 0.01; r -= 0.2) for (const bits of curves(from, before, goal, r, fast)) {
      // The last curve comes in from the right, where nothing hangs or stands, unless it is only a small one. Nobody turns a whole circle.
      const cost = bits.reduce((sum, b) => sum + b.long, 0) + (ENTER.wide - r) * 2.5 + (!gate && bits[2].turn > 0 ? bits[2].long * 2.5 : 0) + bits.reduce((sum, b) => sum + (b.turn && b.long / r > 3.6 ? 12 : 0), 0);
      if (!best || cost < best.cost) best = { bits, cost };
    }
    const [r, slow] = [ENTER.hall, ENTER.cruise];
    const far = (a: number) => (to.x - before.x) * Math.sin(a) + (to.z - before.z) * Math.cos(a);
    // Along the lane, around the corner and onto the carpet.
    const rest: Bit[] = gate ? [{ turn: 0, long: far(across) - r, r, fast: slow }, { turn: -1, long: (r * Math.PI) / 2, r, fast: slow }, { turn: 0, long: far(angle) - r, r, fast: slow }] : [{ turn: 0, long: ENTER.straight, r, fast: slow }];
    this.winds = best!.bits.reduce((sum, b) => sum + (b.turn ? b.long / b.r : 0), 0);
    this.bits = [...best!.bits.filter(b => b.long > 1e-6), ...rest];
    this.long = this.bits.reduce((sum, b) => sum + b.long, 0);
    this.at = { x: from.x, z: from.z };
    this.turn = from.heading;
    this.speed = Math.max(0.3, from.speed);
    // Skied once in advance, to know when the chair has to be there.
    let [gone, speed, seconds] = [0, this.speed, 0];
    for (; gone < this.long - 0.01 && seconds < 15; seconds += 1 / 60) {
      let end = 0;
      const { fast: may } = this.bits.find(b => (end += b.long) > gone) ?? rest[0];
      speed = this.pace(gone, speed, 1 / 60, may);
      gone += speed / 60;
    }
    this.seconds = seconds;
  }

  /** How fast they are a moment later: as fast as the curve allows, and slow where it ends. */
  private pace(gone: number, speed: number, seconds: number, may: number): number {
    const left = Math.max(0, this.long - gone);
    // Whoever comes in fast brakes as hard as it takes.
    const hard = Math.max(ENTER.slows, (speed * speed - ENTER.last ** 2) / (2 * Math.max(0.3, left)));
    const most = Math.min(may, Math.sqrt(ENTER.last ** 2 + 2 * ENTER.slows * left));
    return speed > most ? Math.max(most, speed - Math.max(hard, 5) * seconds) : Math.min(most, speed + ENTER.pushes * seconds);
  }

  get left(): number {
    return Math.max(0, this.seconds - this.done);
  }
  /** Where they are after some more seconds. */
  step(seconds: number): Point {
    this.done += seconds;
    const was = this.speed;
    const parts = Math.max(1, Math.ceil(seconds * 120));
    let bent = 0;
    const { r } = this.bits[this.now];
    for (let i = 0; i < parts && this.gone < this.long - 1e-6; i++) {
      this.speed = this.pace(this.gone, this.speed, seconds / parts, this.bits[this.now].fast);
      let way = Math.min(this.long - this.gone, (this.speed * seconds) / parts);
      // Piece by piece, each exactly along its circle, so that they end up where the chair comes.
      while (way > 1e-9) {
        const bit = this.bits[this.now];
        const part = this.now < this.bits.length - 1 ? Math.min(way, bit.long - this.on) : way;
        const half = (bit.turn * part) / bit.r / 2;
        const straight = half ? (part * Math.sin(half)) / half : part;
        this.at = { x: this.at.x + Math.sin(this.turn + half) * straight, z: this.at.z + Math.cos(this.turn + half) * straight };
        this.turn += half * 2;
        bent = bit.turn;
        way -= part;
        this.gone += part;
        this.on += part;
        if (this.on >= bit.long - 1e-9 && this.now < this.bits.length - 1) [this.now, this.on] = [this.now + 1, 0];
      }
    }
    if (this.gone >= this.long - 1e-6) [this.speed, bent] = [Math.max(0, this.speed - 4 * seconds), 0];
    this.pushing = this.speed > was + 0.01;
    this.pull += ((bent * this.speed ** 2) / (r * 9.8) - this.pull) * Math.min(1, seconds * 7);
    return this.at;
  }
}

/** Meters from where people get on at which their chair waits, still behind the big wheel, while they ski past it, and how many seconds before they stand there it may come on. The one before it is far enough ahead by then. */
export const HOLD: Record<LiftType, { back: number; clear: number }> = { button: { back: 5, clear: 1.2 }, chair: { back: 8.5, clear: 1.2 }, fast: { back: 8.5, clear: 1.2 }, gondola: { back: 8.5, clear: 1.5 } };
/** Meters per second at which a chair comes around the wheel to somebody who stands there. */
const COMES = 3.4;

/** Meters per second at which the lift runs for the player. `toLoad` and `toEnd` are meters to where they get on and off, `wait` seconds until they stand there. */
export function liftPace(type: LiftType, length: number, own: number, { toLoad, toEnd, wait, since }: { toLoad: number; toEnd: number; wait: number; since: number }, hurry = 1): number {
  const { slow } = REAL_LIFTS[type];
  const { back, clear } = HOLD[type];
  // It never comes close while they are still on their way.
  if (toLoad > 0 && wait > clear) return Math.max(0.02, Math.min((PACE.nextChair * 1.5) / slow, (toLoad - back) / slow / (wait - clear)));
  // Then it doesn't take long, and comes in slowly.
  if (toLoad > 0) return Math.min((toLoad > back + 1 ? PACE.nextChair : COMES) / slow, Math.max(Math.min(own, COMES / slow), toLoad * 1.1 / slow), wait > 0 ? toLoad / slow / (wait + 0.35) : Infinity);
  const most = Math.min(PACE.fastest, Math.max(PACE.slowest, length / PACE.seconds)) * hurry;
  return Math.max(own, Math.min(most, own + Math.max(0, since - PACE.calm) * PACE.more, own + Math.max(0, toEnd - 14) * PACE.gentle));
}
