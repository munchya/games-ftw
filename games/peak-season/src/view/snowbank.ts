import * as THREE from 'three';
import { ICE, type Meeting } from '../sim/nightlife';
import type { Point, Terrain } from '../sim/terrain';
import { painted, SCALE } from './world';

/** Meters from the edge of the ice to where its base ends and the snow begins. */
const EDGE = 0.9;
/** Steps from the ice down to the ground. */
const DOWN = 7;
/** Meters between two points along the edge. */
const ALONG = 1.6;
/** How far the snow reaches out for each meter it is high, at least, and at most. */
const WIDE = { each: 1.1, least: 0.8, most: 8 };

/** The way around the ice, with round corners farther out: where it begins and which way is out. */
function edge(): { x: number; z: number; outX: number; outZ: number }[] {
  const [w, d] = [ICE.x + EDGE, ICE.z + EDGE];
  const corners = [[w, -d], [w, d], [-w, d], [-w, -d]];
  return corners.flatMap(([x, z], i) => {
    const [toX, toZ] = corners[(i + 1) % 4];
    const long = Math.hypot(toX - x, toZ - z);
    const [alongX, alongZ] = [(toX - x) / long, (toZ - z) / long];
    const count = Math.round(long / ALONG);
    const side = Array.from({ length: count + 1 }, (_, k) => ({ x: x + (alongX * long * k) / count, z: z + (alongZ * long * k) / count, outX: alongZ, outZ: -alongX }));
    const start = Math.atan2(-alongX, alongZ);
    const corner = [1, 2, 3, 4].map(k => ({ x: toX, z: toZ, outX: Math.cos(start + (k * Math.PI) / 10), outZ: Math.sin(start + (k * Math.PI) / 10) }));
    return [...side, ...corner];
  });
}

/** The snow pushed up around the ice, from its edge at this height down to the ground. In meters, in rows around the ice. */
export function bankAround(terrain: Terrain, { at, turn }: Pick<Meeting, 'at' | 'turn'>, top: number): (Point & { y: number })[][] {
  const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
  const place = (x: number, z: number): Point => ({ x: at.x + x * cos + z * sin, z: at.z - x * sin + z * cos });
  const around = edge().map(({ x, z, outX, outZ }, i) => {
    const from = place(x, z);
    const high = Math.max(0, top - terrain.height(from.x, from.z));
    const wide = Math.min(WIDE.most, Math.max(WIDE.least, high * WIDE.each)) * (1 + Math.sin(i * 1.9) * 0.06);
    let last = top;
    return Array.from({ length: DOWN + 1 }, (_, k) => {
      const part = k / DOWN;
      const p = place(x + outX * wide * part, z + outZ * wide * part);
      const ground = terrain.height(p.x, p.z) - 0.15;
      // Round at the top, and running out at the bottom.
      const down = part * part * (3 - 2 * part);
      last = Math.min(last, Math.max(ground, top + (ground - top) * down));
      return { ...p, y: last };
    });
  });
  return Array.from({ length: DOWN + 1 }, (_, k) => around.map(line => line[k]));
}

/** The same as a model that stands where it belongs already. */
export function snowbank(terrain: Terrain, place: Pick<Meeting, 'at' | 'turn'>, top: number): THREE.BufferGeometry {
  const rows = bankAround(terrain, place, top);
  const count = rows[0].length;
  const index: number[] = [];
  for (let k = 0; k < DOWN; k++) {
    for (let i = 0; i < count; i++) {
      const [a, b] = [k * count + i, k * count + ((i + 1) % count)];
      index.push(a, b, a + count, b, b + count, a + count);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(rows.flat().flatMap(p => [p.x * SCALE, p.y * SCALE, p.z * SCALE]), 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return painted(geometry, 0xf3f7fc);
}
