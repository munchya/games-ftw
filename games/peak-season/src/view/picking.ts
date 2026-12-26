import type { Point, Terrain } from '../sim/terrain';

interface Vec {
  x: number;
  y: number;
  z: number;
}

const STRIDE = 12;

/** Where a line of sight first meets the ground. Everything is in meters. */
export function hitGround(terrain: Terrain, from: Vec, direction: Vec, reach = 30_000): Point | null {
  const at = (d: number): Vec => ({ x: from.x + direction.x * d, y: from.y + direction.y * d, z: from.z + direction.z * d });
  const under = (p: Vec): boolean => terrain.inside(p) && p.y <= terrain.height(p.x, p.z);
  for (let d = 0; d < reach; d += STRIDE) {
    if (!under(at(d))) continue;
    let near = Math.max(0, d - STRIDE);
    let far = d;
    for (let i = 0; i < 12; i++) {
      const middle = (near + far) / 2;
      if (under(at(middle))) far = middle;
      else near = middle;
    }
    const { x, z } = at(far);
    return { x, z };
  }
  return null;
}
