import type { Tune } from '../data/race';
import { RIDE, SURFACES } from '../data/ride';
import { TRICKS } from '../data/tricks';
import { closest } from './network';
import type { Resort, SlopeState } from './resort';
import { along } from './slope';
import type { Point, Terrain } from './terrain';
import { newStunt, sloppiness, type Stunt, turnBody } from './tricks';

/** What the player does. `steer` goes from -1 (left) to 1 (right). */
export interface Input {
  steer: number;
  tuck: boolean;
  brake: boolean;
  jump: boolean;
  /** Up the hill with both poles. */
  climb?: boolean;
  /** Meters per second they don't want to be faster than: held back gently, without turning the skis across. */
  most?: number;
  /** Off a jump of a snow park: over the head forward (1) or backward (-1), and holding on to the skis. */
  flip?: number;
  grab?: boolean;
}

/** What is under the skis. */
export interface Surface {
  friction: number;
  grip: number;
  /** How bumpy it is, 0 to 1. */
  bumps: number;
  /** Deep, soft snow, 0 to 1. */
  soft: number;
  /** 1 on a slope, 0 beside it, and between the two at its edge. */
  onSlope: number;
}

/** Something to run into: a tree, a rock, a house or someone else on skis. */
export interface Obstacle extends Point {
  r: number;
  /** The way out of it, if that is not straight away from its middle. */
  nx?: number;
  nz?: number;
  /** Which guest it is. */
  person?: number;
  /** A net or a cushion, which catches people without hurting them. */
  soft?: boolean;
}

/** A jump or a rail, and the unit vector down the slope. */
export interface Kicker extends Point {
  rail?: boolean;
  /** How much higher the snow is piled up toward the left at the edge of a jump, in meters for each meter. */
  tilt?: number;
  dx: number;
  dz: number;
}

export interface RideWorld {
  terrain: Terrain;
  surface(p: Point): Surface;
  /** `y` is the height of the skis above the sea. */
  obstacle(p: Point & { y?: number }): Obstacle | null;
  /** Meters that a jump of a snow park rises above the ground here. */
  ramp(p: Point): number;
  /** The jump or rail that someone stands on or comes close to. */
  kicker?(p: Point): Kicker | null;
  /** Towers of lifts, which skiers on a trail go around. */
  towers?: readonly Point[];
}

const mix = (a: number, b: number, f: number): number => a + (b - a) * f;
const clamp = (v: number, low: number, high: number): number => Math.min(high, Math.max(low, v));

/** How high a jump is at a spot. */
export function rampAt({ x, z, dx, dz, rail, tilt = 0 }: Kicker, p: Point): number {
  const [ahead, aside] = [(p.x - x) * dx + (p.z - z) * dz, (p.x - x) * dz - (p.z - z) * dx];
  if (rail) return Math.max(0, ...RIDE.rails.map(({ aside: at, half, shape }) => (Math.abs(aside - at) > half ? 0 : profile(shape, ahead))));
  const half = RIDE.jumpWidth / 2;
  const high = profile(RIDE.jumpShape, ahead) * (1 + (tilt * clamp(aside, -half, half)) / RIDE.jumpShape[RIDE.jumpShape.length - 1][1]);
  return Math.max(0, high - Math.max(0, Math.abs(aside) - half) * RIDE.jumpBank);
}
/** Meters past the middle of a jump or rail, and to the left of it. */
const beside = ({ x, z, dx, dz }: Kicker, p: Point): [number, number] => [(p.x - x) * dx + (p.z - z) * dz, (p.x - x) * dz - (p.z - z) * dx];
function profile(shape: readonly [number, number][], ahead: number): number {
  const i = shape.findIndex(([at], k) => k > 0 && ahead <= at && ahead >= shape[k - 1][0]);
  if (i < 0) return 0;
  const [[a, low], [b, high]] = [shape[i - 1], shape[i]];
  return mix(low, high, (ahead - a) / (b - a));
}

/** The resort as someone on skis meets it. `solid` finds what is in the way. */
export function rideWorld(resort: Resort, solid: RideWorld['obstacle'], kickers: Kicker[] = []): RideWorld {
  const { terrain, land } = resort;
  return {
    terrain,
    surface(p) {
      let [onSlope, wear] = [0, 0];
      for (const slope of resort.groomed) {
        // Slopes are long, so most of them are ruled out by their closest point only; there are few of them.
        const { at, away } = closest(slope.path, p);
        const on = clamp((slope.width / 2 + RIDE.edge - away) / RIDE.edge, 0, 1);
        if (on <= onSlope) continue;
        onSlope = on;
        const part = slope.wear[Math.min(slope.wear.length - 1, Math.floor((at / slope.length) * slope.wear.length))] ?? 0;
        wear = clamp(Math.max(part, 1 - resort.cover(slope)), 0, 1);
      }
      const ground = land?.at(p);
      const deep = clamp(resort.weather.fresh / 25, 0, 1);
      const off = ground === 'water' ? SURFACES.ice : ground === 'rock' || ground === 'scree' ? SURFACES.rough : SURFACES.powder;
      const isSnow = off === SURFACES.powder;
      return {
        friction: mix(off.friction * (isSnow ? 0.8 + deep * 0.4 : 1), mix(SURFACES.groomed.friction, SURFACES.worn.friction, wear), onSlope),
        grip: mix(off.grip, mix(SURFACES.groomed.grip, SURFACES.worn.grip, wear), onSlope),
        bumps: mix(off === SURFACES.rough ? 0.8 : 0.12, wear * 0.9, onSlope),
        soft: isSnow ? (1 - onSlope) * (0.5 + deep * 0.5) : 0,
        onSlope,
      };
    },
    obstacle: solid,
    ramp: p => kickers.reduce((high, k) => Math.max(high, rampAt(k, p)), 0),
    kicker: p => kickers.find(k => {
      const [ahead, aside] = beside(k, p);
      return ahead > -TRICKS.catch.from && ahead < 9 && Math.abs(aside) < RIDE.jumpWidth / 2;
    }) ?? null,
  };
}

/** Pushing off at the start of a race. */
export interface Poles {
  /** From 0 to 1 the arms pull, and up to 2 they come back to the front. */
  phase: number;
  /** Which push this is, from 1. 0 is before the first. */
  count: number;
  /** 0 to 1: how far down the racer crouches before the signal. */
  wind: number;
}

/** How fast skis turn, in radians per second. */
const turning = (speed: number): number => mix(RIDE.turn.slow, RIDE.turn.fast, clamp(speed / 30, 0, 1));

/** One person on skis, moved by the player. Everything is in meters and seconds. */
export class Ride {
  x: number;
  z: number;
  /** Height above the sea of the ground or, in the air, of the skis. */
  y: number;
  /** Where the skis point: 0 is south (+z), a quarter turn is east (+x). */
  heading: number;
  /** Speed over the ground to the east and the south, and upward. */
  vx = 0;
  vz = 0;
  vy = 0;
  /** How far the skis are on their edges, -1 (left) to 1 (right). */
  edge = 0;
  /** How much the edges bite, 0 to 1: then the skis run along a clean curve instead of sliding. */
  cut = 0;
  /** How close edges that bite are to letting go, 0 to 1. At 1 they do. */
  strain = 0;
  /** How deep the turn is, 0 to 1. In a race that is the strain; without one the edges hold a deep turn for longer. */
  load = 0;
  /** Meters per second that this step of a carved turn adds. */
  private drive = 0;
  /** Came to a stop on the way up, and turns back down. */
  private stalled = false;
  /** Going uphill with both poles: the push that goes on, as at a start. */
  climbing: Poles | null = null;
  /** They climbed here, so they stand until they turn away from the hill. */
  private rests = false;
  /** Seconds without any speed on the way up. */
  private halted = 0;
  /** Whether these edges slipped, so nothing comes back from them. */
  private spoiled = false;
  /** Seconds they have been held on the same edge, and which one. */
  private readonly edging = { side: 0, seconds: 0 };
  air = false;
  /** Seconds until back on the feet. */
  fallen = 0;
  falls = 0;
  /** What the last fall was like: why, how fast they were, and the direction from what they hit, if it was a thing. */
  crash: { reason: 'thing' | 'person' | 'landing' | 'edge'; speed: number; toward: number | null } = { reason: 'landing', speed: 0, toward: null };
  /** Which way they will go on. */
  private next: number | null = null;
  safe = 0;
  /** Seconds, meters per second and meters down since the start. */
  time = 0;
  top = 0;
  drop = 0;
  ground: Surface;
  /** Sideways slide in meters per second: this is what throws up snow. */
  skid = 0;
  braking = false;
  tucked = false;
  /** Meters above the ground on a jump of a snow park. */
  ramp = 0;
  /** Seconds they have been standing in front of something. */
  private stood = 0;
  /** Where they ran into things lately, and how often. */
  private trouble: (Point & { times: number }) | null = null;
  /** Since when they have been around the same spot, touching things. */
  private lost = { x: 0, z: 0, seconds: 0, touched: false };
  /** Right after a start only the poles give speed. */
  gentle = false;
  /** Pushing with both poles, or waiting for it. Null while nobody does. */
  poles: Poles | null = null;
  /** Tricks off a jump or on a rail, until they stand on the snow again, and the last one that was landed, until somebody has asked. */
  stunt: Stunt | null = null;
  landed: Stunt | null = null;
  /** How far the body is turned away from the way they go: what is left of a spin, or sideways on a rail. */
  twist = 0;
  /** On a box or a rail. */
  onRail = false;
  /** Pulled onto a rail: its kinks throw nobody off. */
  private held = false;
  /** The hardest landing since somebody last asked, for sounds and spray. */
  thump = 0;
  /** The guest they ran into last, until somebody has asked. */
  met: number | null = null;

  constructor(
    readonly world: RideWorld,
    start: Point,
    toward: Point,
    private readonly tune: Tune = { turn: 1, drag: 1, edging: 1 },
  ) {
    [this.x, this.z] = [start.x, start.z];
    this.ramp = world.ramp(start);
    this.y = world.terrain.height(start.x, start.z) + this.ramp;
    this.heading = Math.atan2(toward.x - start.x, toward.z - start.z);
    this.ground = world.surface(start);
    if (!tune.own) this.push();
  }

  /** Off they go. */
  push(): void {
    [this.vx, this.vz] = [Math.sin(this.heading) * RIDE.start, Math.cos(this.heading) * RIDE.start];
  }
  /** Waiting for the start of a race. */
  halt(): void {
    this.vx = this.vz = 0;
  }

  /** Which part of the wind reaches them. Less than 1 behind somebody else. */
  wind = 1;

  /** Stands up from a lift, and glides away from it. A new run begins. */
  from(at: Point, heading: number, speed: number): void {
    Object.assign(this, { x: at.x, z: at.z, heading, vx: Math.sin(heading) * speed, vz: Math.cos(heading) * speed, vy: 0, edge: 0, cut: 0, strain: 0, load: 0, drive: 0, air: false, fallen: 0, falls: 0, time: 0, top: 0, drop: 0, met: null, stunt: null, landed: null, twist: 0, onRail: false, stalled: false, climbing: null, rests: false, halted: 0 });
    this.ramp = this.world.ramp(at);
    this.y = this.world.terrain.height(at.x, at.z) + this.ramp;
    this.safe = RIDE.safe;
  }

  /** A push forward, in meters per second. */
  shove(by: number): void {
    this.vx += Math.sin(this.heading) * by;
    this.vz += Math.cos(this.heading) * by;
  }

  get speed(): number {
    return Math.hypot(this.vx, this.vz);
  }

  /** How much the ground rises to the east and to the south. */
  private slant(): [number, number] {
    const { terrain } = this.world;
    const d = 12;
    return [
      (terrain.height(this.x + d, this.z) - terrain.height(this.x - d, this.z)) / (2 * d),
      (terrain.height(this.x, this.z + d) - terrain.height(this.x, this.z - d)) / (2 * d),
    ];
  }

  /** How many meters it goes up for each meter ahead, below 0 downhill. */
  get climb(): number {
    const [gx, gz] = this.slant();
    return gx * Math.sin(this.heading) + gz * Math.cos(this.heading);
  }

  /** Whether poles would help here: it goes up, and they have hardly any speed left. */
  get canClimb(): boolean {
    return this.tune.climbs === true && !this.air && this.fallen <= 0 && !this.poles && this.speed < 7 && this.climb > RIDE.climb.from;
  }

  /** How fast poles take them up here, in meters per second, or 0 if they coast, don't want to or can't. */
  private upward(input: Input, climb: number, able: number): number {
    const { from, slow, quick, fade, steepest } = RIDE.climb;
    if (!this.tune.climbs || !input.climb || input.brake || this.air || this.onRail || this.gentle || this.poles || climb < from) return 0;
    const pace = Math.max(RIDE.push.faster * able, (slow + quick * Math.exp(-climb * fade)) * clamp((steepest - climb) / 0.15, 0, 1));
    return this.speed < pace * 1.35 ? pace : 0;
  }

  step(input: Input, seconds: number): void {
    const { world } = this;
    const { own = false, gravity = RIDE.gravity } = this.tune;
    this.safe = Math.max(0, this.safe - seconds);
    this.time += seconds;
    const [gx, gz] = this.slant();
    if (this.fallen > 0) {
      this.climbing = null;
      this.rests = false;
      this.fallen -= seconds;
      const slow = Math.exp(-seconds * 2.6);
      this.vx *= slow;
      this.vz *= slow;
      this.edge *= slow;
      this.cut = 0;
      this.skid = this.speed * 0.5;
      this.move(seconds, false);
      if (this.fallen < RIDE.rise) {
        this.next ??= this.wayOut(gx, gz);
        const off = Math.atan2(Math.sin(this.next - this.heading), Math.cos(this.next - this.heading));
        this.heading += off * Math.min(1, seconds / Math.max(seconds, this.fallen));
      }
      if (this.fallen <= 0) {
        this.fallen = this.vx = this.vz = this.skid = 0;
        this.safe = RIDE.safe;
        this.next = null;
        this.rescue();
      }
      return;
    }
    const speed = this.speed;
    this.edge += (clamp(input.steer, -1, 1) - this.edge) * (1 - Math.exp(-seconds / (RIDE.edging * this.tune.edging)));
    this.tucked = input.tuck && !this.climbing && !input.brake && (own || speed > RIDE.push.until);
    this.braking = input.brake && !this.air && speed > 0.5;
    this.bite(input, speed, seconds);
    if (this.strain >= 1) {
      this.tumble(0.6, 'edge');
      return;
    }
    this.perform(input, seconds);
    const climb = gx * Math.sin(this.heading) + gz * Math.cos(this.heading);
    // How much of a push is left on the way up.
    const able = clamp(1 - climb / RIDE.uphill.steepest, 0, 1);
    const pace = this.upward(input, climb, able);
    if (pace > 0) {
      // The first push at a start is a jump with both feet, so this counts from the second.
      const at = this.climbing ? this.climbing.count + this.climbing.phase / 2 + seconds / RIDE.climb.beat : 2;
      this.climbing = { count: Math.floor(at + 1e-9), phase: (at - Math.floor(at + 1e-9)) * 2, wind: 0 };
      this.rests = true;
    } else this.climbing = null;
    if (climb < 0.03) this.rests = false;
    this.halted = climb > 0.03 && speed < RIDE.uphill.stall && pace === 0 ? this.halted + seconds : 0;
    if (!own && !this.air) this.turnBack(input, climb, able, Math.atan2(-gx, -gz), seconds);
    const quick = this.stunt ? 0 : turning(speed) * this.tune.turn * (this.air ? 0.5 : this.tucked ? 0.7 : 1);
    this.heading -= this.edge * quick * seconds;

    if (!this.air) {
      const surface = (this.ground = world.surface(this));
      const before = this.vx * Math.sin(this.heading) + this.vz * Math.cos(this.heading);
      // Gravity pulls down the fall line.
      const steep = 1 + gx * gx + gz * gz;
      this.vx -= (gravity * gx * seconds) / steep;
      this.vz -= (gravity * gz * seconds) / steep;
      // Skis run along their length; the edges hold against everything sideways.
      const [fx, fz] = [Math.sin(this.heading), Math.cos(this.heading)];
      let ahead = this.vx * fx + this.vz * fz;
      let aside = this.vx * fz - this.vz * fx;
      const held = aside * Math.exp(-mix(surface.grip, RIDE.cut.grip, this.cut * (1 - this.slip * 0.75)) * seconds);
      ahead += (Math.hypot(ahead, aside - held) - Math.abs(ahead)) * RIDE.carve * (ahead < 0 ? -1 : 1);
      aside = held;
      this.skid = Math.abs(aside);
      if (ahead > 0) ahead += this.drive * able;
      const against = surface.friction * gravity + (this.tucked ? RIDE.drag.tuck : RIDE.drag.up) * this.tune.drag * this.wind * ahead * ahead + (input.brake ? (RIDE.brake * gravity) / RIDE.gravity : 0);
      ahead = Math.sign(ahead) * Math.max(0, Math.abs(ahead) - against * seconds);
      if (input.most !== undefined && ahead > input.most) ahead = Math.max(input.most, ahead - 9 * seconds);
      // Pushing gets everyone over flat parts.
      if (own) ahead = Math.max(0, ahead);
      else if (!input.brake && !this.stalled && ahead < Math.min(input.most ?? Infinity, (input.tuck ? RIDE.push.faster : RIDE.push.until) * able)) ahead += (this.gentle ? RIDE.push.gentle : RIDE.push.force) * seconds;
      // The edges hold whoever stands on the way up, so nobody slides down backward.
      if (!own && climb > 0 && ahead < 0) ahead = Math.min(0, ahead + (RIDE.push.force + gravity * climb) * seconds);
      if (this.climbing) {
        // Every push gives a bit more speed, which is gone before the next one. The skis stand on their inner edges and don't slide down.
        const want = pace * (0.8 + 0.4 * Math.sin((this.climbing.phase / 2) * Math.PI));
        ahead = before + clamp(want - before, -4 * seconds, RIDE.push.force * seconds);
        aside *= Math.exp(-20 * seconds);
      }
      this.vx = fx * ahead + fz * aside;
      this.vz = fz * ahead - fx * aside;
    } else this.skid = 0;
    this.top = Math.max(this.top, this.speed);
    const [x, z] = [this.x, this.z];
    this.move(seconds, input.jump);
    // Between walls the skis turn to where there is a way out.
    this.stood = input.brake || this.stalled || this.waits || (own && !this.lost.touched) || Math.hypot(this.x - x, this.z - z) > seconds * 0.7 ? 0 : this.stood + seconds;
    if (this.stood > 1.2) {
      this.heading = this.wayOut(gx, gz);
      this.vx = this.vz = this.stood = 0;
      this.struggle();
      this.rescue();
    }
    // Sliding along walls without ever getting anywhere.
    const { lost } = this;
    lost.seconds += seconds;
    if (input.brake || Math.hypot(this.x - lost.x, this.z - lost.z) > RIDE.trapped.room) this.lost = { x: this.x, z: this.z, seconds: 0, touched: false };
    else if (lost.touched && lost.seconds > RIDE.trapped.seconds) {
      this.trouble = { x: this.x, z: this.z, times: RIDE.trapped.times };
      this.rescue();
    }
  }

  /** Standing on the way up, ready to climb on. */
  private get waits(): boolean {
    return this.tune.climbs === true && this.halted > 0 && (this.rests || this.halted < RIDE.climb.rest);
  }

  /** Too steep to go on and no speed left: the tips swing back down the hill, unless the player turns them. */
  private turnBack(input: Input, climb: number, able: number, down: number, seconds: number): void {
    const { stall, turn } = RIDE.uphill;
    const off = Math.atan2(Math.sin(down - this.heading), Math.cos(down - this.heading));
    if (climb > 0 && able < 0.15 && this.speed < stall && !this.climbing && !this.waits) this.stalled = true;
    else if (this.climbing || Math.abs(off) < 0.8 || this.speed > stall * 2) this.stalled = false;
    if (this.stalled && !input.brake && Math.abs(input.steer) < 0.3) this.heading += clamp(off, -turn * seconds, turn * seconds);
  }

  /** Ran into something, or stands in front of it. */
  private struggle(): void {
    const { trouble } = this;
    if (trouble && Math.hypot(this.x - trouble.x, this.z - trouble.z) < RIDE.trapped.near) trouble.times++;
    else this.trouble = { x: this.x, z: this.z, times: 1 };
  }

  /** Whoever keeps running into things at the same place goes on from open snow close by, with a free way down. */
  private rescue(): void {
    if ((this.trouble?.times ?? 0) < RIDE.trapped.times) return;
    this.trouble = null;
    this.lost = { x: this.x, z: this.z, seconds: 0, touched: false };
    const free = (x: number, z: number, way: number, far: number) => {
      for (let d = 0.5; d <= far; d += 0.5) if (this.blocked(x + Math.sin(way) * d, z + Math.cos(way) * d)) return false;
      return true;
    };
    const from = { x: this.x, z: this.z };
    const { terrain } = this.world;
    for (const far of [30, 12]) {
      for (let away = 4; away < 70; away += 3) {
        for (let i = 0; i < 16; i++) {
          const [x, z] = [from.x + Math.sin((i * Math.PI) / 8) * away, from.z + Math.cos((i * Math.PI) / 8) * away];
          if (Math.min(x, z) < 40 || Math.max(x, z) > terrain.size - 40 || this.blocked(x, z)) continue;
          [this.x, this.z] = [x, z];
          const [gx, gz] = this.slant();
          const down = Math.hypot(gx, gz) > 0.02 ? Math.atan2(-gx, -gz) : this.heading;
          // Room to stand, and a wide lane ahead.
          if (![0, 1, 2, 3, 4, 5, 6, 7].every(k => free(x, z, (k * Math.PI) / 4, 2)) || ![-0.12, 0, 0.12].every(off => free(x, z, down + off, far))) continue;
          this.heading = down;
          this.ramp = this.world.ramp(this);
          this.y = terrain.height(x, z) + this.ramp;
          this.vx = this.vz = this.vy = this.edge = 0;
          return;
        }
      }
    }
    [this.x, this.z] = [from.x, from.z];
  }

  /** Whoever holds a turn on firm snow carves. A tap only slides the skis around. */
  private bite(input: Input, speed: number, seconds: number): void {
    const { after, bite, loose, firm, speed: least } = RIDE.cut;
    const side = Math.abs(input.steer) > 0.75 ? Math.sign(input.steer) : 0;
    const { edging } = this;
    edging.seconds = side !== 0 && side === edging.side ? edging.seconds + seconds : 0;
    edging.side = side;
    const can = this.tune.carves !== false && !this.air && !this.onRail && !input.brake && speed > least && edging.seconds > after;
    const goal = can ? clamp((this.ground.grip - firm.from) / (firm.to - firm.from), 0, 1) * this.ground.onSlope : 0;
    this.cut += (goal - this.cut) * (1 - Math.exp(-seconds / (goal > this.cut ? bite : loose)));
    if (this.cut < 0.001) this.cut = 0;
    const { free, more, rest } = RIDE.strain;
    const push = speed * turning(speed) * Math.abs(this.edge) * (this.tucked ? 0.7 : 1);
    // Firmly on one edge it adds up; between two turns the legs recover.
    const before = this.load;
    const fill = (now: number, hold: { free: number; more: number }) => clamp(now + seconds * (goal > 0 ? (Math.max(0, push - hold.free) / hold.more) * this.cut : -1 / rest), 0, 1);
    const { relaxed = false } = this.tune;
    this.strain = fill(this.strain, relaxed ? RIDE.relaxed : { free, more });
    this.load = relaxed ? Math.min(RIDE.strain.warn, fill(this.load, { free, more })) : this.strain;
    this.spoiled = this.slip > 0 || (this.spoiled && this.strain > 0);
    // The bent skis push forward, the more the deeper they are, and spring back at the end.
    const { flat, deep, out } = RIDE.drive;
    // A turn that is as deep as it gets and goes on brings nothing more, or holding on would beat a tuck.
    const deeper = relaxed && this.load >= RIDE.strain.warn ? 0 : deep * this.load;
    this.drive = this.spoiled || this.air || input.brake ? 0 : this.cut * (flat + deeper) * seconds + Math.max(0, before - this.load) * out;
  }
  /** How much the edges slip under too much strain, 0 to 1: the last warning before a fall. */
  get slip(): number {
    return Math.max(0, (this.strain - RIDE.strain.warn) / (1 - RIDE.strain.warn));
  }

  /** Turning in the air, and sliding along rails. */
  private perform(input: Input, seconds: number): void {
    const kicker = this.world.kicker?.(this) ?? null;
    this.onRail = this.held = false;
    if (this.air) {
      if (this.stunt) {
        turnBody(this.stunt, -input.steer, input.flip ?? 0, input.grab ?? false, seconds);
        this.twist = this.stunt.spin;
      }
      return;
    }
    if (kicker?.rail) this.guide(kicker, input, seconds);
    if (!this.onRail) this.twist *= Math.exp(-seconds * 7);
  }

  /** Rails are narrow, so they pull in whoever comes straight at them, and hold them until the end. */
  private guide(kicker: Kicker, input: Input, seconds: number): void {
    const { dx, dz } = kicker;
    const [ahead, aside] = beside(kicker, this);
    const [rail] = [...RIDE.rails].sort((a, b) => Math.abs(aside - a.aside) - Math.abs(aside - b.aside));
    const off = rail.aside - aside;
    const along = this.vx * dx + this.vz * dz;
    const end = rail.shape[rail.shape.length - 1][0];
    if (ahead > end || along < 3 || along < this.speed * 0.8) return;
    this.onRail = ahead > rail.shape[1][0] - 0.5 && this.ramp > RIDE.step;
    if (!this.onRail && (Math.abs(off) > TRICKS.catch.aside || (ahead > rail.shape[0][0] - 1 && Math.abs(off) > rail.half))) return;
    // Someone who steers away wants to go around it.
    if (!this.onRail && Math.abs(input.steer) > 0.5) return;
    this.held = ahead > rail.shape[0][0] - 2;
    const pull = 1 - Math.exp(-seconds * (this.onRail ? 14 : 4.5));
    const [px, pz] = [this.x + dz * off * pull, this.z - dx * off * pull];
    if (!this.blocked(px, pz)) [this.x, this.z] = [px, pz];
    const want = Math.atan2(dx, dz);
    this.heading += Math.atan2(Math.sin(want - this.heading), Math.cos(want - this.heading)) * pull;
    const across = (this.vx * dz - this.vz * dx) * (1 - pull);
    [this.vx, this.vz] = [dx * along + dz * across, dz * along - dx * across];
    if (!this.onRail) return;
    this.edge = 0;
    const stunt = (this.stunt ??= newStunt());
    stunt.rail += along * seconds;
    this.twist += (-Math.sign(input.steer) * (Math.PI / 2) - this.twist) * (1 - Math.exp(-seconds * 12));
    if (Math.abs(this.twist) > 1) stunt.slid = true;
  }

  /** What stops someone at a spot: a thing, or the side of a jump that is too high to step onto. */
  private blocked(x: number, z: number): Obstacle | null {
    const { world } = this;
    const ground = world.terrain.height(x, z);
    const ramp = world.ramp({ x, z });
    const y = this.air ? this.y : ground + ramp;
    if (ramp - this.ramp > RIDE.step && this.y < ground + ramp - RIDE.step) {
      const d = 0.6;
      const [rx, rz] = [world.ramp({ x: x + d, z }) - world.ramp({ x: x - d, z }), world.ramp({ x, z: z + d }) - world.ramp({ x, z: z - d })];
      const steep = Math.hypot(rx, rz);
      return { x, z, r: 0, ...(steep > 0 ? { nx: -rx / steep, nz: -rz / steep } : {}) };
    }
    const hit = world.obstacle({ x, z, y });
    return hit?.person !== undefined && (this.safe > 0 || this.fallen > 0 || y > ground + 2.2) ? null : hit;
  }

  /** Where to go on after a fall: down the hill if nothing is in the way there. */
  private wayOut(gx: number, gz: number): number {
    const down = Math.hypot(gx, gz) > 0.02 ? Math.atan2(-gx, -gz) : this.heading;
    let [best, most] = [down, -Infinity];
    for (let i = 0; i < 24; i++) {
      const way = down + (i * Math.PI) / 12;
      let free = 0;
      while (free < 10 && !this.blocked(this.x + Math.sin(way) * (free + 0.4), this.z + Math.cos(way) * (free + 0.4))) free += 0.4;
      const good = free / 10 + Math.cos(way - down) * 0.6;
      if (good > most) [best, most] = [way, good];
    }
    return best;
  }

  /** Out of whatever is around them, by the shortest way. */
  private free(): void {
    if (!this.blocked(this.x, this.z)) return;
    for (let far = 0.15; far < 25; far *= 1.25) {
      for (let i = 0; i < 16; i++) {
        const [x, z] = [this.x + Math.sin((i * Math.PI) / 8) * far, this.z + Math.cos((i * Math.PI) / 8) * far];
        if (this.blocked(x, z)) continue;
        [this.x, this.z] = [x, z];
        return;
      }
    }
  }

  /** Against something: over it goes when it was fast, and along it when it only was a touch. */
  private bump(hit: Obstacle, seconds: number): void {
    const { speed } = this;
    if (!hit.soft) this.lost.touched = true;
    let [nx, nz] = [hit.nx ?? this.x - hit.x, hit.nz ?? this.z - hit.z];
    const long = Math.hypot(nx, nz);
    [nx, nz] = long > 1e-6 ? [nx / long, nz / long] : [-Math.sin(this.heading), -Math.cos(this.heading)];
    const into = -(this.vx * nx + this.vz * nz);
    // It came to them, or they came down in it.
    this.free();
    if (this.fallen > 0) {
      this.vx = this.vz = 0;
      return;
    }
    if (hit.soft ? false : hit.person !== undefined ? speed > RIDE.crash : into > (this.safe > 0 ? RIDE.crash * 2.5 : RIDE.crash)) {
      if (hit.person !== undefined) this.met = hit.person;
      this.tumble(0, hit.person === undefined ? 'thing' : 'person', Math.atan2(-nx, -nz));
      // Thrown back a little, which leaves room to get past it.
      [this.vx, this.vz] = [nx * RIDE.back, nz * RIDE.back];
      return;
    }
    if (hit.person !== undefined) this.safe = 0.8;
    if (into > 0) {
      this.vx += nx * into;
      this.vz += nz * into;
    }
    // The skis turn along it, so nobody gets stuck in front of a wall.
    const [hx, hz] = [Math.sin(this.heading), Math.cos(this.heading)];
    if (hx * nx + hz * nz < 0.1) {
      const side = hx * nz - hz * nx >= 0 ? 1 : -1;
      const want = Math.atan2(nz * side + nx * 0.2, -nx * side + nz * 0.2);
      const off = Math.atan2(Math.sin(want - this.heading), Math.cos(want - this.heading));
      this.heading += clamp(off, -5 * seconds, 5 * seconds);
    }
    // Along it, or as little away from it as there is room for.
    const pace = this.speed;
    const [tx, tz] = pace > 1e-6 ? [this.vx / pace, this.vz / pace] : [nx, nz];
    for (const turn of [0, 0.2, 0.5, 0.9, 1.4]) {
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      const [dx, dz] = [tx * c + nx * s, tz * c + nz * s];
      const [x, z] = [this.x + dx * pace * seconds, this.z + dz * pace * seconds];
      if (this.blocked(x, z)) continue;
      [this.x, this.z] = [x, z];
      [this.vx, this.vz] = [dx * pace * c, dz * pace * c];
      return;
    }
    this.vx = this.vz = 0;
  }

  private move(seconds: number, jump: boolean): void {
    const { world } = this;
    const { terrain } = world;
    const [x, z, was] = [this.x, this.z, this.ramp];
    const edge = 20;
    // Never so far at once that something thin could be skipped.
    const parts = Math.max(1, Math.ceil((this.speed * seconds) / RIDE.reach));
    for (let i = 0; i < parts; i++) {
      const [toX, toZ] = [clamp(this.x + (this.vx * seconds) / parts, edge, terrain.size - edge), clamp(this.z + (this.vz * seconds) / parts, edge, terrain.size - edge)];
      const hit = this.blocked(toX, toZ);
      if (hit) {
        this.bump(hit, seconds / parts);
        if (this.fallen > 0) break;
      } else [this.x, this.z] = [toX, toZ];
      this.ramp = world.ramp(this);
    }
    this.ramp = world.ramp(this);
    const level = terrain.height(this.x, this.z) + this.ramp;
    const before = this.y;
    const fell = was - this.ramp;
    if (this.air) {
      this.vy -= RIDE.gravity * (this.stunt ? TRICKS.float : 1) * seconds;
      this.y += this.vy * seconds;
      if (this.y <= level) {
        const rising = (level - this.ramp - terrain.height(x, z)) / seconds;
        const hard = rising - this.vy;
        const askew = this.speed > 6 && Math.cos(Math.atan2(this.vx, this.vz) - this.heading) < 0.35;
        this.air = false;
        this.y = level;
        this.vy = rising;
        this.thump = Math.max(this.thump, hard);
        const { stunt } = this;
        if (this.fallen <= 0 && (hard > RIDE.land || askew || (stunt && sloppiness(stunt) > 1))) this.tumble(0.6, 'landing');
        else if (stunt) this.settle(stunt);
      }
    } else {
      const rising = (level - before) / seconds;
      const thrown = this.vy - rising;
      // Over the edge of a jump or a rail the ground is suddenly gone, and the way up goes on through the air.
      if (fell > RIDE.step && this.fallen <= 0) {
        this.air = true;
        this.y = before;
        this.takeOff({ x, z });
      } else if (jump && this.fallen <= 0) {
        this.lift(rising + RIDE.jump);
        if (this.ramp > RIDE.step) this.takeOff(this);
      }
      else if (!this.held && thrown > RIDE.stick && this.speed > 9 && this.fallen <= 0) this.lift(rising + (thrown - RIDE.give) * 0.8);
      else {
        this.y = level;
        // Coming at a jump from the side is no way to be thrown into the sky.
        this.vy = Math.min(rising, this.speed * 0.6);
        // Down from a rail without a jump.
        if (this.stunt && !this.onRail && this.ramp < 0.05) this.settle(this.stunt);
      }
    }
    this.drop += Math.max(0, before - this.y);
  }

  /** Off a jump or a rail there are tricks. */
  private takeOff(from: Point): void {
    if (!this.world.kicker?.(from)) return;
    this.stunt ??= newStunt();
    // Whoever slides sideways turns back to the front from there.
    this.stunt.spin = Math.abs(this.twist) > 0.4 ? this.twist : 0;
    this.stunt.spinning = -Math.sign(this.stunt.spin);
  }

  /** Back on the snow, on their feet. */
  private settle(stunt: Stunt): void {
    this.landed = stunt;
    this.stunt = null;
    this.twist = Math.atan2(Math.sin(this.twist), Math.cos(this.twist));
  }

  private lift(up: number): void {
    this.air = true;
    this.vy = up;
  }

  private tumble(keep: number, reason: Ride['crash']['reason'], toward: number | null = null): void {
    this.crash = { reason, speed: this.speed, toward };
    this.next = this.stunt = this.landed = null;
    this.twist = this.strain = this.load = this.cut = 0;
    this.onRail = false;
    this.fallen = RIDE.fall;
    this.falls++;
    if (reason === 'thing') this.struggle();
    this.air = this.tucked = this.braking = false;
    this.y = this.world.terrain.height(this.x, this.z) + (this.ramp = this.world.ramp(this));
    this.vx *= keep;
    this.vz *= keep;
    this.free();
  }
}

/** Where a ride down a slope begins, and which way it looks. */
export const startOf = (slope: Pick<SlopeState, 'path' | 'length'>, blocked: (p: Point) => boolean = () => false): [Point, Point] => {
  // Clear of the lift station, unless the slope is very short.
  let at = Math.min(52, slope.length / 6);
  while (blocked(along(slope.path, at)) && at < slope.length / 2) at += 3;
  return [along(slope.path, at), along(slope.path, at + 25)];
};
/** Whether someone has come to the end of a slope. */
export const finished = (slope: SlopeState, p: Point): boolean => {
  const { at, away } = closest(slope.path, p);
  return at > slope.length - RIDE.finish && away < slope.width;
};
