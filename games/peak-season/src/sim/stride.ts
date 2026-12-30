import { STRIDE, TRAIL } from '../data/trail';
import type { Ride } from './ride';
import { along, type PathPoint } from './slope';
import { distance, type Point } from './terrain';

/** `left` and `right` were pressed just now, `pole` and `brake` are held. */
export interface StrideInput {
  left: boolean;
  right: boolean;
  pole: boolean;
  brake: boolean;
}
/** How a stroke was: in rhythm, too early, after a break, with the leg that pushed last, or with both poles. */
export type Stroke = 'good' | 'early' | 'late' | 'same' | 'pole';

const clamp = (v: number, low: number, high: number): number => Math.min(high, Math.max(low, v));

/** Whether there is a bend that is too tight for tracks. `ahead` gives the spot so many meters along the trail from here. */
export function tight(ahead: (meters: number) => Point): boolean {
  const { radius, before, after } = STRIDE.tight;
  const way = (d: number) => {
    const [a, b] = [ahead(d - 1), ahead(d + 1)];
    return Math.atan2(b.x - a.x, b.z - a.z);
  };
  for (let d = -after; d <= before; d += 3) {
    const turn = way(d + 3) - way(d - 3);
    if (Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) > 6 / radius) return true;
  }
  return false;
}

/** Someone on cross-country skis. The keys are their legs, so they follow the trail by themselves. */
export class Strider {
  /** 1 when rested, 0 when there is nothing left. */
  energy = 1;
  style: 'stride' | 'pole' | 'tuck' | 'glide' = 'glide';
  /** From 0 to 1 the leg or the arms push, and up to 2 the skier glides on. */
  phase = 2;
  /** The leg that pushed last: -1 is the left one. */
  side: -1 | 1 = 1;
  /** How often the legs pushed so far, and both poles. When a leg pushes twice, the other one counts as well, so odd ones are always left. */
  strokes = 0;
  polings = 0;
  /** Others on the trail, who have to be passed. */
  others: readonly Point[] = [];
  /** Meters to the right of the middle: in the tracks, or beside them. */
  aside: number = TRAIL.tracks;
  /** The lane they are in or on their way to. */
  private goal: number = TRAIL.tracks;
  /** Whether the skis run in the tracks now. */
  held = false;
  /** Seconds since the last stroke. */
  private since = Infinity;
  /** What it still has to give, in meters per second. */
  private rest = 0;
  private readonly length: number;
  private readonly loop: boolean;

  /** `at` is how many meters along the trail they are. It keeps growing over laps. */
  constructor(
    readonly ride: Ride,
    private readonly path: PathPoint[],
    public at = 0,
  ) {
    const end = path[path.length - 1];
    this.length = end.at;
    this.loop = distance(path[0], end) < 1;
  }

  /** Whether now is the right moment for the other leg. */
  get ready(): boolean {
    return this.since >= STRIDE.beat - STRIDE.window && this.ride.fallen <= 0;
  }

  private point(at: number): Point {
    return along(this.path, this.loop ? ((at % this.length) + this.length) % this.length : at);
  }

  /** The same, so many meters to the right of the middle. */
  private spot(at: number, aside: number): Point {
    return beside(d => this.point(at + d), aside);
  }

  /** Where there is room: in the tracks on the right, in the middle, or else in the tracks on the left. */
  private lane(): number {
    const { behind, room } = STRIDE.pass;
    const { ride, at } = this;
    const hairpin = tight(d => this.point(at + d));
    const close = (all: readonly Point[], reach: number) => all.filter(o => distance(o, ride) < reach + TRAIL.width);
    // Towers never make way, so skiers look out for them earlier the faster they are.
    const far = STRIDE.pass.ahead + ride.speed;
    const towers = close(ride.world.towers ?? [], far);
    const ahead = towers.length > 0 ? far : STRIDE.pass.ahead;
    const near = hairpin ? towers : [...towers, ...close(this.others, STRIDE.pass.ahead)];
    if (near.length === 0) return hairpin ? 0 : TRAIL.tracks;
    const free = (aside: number) => {
      for (let d = -behind; d <= ahead; d += 1.5) {
        const p = this.spot(at + d, aside);
        if (near.some(o => distance(o, p) < room)) return false;
      }
      return true;
    };
    return (hairpin ? [0, TRAIL.tracks, -TRAIL.tracks] : [TRAIL.tracks, 0, -TRAIL.tracks]).find(free) ?? 0;
  }

  step({ left, right, pole, brake }: StrideInput, seconds: number): Stroke | null {
    const { ride } = this;
    this.since += seconds;
    const down = ride.climb < -0.015;
    const tuck: boolean = pole && !brake && down && ride.speed > (this.style === 'tuck' ? STRIDE.tuck.until : STRIDE.tuck.from);
    let stroke: Stroke | null = null;
    if (ride.fallen > 0 || brake || tuck) this.rest = 0;
    else if (pole) stroke = this.since >= STRIDE.poling ? this.push('pole') : null;
    else if ((left || right) && this.since >= STRIDE.together) stroke = this.push(left && right ? (-this.side as -1 | 1) : left ? -1 : 1);

    // The speed comes while they push.
    if (this.rest > 0) {
      const part = Math.min(1, seconds / Math.max(seconds, STRIDE.drive - this.since));
      ride.shove(this.rest * part);
      this.rest *= 1 - part;
    }
    const beat = this.style === 'pole' ? STRIDE.poling : STRIDE.beat;
    this.phase = this.since < STRIDE.drive ? this.since / STRIDE.drive : Math.min(2, 1 + (this.since - STRIDE.drive) / (beat - STRIDE.drive));
    if (tuck) this.style = 'tuck';
    else if (this.style === 'tuck' || this.since > beat * 2) this.style = 'glide';
    const { always, glide, tuck: tucked } = STRIDE.rest;
    this.energy = clamp(this.energy + seconds * (always + (this.style === 'tuck' ? tucked : this.style === 'glide' ? glide : 0)), 0, 1);

    const step = STRIDE.pass.speed * seconds;
    this.goal = this.lane();
    this.aside += clamp(this.goal - this.aside, -step, step);
    this.hold(seconds);
    const goal = this.spot(this.at + STRIDE.ahead.near + ride.speed * STRIDE.ahead.more, this.aside);
    const off = Math.atan2(goal.x - ride.x, goal.z - ride.z) - ride.heading;
    const steer = clamp(-Math.atan2(Math.sin(off), Math.cos(off)) * 4, -1, 1);
    ride.step({ steer, tuck, brake: brake || this.fast(), jump: false }, seconds);
    this.find();
    return stroke;
  }

  /** Tracks guide the skis: whoever stands in them stays there, also in bends, and points along them. */
  private hold(seconds: number): void {
    const { ride, at, aside } = this;
    this.held = false;
    if (ride.fallen > 0 || ride.air || ride.speed < 0.3) return;
    const { reach, pull, most, turn } = STRIDE.hold;
    const [a, p, b] = [this.spot(at - 1, aside), this.spot(at, aside), this.spot(at + 1, aside)];
    const run = Math.hypot(b.x - a.x, b.z - a.z);
    // On the inside of a hairpin tracks have no length to follow.
    if (run < 0.5) return;
    const [fx, fz] = [(b.x - a.x) / run, (b.z - a.z) / run];
    const off = (ride.x - p.x) * -fz + (ride.z - p.z) * fx;
    if (Math.abs(off) > reach) return;
    const back = clamp(-off * (1 - Math.exp(-seconds * pull)), -most * seconds, most * seconds);
    ride.x -= fz * back;
    ride.z += fx * back;
    // From one pair of tracks to another they point where they go.
    if (Math.abs(aside - this.goal) > 0.05) return;
    this.held = Math.abs(off) < 0.05;
    const around = Math.atan2(fx, fz) - ride.heading;
    const by = Math.atan2(Math.sin(around), Math.cos(around)) * (1 - Math.exp(-seconds * turn));
    const [sin, cos] = [Math.sin(by), Math.cos(by)];
    ride.heading += by;
    [ride.vx, ride.vz] = [ride.vx * cos + ride.vz * sin, ride.vz * cos - ride.vx * sin];
  }

  /** Whether they have to slow down now for a bend ahead: a plow before a hairpin, like anyone would. */
  private fast(): boolean {
    const { look, from, speed, slowing } = STRIDE.bend;
    const { ride, at } = this;
    if (ride.speed < speed / Math.PI) return false;
    for (let d = 0; d <= look; d += 2) {
      const [a, b] = [this.point(at + d), this.point(at + d + 2)];
      const off = Math.atan2(b.x - a.x, b.z - a.z) - ride.heading;
      const turn = Math.abs(Math.atan2(Math.sin(off), Math.cos(off)));
      if (turn > from && ride.speed ** 2 > (speed / turn) ** 2 + 2 * slowing * d) return true;
    }
    return false;
  }

  /** One stroke with a leg, or with both poles. */
  private push(what: -1 | 1 | 'pole'): Stroke {
    const { since, ride } = this;
    const { beat, pause, window, power, cost, least, empty, tired } = STRIDE;
    const again = what === this.side;
    if (again && since <= beat * pause) return 'same';
    const how: Stroke = what === 'pole' ? 'pole' : since < beat - window ? 'early' : since <= beat + window || since > beat * pause ? 'good' : 'late';
    const kind = what === 'pole' ? 'pole' : 'stride';
    const fresh = empty + (1 - empty) * Math.min(1, this.energy / tired);
    // A shorter glide leaves less time for the next push, so in rhythm quicker is not faster.
    const long = how === 'good' && kind === 'stride' ? Math.min(1, since / beat) : 1;
    this.rest = (power[kind] * fresh * long * (how === 'early' ? STRIDE.early : 1)) / Math.max(least, ride.speed);
    this.energy = Math.max(0, this.energy - cost[kind] * long * (1 + cost.climb * Math.max(0, ride.climb)) * (how === 'early' ? cost.early : 1));
    if (what === 'pole') this.polings++;
    else {
      this.side = what;
      this.strokes += again ? 2 : 1;
    }
    this.style = kind;
    this.since = 0;
    return how;
  }

  /** Where they are on the trail now. Only close to where they were, because it may cross itself, and its start is its end. */
  private find(): void {
    const { ride, at } = this;
    let best = { at, away: Infinity };
    const step = 1;
    const look = (around: number) => {
      for (let d = at - around; d <= at + around; d += step) {
        const p = this.point(d);
        const away = Math.hypot(p.x - ride.x, p.z - ride.z);
        if (away < best.away) best = { at: d, away };
      }
    };
    // The other side of a hairpin may be just as close, so farther along is only for someone who left the trail.
    look(3);
    if (best.away > TRAIL.width) look(STRIDE.near);
    // Then exactly, between the two next to it.
    const [a, b] = [this.point(best.at - step), this.point(best.at + step)];
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const f = clamp(((ride.x - a.x) * dx + (ride.z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    const found = best.at + (f * 2 - 1) * step;
    this.at = clamp(at + clamp(found - at, -0.5, 0.5), 0, this.loop ? Infinity : this.length);
  }
}

/** Meters ahead and behind that say which way a trail runs, as its snow is drawn. */
export const ALONG = 3;
/** So many meters to the right of the middle of a trail, right where its tracks are drawn. `ahead` gives the middle some meters further on. */
export function beside(ahead: (meters: number) => Point, aside: number): Point {
  const [a, p, b] = [ahead(-ALONG), ahead(0), ahead(ALONG)];
  const run = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  return { x: p.x - ((b.z - a.z) / run) * aside, z: p.z + ((b.x - a.x) / run) * aside };
}

/** Where someone sets off on a trail: in the tracks, as near to its start as there is room. Returns that spot, one ahead, and the meters along the trail. */
export function setOff(path: PathPoint[], blocked: (p: Point) => boolean = () => false): [Point, Point, number] {
  const { at: length } = path[path.length - 1];
  const loop = distance(path[0], path[path.length - 1]) < 1;
  const spot = (at: number): Point => beside(d => along(path, loop ? (at + d + length) % length : Math.min(length, Math.max(0, at + d))), TRAIL.tracks);
  let at = 0;
  while (blocked(spot(at)) && at < path[path.length - 1].at / 2) at += 2;
  return [spot(at), spot(at + 9), at];
}

/** How a good racer would move. */
export function pace(strider: Strider): StrideInput {
  const { ride, ready, side } = strider;
  const pole = ride.climb < -0.015 && ride.speed > STRIDE.tuck.until;
  return { left: !pole && ready && side > 0, right: !pole && ready && side < 0, pole, brake: false };
}
