import { STRIDE, TRAIL } from '../data/trail';
import type { Ride } from './ride';
import { along, type PathPoint } from './slope';
import { distance, type Point } from './terrain';

/** `left` and `right` were pressed just now, or `ago` seconds before. `pole` and `brake` are held. */
export interface StrideInput {
  left: boolean;
  right: boolean;
  pole: boolean;
  brake: boolean;
  ago?: number;
}
/** How a stroke was: in rhythm, too early, after a break, with the leg that pushed last, with both poles, or a step around a bend. */
export type Stroke = 'good' | 'early' | 'late' | 'same' | 'pole' | 'step';

/** Somebody else on the trail. Meters along it, to the right of its middle and per second are only known for those who ski it, too. */
export interface Other extends Point {
  at?: number;
  aside?: number;
  speed?: number;
}
/** A sharp bend: which way it goes (-1 is left), how sharp it is in radians, and how many meters until it begins. */
export interface Bend {
  side: -1 | 1;
  turn: number;
  away: number;
}

const wrap = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));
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
  others: readonly Other[] = [];
  /** Meters to the right of the middle: in the tracks, or beside them. */
  aside: number = TRAIL.tracks;
  /** The lane they are in or on their way to, and seconds since it changed. */
  private goal: number = TRAIL.tracks;
  private settled = Infinity;
  /** The tracks that the player chose. Until they choose some, the skier picks a lane alone. */
  private wish: number | null = null;
  /** Good strokes in a row, 0 to 1. */
  flow = 0;
  /** How much of the wind others keep away, 0 to 1. It stays for a moment after leaving them. */
  shelter = 0;
  /** Whether they are right behind somebody now. */
  drafting = false;
  /** How often they ran into somebody. */
  bumps = 0;
  /** Seconds left of a sprint. */
  sprinting = 0;
  /** The bend that can be stepped around now. */
  bend: Bend | null = null;
  /** Whether they slide outward in it. */
  sliding = false;
  /** Whether steps lead them along the trail right now. */
  private stepped = false;
  /** Seconds for which the last step around a bend still holds. */
  private grip = 0;
  /** Whether they touch somebody now, so it counts once. */
  private touching = false;
  /** How steep it was lately, and how fast they were. */
  private hill = 0;
  private cruise = 0;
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

  /** Seconds from one stroke to the next, which are fewer uphill and in a sprint. */
  get beat(): number {
    const { quick, steep } = STRIDE.hill;
    return STRIDE.beat * (1 - quick * clamp(this.hill / steep, 0, 1)) * (this.sprinting > 0 ? 1 - STRIDE.sprint.quick : 1);
  }

  /** Whether now is the right moment for the next leg. */
  get ready(): boolean {
    return this.since >= (this.bend ? STRIDE.step.again : this.beat - STRIDE.window) && this.ride.fallen <= 0;
  }

  /** The leg whose turn it is: the other one, or in a sharp bend the one inside. */
  get next(): -1 | 1 {
    return this.bend?.side ?? (-this.side as -1 | 1);
  }

  /** The tracks they are in or on their way to. */
  get track(): number {
    return this.goal;
  }

  /** Moves one pair of tracks to the right (1) or the left (-1). Returns whether there was room. */
  shift(by: -1 | 1): boolean {
    const from = this.wish ?? this.goal;
    const to = clamp((Math.round(from / TRAIL.pairs) + by) * TRAIL.pairs, -TRAIL.tracks, TRAIL.tracks);
    this.wish = from;
    if (this.ride.fallen > 0 || Math.abs(to - from) < 0.01) return false;
    const { beside, aside, keeps } = STRIDE.bump;
    const taken = this.others.some(o => {
      const { ahead, right } = this.seen(o);
      return Math.abs(ahead) < beside && Math.abs(right + this.aside - to) < aside;
    });
    if (taken) {
      this.bumps++;
      this.flow = 0;
      this.ride.vx *= keeps;
      this.ride.vz *= keeps;
      return false;
    }
    this.wish = to;
    return true;
  }

  /** A few quick, strong seconds. Returns whether there was enough energy. */
  sprint(): boolean {
    const { seconds, needs, takes } = STRIDE.sprint;
    if (this.sprinting > 0 || this.energy < needs || this.style === 'tuck' || this.ride.fallen > 0) return false;
    this.sprinting = seconds;
    this.energy -= takes;
    return true;
  }

  /** How many meters somebody is ahead and to the right. */
  private seen(o: Other): { ahead: number; right: number } {
    const { ride, length } = this;
    if (o.at !== undefined && o.aside !== undefined) {
      const ahead = o.at - this.at;
      return { ahead: this.loop ? ((((ahead + length / 2) % length) + length) % length) - length / 2 : ahead, right: o.aside - this.aside };
    }
    const [dx, dz] = [o.x - ride.x, o.z - ride.z];
    const [fx, fz] = [Math.sin(ride.heading), Math.cos(ride.heading)];
    return { ahead: dx * fx + dz * fz, right: dz * fx - dx * fz };
  }

  /** Others change the wind, and stop whoever runs into them. */
  private meet(seconds: number): void {
    const { ride } = this;
    const { draft, bump } = STRIDE;
    this.drafting = false;
    let into: Other | null = null;
    for (const o of this.others) {
      const { ahead, right } = this.seen(o);
      if (ahead <= 0 || ahead > draft.until) continue;
      if (ahead > draft.from && Math.abs(right) < draft.aside && (o.speed ?? 0) > 2) this.drafting = true;
      const more = ride.speed - Math.max(bump.least, o.speed ?? 0);
      if (ahead > bump.near || Math.abs(right) > bump.aside || more <= 0) continue;
      if (ahead < bump.ahead && more > bump.hard) into = o;
      else {
        // Close behind them the skier eases off, at last to exactly their speed.
        const slower = 1 - Math.min(more, ahead < bump.ahead ? more : bump.ease * seconds) / ride.speed;
        ride.vx *= slower;
        ride.vz *= slower;
      }
    }
    this.shelter = clamp(this.shelter + seconds * (this.drafting ? draft.comes : -draft.goes), 0, 1);
    ride.wind = 1 - draft.drag * this.shelter;
    if (into && ride.fallen <= 0) {
      const slower = Math.max(bump.least, (into.speed ?? 0) * bump.keeps) / ride.speed;
      if (!this.touching) {
        this.bumps++;
        this.flow = 0;
      }
      ride.vx *= Math.min(1, slower);
      ride.vz *= Math.min(1, slower);
      this.rest = 0;
    }
    this.touching = into !== null || (this.touching && this.others.some(o => {
      const { ahead, right } = this.seen(o);
      return ahead > 0 && ahead < bump.ahead + 1 && Math.abs(right) < bump.aside;
    }));
  }

  /** The next sharp bend, if it is close enough to step around it. */
  private corner(): Bend | null {
    const { from, least, soon, near } = STRIDE.step;
    const { speed, fallen } = this.ride;
    if (speed < least || fallen > 0) return null;
    const way = (d: number) => {
      const [a, b] = [this.point(this.at + d - 1), this.point(this.at + d + 1)];
      return Math.atan2(b.x - a.x, b.z - a.z);
    };
    // A bend is behind them once its second half is.
    for (let d = -2; d <= near + speed * soon; d += 3) {
      const turn = wrap(way(d + 6) - way(d - 6));
      if (Math.abs(turn) > from) return { side: turn > 0 ? -1 : 1, turn: Math.abs(turn), away: Math.max(0, d) };
    }
    return null;
  }

  /** Whoever is too fast in a bend and doesn't step around it slides out of the tracks. */
  private slide(seconds: number): void {
    const { slides, wide, most } = STRIDE.step;
    const { bend, ride } = this;
    this.sliding = bend !== null && bend.away < 2 && this.grip <= 0 && ride.speed * bend.turn > slides;
    if (!this.sliding) return;
    this.aside = clamp(this.aside - bend!.side * (wide + STRIDE.pass.speed) * seconds, -most, most);
    this.flow = Math.max(0, this.flow - seconds);
  }

  private point(at: number): Point {
    return along(this.path, this.loop ? ((at % this.length) + this.length) % this.length : at);
  }

  /** The same, so many meters to the right of the middle. */
  private spot(at: number, aside: number): Point {
    return beside(d => this.point(at + d), aside);
  }

  /** Where to ski: in the tracks the player chose. Whoever didn't choose takes those on the right, the middle, or else those on the left, where there is room. */
  private lane(): number {
    const { behind, room, keep, slower, close: next } = STRIDE.pass;
    const { ride, at, wish } = this;
    const hairpin = tight(d => this.point(at + d));
    const close = <T extends Point>(all: readonly T[], reach: number) => all.filter(o => distance(o, ride) < reach + TRAIL.width);
    // Towers never make way, so skiers look out for them earlier the faster they are.
    const far = STRIDE.pass.ahead + ride.speed;
    const towers = close(ride.world.towers ?? [], far);
    const ahead = towers.length > 0 ? far : STRIDE.pass.ahead;
    // Nobody has to pass someone who is as fast. Whoever chose their tracks passes alone, except someone who lies there.
    const slow = (o: Other) => (wish !== null ? (o.speed ?? 0) < 1 : o.speed === undefined || o.speed < this.cruise - slower || Math.abs(this.seen(o).ahead) < next);
    const near: Point[] = hairpin ? towers : [...towers, ...close(this.others, STRIDE.pass.ahead).filter(slow)];
    const usual = wish ?? TRAIL.tracks;
    if (near.length === 0) return hairpin ? 0 : usual;
    const free = (aside: number) => {
      for (let d = -behind; d <= ahead; d += 1.5) {
        const p = this.spot(at + d, aside);
        if (near.some(o => distance(o, p) < room)) return false;
      }
      return true;
    };
    // Nobody changes their mind halfway.
    if (!hairpin && this.settled < keep && free(this.goal)) return this.goal;
    const all = [TRAIL.tracks, 0, -TRAIL.tracks];
    return (hairpin ? [0, TRAIL.tracks, -TRAIL.tracks] : wish === null ? all : [wish, ...all.sort((a, b) => Math.abs(a - wish) - Math.abs(b - wish))]).find(free) ?? (wish === null ? 0 : usual);
  }

  step({ left, right, pole, brake, ago = 0 }: StrideInput, seconds: number): Stroke | null {
    const { ride } = this;
    this.since += seconds;
    this.sprinting = this.energy > 0 && ride.fallen <= 0 ? Math.max(0, this.sprinting - seconds) : 0;
    this.grip = Math.max(0, this.grip - seconds);
    this.hill += (ride.climb - this.hill) * (1 - Math.exp(-seconds * STRIDE.hill.follow));
    this.cruise += (ride.speed - this.cruise) * (1 - Math.exp(-seconds / 2));
    this.bend = this.corner();
    const down = ride.climb < -0.015;
    const tuck: boolean = pole && !brake && down && ride.speed > (this.style === 'tuck' ? STRIDE.tuck.until : STRIDE.tuck.from);
    let stroke: Stroke | null = null;
    const inside = this.bend !== null && (this.bend.side < 0 ? left : right);
    if (inside && !brake && this.since >= STRIDE.step.again) stroke = this.around(this.bend!.side);
    else if (ride.fallen > 0 || brake || (tuck && this.grip <= 0)) this.rest = 0;
    else if (tuck) stroke = null;
    else if (pole) stroke = this.since >= STRIDE.poling ? this.push('pole') : null;
    else if ((left || right) && this.since >= STRIDE.together) stroke = this.push(left && right ? (-this.side as -1 | 1) : left ? -1 : 1, ago);

    // The speed comes while they push.
    if (this.rest > 0) {
      const part = Math.min(1, seconds / Math.max(seconds, STRIDE.drive - this.since));
      ride.shove(this.rest * part);
      this.rest *= 1 - part;
    }
    const beat = this.style === 'pole' ? STRIDE.poling : this.beat;
    this.phase = this.since < STRIDE.drive ? this.since / STRIDE.drive : Math.min(2, 1 + (this.since - STRIDE.drive) / (beat - STRIDE.drive));
    if (tuck) this.style = 'tuck';
    else if (this.style === 'tuck' || this.since > beat * 2) this.style = 'glide';
    const { always, glide, tuck: tucked } = STRIDE.rest;
    this.energy = clamp(this.energy + seconds * (always + (this.style === 'tuck' ? tucked : this.style === 'glide' ? glide : 0)), 0, 1);

    if (this.since > this.beat * 2) this.flow = Math.max(0, this.flow - STRIDE.flow.fade * seconds);
    this.meet(seconds);

    const step = STRIDE.pass.speed * seconds;
    const goal = this.lane();
    this.settled = goal === this.goal ? this.settled + seconds : 0;
    this.goal = goal;
    this.aside += clamp(this.goal - this.aside, -step, step);
    this.slide(seconds);
    this.hold(seconds);
    const aim = this.spot(this.at + STRIDE.ahead.near + ride.speed * STRIDE.ahead.more, this.aside);
    const off = Math.atan2(aim.x - ride.x, aim.z - ride.z) - ride.heading;
    const steer = this.stepped ? 0 : clamp(-Math.atan2(Math.sin(off), Math.cos(off)) * 4, -1, 1);
    ride.step({ steer, tuck, brake: brake || this.fast(), jump: false }, seconds);
    this.find();
    return stroke;
  }

  /** Tracks guide the skis: whoever stands in them stays there, also in bends, and points along them. */
  private hold(seconds: number): void {
    const { ride, at, aside } = this;
    this.held = this.stepped = false;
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
    const around = Math.atan2(fx, fz) - ride.heading;
    // Each step sets a ski down where the bend goes, so nothing slides and no speed is lost.
    if (this.grip > 0) {
      ride.heading += wrap(around) * (1 - Math.exp(-seconds * turn));
      const { speed } = ride;
      [ride.vx, ride.vz] = [Math.sin(ride.heading) * speed, Math.cos(ride.heading) * speed];
      this.stepped = true;
      return;
    }
    // From one pair of tracks to another they point where they go.
    if (Math.abs(aside - this.goal) > 0.05) return;
    this.held = Math.abs(off) < 0.05;
    const by = Math.atan2(Math.sin(around), Math.cos(around)) * (1 - Math.exp(-seconds * turn));
    const [sin, cos] = [Math.sin(by), Math.cos(by)];
    ride.heading += by;
    [ride.vx, ride.vz] = [ride.vx * cos + ride.vz * sin, ride.vz * cos - ride.vx * sin];
  }

  /** Whether they have to slow down now for a bend ahead: a plow before a hairpin, like anyone would. */
  private fast(): boolean {
    const { look, from, speed, slowing } = STRIDE.bend;
    const { ride, at } = this;
    const most = speed * (this.grip > 0 ? STRIDE.step.faster : 1);
    if (ride.speed < speed / Math.PI) return false;
    for (let d = 0; d <= look; d += 2) {
      const [a, b] = [this.point(at + d), this.point(at + d + 2)];
      const off = Math.atan2(b.x - a.x, b.z - a.z) - ride.heading;
      const turn = Math.abs(Math.atan2(Math.sin(off), Math.cos(off)));
      if (turn > from && ride.speed ** 2 > (most / turn) ** 2 + 2 * slowing * d) return true;
    }
    return false;
  }

  /** One stroke with a leg, or with both poles. */
  private push(what: -1 | 1 | 'pole', ago = 0): Stroke {
    const { ride, beat } = this;
    const { pause, window, power, cost, least, empty, tired, flow, draft, sprint } = STRIDE;
    // A finger is only known to tap a moment after it touched.
    const since = this.since - Math.min(ago, this.since - STRIDE.together);
    const again = what === this.side;
    if (again && since <= beat * pause) return 'same';
    const how: Stroke = what === 'pole' ? 'pole' : since < beat - window ? 'early' : since <= beat + window || since > beat * pause ? 'good' : 'late';
    const kind = what === 'pole' ? 'pole' : 'stride';
    const fresh = empty + (1 - empty) * Math.min(1, this.energy / tired);
    // A shorter glide leaves less time for the next push, so in rhythm quicker is not faster. Quick steps uphill are short ones.
    const long = kind === 'pole' ? 1 : (beat / STRIDE.beat) * (how === 'good' ? Math.min(1, since / beat) : 1);
    if (how === 'good') this.flow = Math.min(1, this.flow + flow.gain);
    else if (how !== 'pole') this.flow = Math.max(0, this.flow - flow.slip);
    const fast = this.sprinting > 0;
    const strong = kind === 'stride' ? (1 + flow.power * this.flow) * (fast ? sprint.power : 1) : 1;
    this.rest = (power[kind] * fresh * long * strong * (how === 'early' ? STRIDE.early : 1)) / Math.max(least, ride.speed);
    this.spend(cost[kind] * long * (1 + cost.climb * Math.max(0, ride.climb)) * (how === 'early' ? cost.early : 1) * (fast ? sprint.cost : 1) * (1 - draft.cost * this.shelter));
    if (what === 'pole') this.polings++;
    else this.stand(what);
    this.style = kind;
    this.since = 0;
    return how;
  }

  /** One step around a sharp bend, with the leg inside. */
  private around(side: -1 | 1): Stroke {
    const { power, holds } = STRIDE.step;
    this.rest = (STRIDE.power.stride * power) / Math.max(STRIDE.least, this.ride.speed);
    this.spend(STRIDE.cost.stride);
    this.flow = Math.min(1, this.flow + STRIDE.flow.gain);
    this.stand(side);
    this.grip = holds;
    this.style = 'stride';
    this.since = 0;
    return 'step';
  }

  private spend(energy: number): void {
    this.energy = Math.max(0, this.energy - energy);
  }

  /** Counts a stroke of this leg. */
  private stand(side: -1 | 1): void {
    this.strokes += side === this.side ? 2 : 1;
    this.side = side;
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
  const { ride, ready, next, bend } = strider;
  const pole = ride.climb < -0.015 && ride.speed > STRIDE.tuck.until;
  const push = ready && (!pole || bend !== null);
  return { left: push && next < 0, right: push && next > 0, pole, brake: false };
}
