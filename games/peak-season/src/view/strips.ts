import * as THREE from 'three';
import { along, type PathPoint } from '../sim/slope';
import type { Terrain } from '../sim/terrain';
import { SCALE } from './world';

/** One line of points running along a strip. */
export interface Rail {
  /** Meters to the side of the middle, which may change along the way. */
  offset: (at: number) => number;
  color: THREE.Color;
  opacity: number;
}

export interface StripOptions {
  rails: Rail[];
  /** Meters above the ground. */
  above: number;
  /** Meters over which both ends fade out. */
  fade?: number;
  /** The same for the far end only, if it differs. */
  fadeEnd?: number;
  /** Meters between two rows of points. */
  step?: number;
  /** Meters before and after each row that say which way it runs. */
  bend?: number;
  /** Meters of the strip one texture covers, across and along. */
  texture?: [number, number];
}

/** A band that follows the ground along a path, or all the way round a loop. */
export function strip(terrain: Terrain, path: PathPoint[], { rails, above, fade = 0, fadeEnd = fade, texture = [1, 1], step = 9, bend = 14 }: StripOptions): THREE.BufferGeometry {
  const length = path[path.length - 1].at;
  const rows = Math.max(2, Math.ceil(length / step) + 1);
  const n = rails.length;
  // A loop runs on through its start, so both ends of the strip meet there.
  const loop = length > 28 && Math.hypot(path[path.length - 1].x - path[0].x, path[path.length - 1].z - path[0].z) < 1;
  const reach = (at: number) => along(path, loop ? (at + length) % length : Math.min(length, Math.max(0, at)));
  const position: number[] = [];
  const color: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const before: [number, number][] = [];
  for (let row = 0; row < rows; row++) {
    const at = (length * row) / (rows - 1);
    const p = along(path, at);
    const [a, b] = [reach(at - bend), reach(at + bend)];
    const run = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const [sx, sz] = [-(b.z - a.z) / run, (b.x - a.x) / run];
    const end = Math.min(1, fade > 0 ? at / fade : 1, fadeEnd > 0 ? (length - at) / fadeEnd : 1);
    rails.forEach((rail, k) => {
      const offset = rail.offset(at);
      let [x, z] = [p.x + sx * offset, p.z + sz * offset];
      // In a bend tighter than the strip is wide, the inner side would run
      // backwards and fold over, so it waits at the corner instead.
      const last = before[k];
      if (last && (x - last[0]) * sz - (z - last[1]) * sx < 0) [x, z] = last;
      before[k] = [x, z];
      position.push(x * SCALE, (terrain.height(x, z) + above) * SCALE, z * SCALE);
      color.push(rail.color.r, rail.color.g, rail.color.b, rail.opacity * end);
      uv.push(offset / texture[0] + 0.5, at / texture[1]);
      if (row > 0 && k > 0) {
        const i = row * n + k;
        index.push(i - n - 1, i - n, i - 1, i - 1, i - n, i);
      }
    });
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 4));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  // Where the inner side of a bend is pinched together, the snow still faces up.
  const normal = geometry.attributes.normal;
  for (let i = 0; i < normal.count; i++) if (normal.getY(i) < 0.2) normal.setXYZ(i, 0, 1, 0);
  return geometry;
}

/** Settings that let a strip lie on the ground without flickering. */
export const onGround = {
  vertexColors: true,
  transparent: true,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -2,
  polygonOffsetUnits: -2,
} as const;
