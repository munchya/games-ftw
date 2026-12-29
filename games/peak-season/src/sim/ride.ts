import { BUILDINGS } from '../data/buildings';
import { RIDE, SURFACES } from '../data/ride';
import { closest } from './network';
import type { Resort, SlopeState } from './resort';
import { along } from './slope';
import type { Point, Terrain } from './terrain';

/** What the player does. `steer` goes from -1 (left) to 1 (right). */
export interface Input {
  steer: number;
  tuck: boolean;
  brake: boolean;
  jump: boolean;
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
  /** Which guest it is. */
  person?: number;
}

/** A jump, and the unit vector toward its edge. */
export interface Kicker extends Point {
  dx: number;
  dz: number;
}

export interface RideWorld {
  terrain: Terrain;
  surface(p: Point): Surface;
  obstacle(p: Point): Obstacle | null;
  /** Meters that a jump of a snow park rises above the ground here. */
  ramp(p: Point): number;
}

const mix = (a: number, b: number, f: number): number => a + (b - a) * f;
const clamp = (v: number, low: number, high: number): number => Math.min(high, Math.max(low, v));

/** How high a jump is at a spot. */
export function rampAt({ x, z, dx, dz }: Kicker, p: Point): number {
  const shape = RIDE.jumpShape;
  const [ahead, aside] = [(p.x - x) * dx + (p.z - z) * dz, (p.x - x) * dz - (p.z - z) * dx];
  if (Math.abs(aside) > RIDE.jumpWidth / 2) return 0;
  const i = shape.findIndex(([at], k) => k > 0 && ahead <= at && ahead >= shape[k - 1][0]);
  if (i < 0) return 0;
  const [[a, low], [b, high]] = [shape[i - 1], shape[i]];
  return mix(low, high, (ahead - a) / (b - a));
}

/** The resort as someone on skis meets it. `natural` finds trees and rocks. */
export function rideWorld(resort: Resort, natural: (p: Point) => Obstacle | null, kickers: Kicker[] = []): RideWorld {
  const { terrain, land } = resort;
  return {
    terrain,
    surface(p) {
      let [onSlope, wear] = [0, 0];
      for (const slope of resort.slopes) {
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
    obstacle(p) {
      const found = natural(p);
      if (found) return found;
      const house = land?.houseNear(p, 1);
      if (house) return { x: house.x, z: house.z, r: Math.hypot(house.w, house.d) / 2 + 1 };
      const building = resort.buildings.find(b => Math.hypot(b.at.x - p.x, b.at.z - p.z) < BUILDINGS[b.type].radius * 0.7);
      return building ? { ...building.at, r: BUILDINGS[building.type].radius * 0.7 + 1 } : null;
    },
    ramp: p => kickers.reduce((high, k) => Math.max(high, rampAt(k, p)), 0),
  };
}

/** How a pair of skis differs from the usual ones. */
export interface Tune {
  turn: number;
  drag: number;
  edging: number;
}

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
  air = false;
  /** Seconds until back on the feet. */
  fallen = 0;
  falls = 0;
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
  /** Where someone who hit something slides to, clear of it, and which way they get up. */
  private clear: (Point & { heading: number | null }) | null = null;
  /** Right after a start only the poles give speed. */
  gentle = false;
  /** Pushing with both poles: 0 is arms in front, 1 is all the way back. Null while nobody pushes. */
  stroke: number | null = null;
  /** The hardest landing since somebody last asked, for sounds and spray. */
  thump = 0;
  /** The guest they ran into last, until somebody has asked. */
  met: number | null = null;

  constructor(
    private readonly world: RideWorld,
    start: Point,
    toward: Point,
    private readonly tune: Tune = { turn: 1, drag: 1, edging: 1 },
  ) {
    [this.x, this.z] = [start.x, start.z];
    this.ramp = world.ramp(start);
    this.y = world.terrain.height(start.x, start.z) + this.ramp;
    this.heading = Math.atan2(toward.x - start.x, toward.z - start.z);
    this.ground = world.surface(start);
    this.push();
  }

  /** Off they go. */
  push(): void {
    [this.vx, this.vz] = [Math.sin(this.heading) * RIDE.start, Math.cos(this.heading) * RIDE.start];
  }
  /** Waiting for the start of a race. */
  halt(): void {
    this.vx = this.vz = 0;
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

  step(input: Input, seconds: number): void {
    const { world } = this;
    this.safe = Math.max(0, this.safe - seconds);
    this.time += seconds;
    const [gx, gz] = this.slant();
    if (this.fallen > 0) {
      this.fallen -= seconds;
      const slow = Math.exp(-seconds * 2.6);
      this.vx *= slow;
      this.vz *= slow;
      this.edge *= slow;
      this.skid = this.speed * 0.5;
      this.move(seconds, false);
      if (this.clear) {
        const near = 1 - Math.exp(-seconds * 3.2);
        this.x += (this.clear.x - this.x) * near;
        this.z += (this.clear.z - this.z) * near;
        this.y = world.terrain.height(this.x, this.z);
      }
      if (this.fallen <= 0) {
        this.fallen = this.vx = this.vz = this.skid = 0;
        this.safe = RIDE.safe;
        if (this.clear?.heading != null) this.heading = this.clear.heading;
        else if (Math.hypot(gx, gz) > 0.02) this.heading = Math.atan2(-gx, -gz);
        this.clear = null;
      }
      return;
    }
    const speed = this.speed;
    this.edge += (clamp(input.steer, -1, 1) - this.edge) * (1 - Math.exp(-seconds / (RIDE.edging * this.tune.edging)));
    this.tucked = input.tuck && !input.brake && speed > RIDE.push.until;
    this.braking = input.brake && !this.air && speed > 0.5;
    const quick = mix(RIDE.turn.slow, RIDE.turn.fast, clamp(speed / 30, 0, 1)) * this.tune.turn * (this.air ? 0.5 : this.tucked ? 0.7 : 1);
    this.heading -= this.edge * quick * seconds;

    if (!this.air) {
      const surface = (this.ground = world.surface(this));
      // Gravity pulls down the fall line.
      const steep = 1 + gx * gx + gz * gz;
      this.vx -= (RIDE.gravity * gx * seconds) / steep;
      this.vz -= (RIDE.gravity * gz * seconds) / steep;
      // Skis run along their length; the edges hold against everything sideways.
      const [fx, fz] = [Math.sin(this.heading), Math.cos(this.heading)];
      let ahead = this.vx * fx + this.vz * fz;
      let aside = this.vx * fz - this.vz * fx;
      const held = aside * Math.exp(-surface.grip * seconds);
      ahead += (Math.hypot(ahead, aside - held) - Math.abs(ahead)) * RIDE.carve * (ahead < 0 ? -1 : 1);
      aside = held;
      this.skid = Math.abs(aside);
      const against = surface.friction * RIDE.gravity + (this.tucked ? RIDE.drag.tuck : RIDE.drag.up) * this.tune.drag * ahead * ahead + (input.brake ? RIDE.brake : 0);
      ahead = Math.sign(ahead) * Math.max(0, Math.abs(ahead) - against * seconds);
      // Pushing gets everyone over flat parts.
      if (!input.brake && ahead < (input.tuck ? RIDE.push.faster : RIDE.push.until)) ahead += (this.gentle ? RIDE.push.gentle : RIDE.push.force) * seconds;
      this.vx = fx * ahead + fz * aside;
      this.vz = fz * ahead - fx * aside;
    } else this.skid = 0;
    this.top = Math.max(this.top, this.speed);
    this.move(seconds, input.jump);
  }

  private move(seconds: number, jump: boolean): void {
    const { world } = this;
    const { terrain } = world;
    const [x, z] = [this.x, this.z];
    const edge = 20;
    this.x = clamp(x + this.vx * seconds, edge, terrain.size - edge);
    this.z = clamp(z + this.vz * seconds, edge, terrain.size - edge);
    const hit = this.fallen > 0 || this.safe > 0 || this.y > terrain.height(x, z) + 9 ? null : world.obstacle(this);
    if (hit) {
      if (hit.person !== undefined && this.speed > RIDE.crash) this.met = hit.person;
      // Back to where it was free.
      const away = Math.hypot(x - hit.x, z - hit.z) || 1;
      if (away < hit.r) [this.x, this.z] = [hit.x + ((x - hit.x) / away) * hit.r, hit.z + ((z - hit.z) / away) * hit.r];
      else [this.x, this.z] = [x, z];
      if (this.speed > RIDE.crash) {
        const { speed } = this;
        const [fx, fz] = [this.vx / speed, this.vz / speed];
        // Past it on the side they came by.
        const side = (hit.x - this.x) * fz - (hit.z - this.z) * fx > 0 ? -1 : 1;
        this.tumble(0);
        this.clear =
          hit.r < 9
            ? { x: hit.x + fz * side * (hit.r + 3), z: hit.z - fx * side * (hit.r + 3), heading: null }
            : { x: this.x - fx * 4, z: this.z - fz * 4, heading: Math.atan2(fz * side, -fx * side) };
      }
      else {
        // Slowly past it.
        this.vx *= 0.5;
        this.vz *= 0.5;
        this.safe = 0.8;
      }
    }
    this.ramp = world.ramp(this);
    const level = terrain.height(this.x, this.z) + this.ramp;
    const before = this.y;
    if (this.air) {
      this.vy -= RIDE.gravity * seconds;
      this.y += this.vy * seconds;
      if (this.y <= level) {
        const rising = (level - this.ramp - terrain.height(x, z)) / seconds;
        const hard = rising - this.vy;
        const askew = this.speed > 6 && Math.cos(Math.atan2(this.vx, this.vz) - this.heading) < 0.35;
        this.air = false;
        this.y = level;
        this.vy = rising;
        this.thump = Math.max(this.thump, hard);
        if (this.fallen <= 0 && (hard > RIDE.land || askew)) this.tumble(0.6);
      }
    } else {
      const rising = (level - before) / seconds;
      const thrown = this.vy - rising;
      // Over the edge of a jump the ground is suddenly gone, and the way up goes on through the air.
      if (before - level > 1.5 && this.fallen <= 0) {
        this.air = true;
        this.y = before;
      } else if (jump && this.fallen <= 0) this.lift(rising + RIDE.jump);
      else if (thrown > RIDE.stick && this.speed > 9 && this.fallen <= 0) this.lift(rising + (thrown - RIDE.stick) * 0.8);
      else {
        this.y = level;
        // Coming at a jump from the side is no way to be thrown into the sky.
        this.vy = Math.min(rising, this.speed * 0.6);
      }
    }
    this.drop += Math.max(0, before - this.y);
  }

  private lift(up: number): void {
    this.air = true;
    this.vy = up;
    this.y += 0.05;
  }

  private tumble(keep: number): void {
    this.fallen = RIDE.fall;
    this.falls++;
    this.air = this.tucked = this.braking = false;
    this.y = this.world.terrain.height(this.x, this.z);
    this.vx *= keep;
    this.vz *= keep;
  }
}

/** Where a ride down a slope begins, and which way it looks. */
export const startOf = (slope: Pick<SlopeState, 'path' | 'length'>): [Point, Point] => {
  // Clear of the lift station, unless the slope is very short.
  const at = Math.min(52, slope.length / 6);
  return [along(slope.path, at), along(slope.path, at + 25)];
};
/** Whether someone has come to the end of a slope. */
export const finished = (slope: SlopeState, p: Point): boolean => {
  const { at, away } = closest(slope.path, p);
  return at > slope.length - 18 && away < slope.width;
};
