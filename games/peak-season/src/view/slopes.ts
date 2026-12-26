import * as THREE from 'three';
import { SLOPE_WIDTH, type SlopeColor } from '../data/slopes';
import type { SlopeState } from '../sim/resort';
import { along, type PathPoint } from '../sim/slope';
import type { Point, Terrain } from '../sim/terrain';
import { dispose, FORBIDDEN, SCALE, SLOPE_COLORS } from './world';

const material = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.85,
  polygonOffset: true,
  polygonOffsetFactor: -2,
  polygonOffsetUnits: -2,
});
const PISTE = new THREE.Color(0xffffff);
const EDGE = 4.5;
/** Meters above the ground, so the snow never pokes through. */
const LIFTED = 1.6;

/** A groomed strip that follows the ground, with colored edges. */
export function slopeMesh(terrain: Terrain, path: PathPoint[], colorAt: (i: number) => SlopeColor | null): THREE.Mesh {
  const half = SLOPE_WIDTH / 2;
  const across = [-half, -half + EDGE, -half + EDGE, -4.5, 4.5, half - EDGE, half - EDGE, half];
  const length = path[path.length - 1].at;
  const rows = Math.max(2, Math.ceil(length / 9) + 1);
  const position: number[] = [];
  const color: number[] = [];
  const index: number[] = [];
  const edge = new THREE.Color();
  const middle = new THREE.Color();
  for (let row = 0; row < rows; row++) {
    const at = (length * row) / (rows - 1);
    const p = along(path, at);
    const [a, b] = [along(path, Math.max(0, at - 12)), along(path, Math.min(length, at + 12))];
    const run = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const [sx, sz] = [-(b.z - a.z) / run, (b.x - a.x) / run];
    const name = colorAt(Math.min(path.length - 1, Math.round(at / path[1].at)));
    edge.set(name ? SLOPE_COLORS[name] : FORBIDDEN);
    middle.copy(PISTE).lerp(edge, 0.2);
    across.forEach((offset, k) => {
      const [x, z] = [p.x + sx * offset, p.z + sz * offset];
      position.push(x * SCALE, (terrain.height(x, z) + LIFTED) * SCALE, z * SCALE);
      const tone = k < 2 || k > 5 ? edge : middle;
      color.push(tone.r, tone.g, tone.b);
      if (row > 0 && k > 0 && k !== 2 && k !== 6) {
        const i = row * across.length + k;
        const n = across.length;
        index.push(i - n - 1, i - n, i - 1, i - 1, i - n, i);
      }
    });
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
}

/** A line on the ground around a spot. */
export function ringOnGround(terrain: Terrain, center: Point, radius: number, hex: number): THREE.LineLoop {
  const points = Array.from({ length: 72 }, (_, i) => {
    const [x, z] = [center.x + Math.cos((i / 36) * Math.PI) * radius, center.z + Math.sin((i / 36) * Math.PI) * radius];
    return new THREE.Vector3(x * SCALE, (terrain.height(x, z) + 5) * SCALE, z * SCALE);
  });
  return new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color: hex, depthTest: false }));
}

export class SlopeViews {
  readonly group = new THREE.Group();
  private readonly meshes = new Map<number, THREE.Mesh>();

  constructor(private readonly terrain: Terrain) {}

  sync(slopes: readonly SlopeState[]): void {
    for (const [id, mesh] of this.meshes) {
      if (slopes.some(s => s.id === id)) continue;
      dispose(mesh);
      this.meshes.delete(id);
    }
    for (const slope of slopes) {
      if (this.meshes.has(slope.id)) continue;
      const mesh = slopeMesh(this.terrain, slope.path, () => slope.color);
      this.meshes.set(slope.id, mesh);
      this.group.add(mesh);
    }
  }
}
