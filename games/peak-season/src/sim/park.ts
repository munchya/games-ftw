import { RIDE } from '../data/ride';
import type { Kicker } from './ride';
import { along, type PathPoint } from './slope';
import { distance, type Terrain } from './terrain';

/** Meters between two jumps or rails of a snow park, and where the first one stands. */
export const PARK = { first: 70, gap: 95 };
/** Where the features of a park are, in meters from its top. Every third is a rail. */
export const parkSpots = (length: number): number[] => Array.from({ length: Math.max(0, Math.floor((length - PARK.first - 60) / PARK.gap) + 1) }, (_, i) => PARK.first + i * PARK.gap);

const known = new WeakMap<PathPoint[], Kicker[]>();
/** The jumps and rails of a park, in the order of `parkSpots`. The snow of a jump evens out a slope that falls away to one side. */
export function parkThings(path: PathPoint[], terrain: Terrain): Kicker[] {
  let things = known.get(path);
  if (!things) {
    things = parkSpots(path[path.length - 1].at).map((at, i) => {
      const [p, a, b] = [along(path, at), along(path, at - 10), along(path, at + 10)];
      const run = distance(a, b) || 1;
      const [dx, dz] = [(b.x - a.x) / run, (b.z - a.z) / run];
      const rail = i % 3 === 2;
      const [half, lip] = [RIDE.jumpWidth / 2, RIDE.jumpShape[RIDE.jumpShape.length - 1][0]];
      const side = (s: number) => terrain.height(p.x + dx * lip + dz * half * s, p.z + dz * lip - dx * half * s);
      const falls = (side(-1) - side(1)) / (half * 2);
      return { x: p.x, z: p.z, dx, dz, rail, tilt: rail ? 0 : Math.max(-RIDE.jumpLevel, Math.min(RIDE.jumpLevel, falls)) };
    });
    known.set(path, things);
  }
  return things;
}
