import * as THREE from 'three';
import type { Obstacle } from '../sim/ride';
import type { Point, Terrain } from '../sim/terrain';
import { SCALE } from './world';

/** Meters: the side of a small square, and how many of them are worked out at once. */
const CELL = 0.25;
const SIDE = 96;
const TILE = CELL * SIDE;
/** Each square knows in which layers above the ground there is something, 32 of them. */
const LAYER = 0.25;
const HIGHEST = LAYER * 32;
/** Meters around the middle of a skier that need to be free, how tall they are, and what they just step over. */
const BODY = 0.34;
const TALL = 1.7;
const STEP = 0.25;
/** Meters around the skier in which moving things are looked at. */
const NEAR = 45;

interface Thing {
  geometry: THREE.BufferGeometry;
  matrix: THREE.Matrix4;
}
interface Mover {
  box: THREE.Box3;
  back: THREE.Matrix4;
  matrix: THREE.Matrix4;
  scale: number;
}

/** Things to pass through: snow on the ground, smoke, light, and whatever says so itself. */
const airy = ({ material }: THREE.Mesh): boolean => {
  const { polygonOffset, depthWrite } = Array.isArray(material) ? material[0] : material;
  return polygonOffset || !depthWrite;
};
const layers = (from: number, to: number): number => {
  let mask = 0;
  for (let i = Math.max(0, Math.floor(from / LAYER)); i < Math.min(32, Math.ceil(to / LAYER)); i++) mask |= 1 << i;
  return mask;
};

/** Makes something a thing to pass through (`soft`), or one that is looked at anew in every picture (`moving`). */
export const mark = <T extends THREE.Object3D>(thing: T, how: 'soft' | 'moving'): T => {
  thing.userData[how] = true;
  return thing;
};

/** Everything solid someone on skis can run into, taken from the models themselves, so it is exactly where it can be seen. */
export class Solids {
  /** Still things by the tiles they reach into. Null until somebody asks. */
  private things: Map<number, Thing[]> | null = null;
  private readonly tiles = new Map<number, Uint32Array | null>();
  private moving: THREE.Mesh[] = [];
  private near: Mover[] = [];

  constructor(
    private readonly terrain: Terrain,
    private readonly groups: () => THREE.Object3D[],
  ) {}

  /** Something was built, moved or removed. */
  forget(): void {
    this.things = null;
    this.tiles.clear();
    this.near = [];
  }

  private collect(): Map<number, Thing[]> {
    const things = new Map<number, Thing[]>();
    this.moving = [];
    const ball = new THREE.Sphere();
    const add = (geometry: THREE.BufferGeometry, matrix: THREE.Matrix4) => {
      ball.copy(geometry.boundingSphere!).applyMatrix4(matrix);
      const [x, z, r] = [ball.center.x, ball.center.z, ball.radius].map(v => v / SCALE);
      // Hidden things have no size.
      if (!(r > 0.01)) return;
      const thing = { geometry, matrix };
      for (let row = Math.floor((z - r) / TILE); row <= Math.floor((z + r) / TILE); row++) {
        for (let col = Math.floor((x - r) / TILE); col <= Math.floor((x + r) / TILE); col++) {
          const key = row * 100_000 + col;
          const list = things.get(key);
          if (list) list.push(thing);
          else things.set(key, [thing]);
        }
      }
    };
    const visit = (object: THREE.Object3D, moves: boolean) => {
      if (object.userData.soft) return;
      moves ||= object.userData.moving === true;
      if (!moves && !object.visible && !object.userData.solid) return;
      if (object instanceof THREE.Mesh && !airy(object)) {
        if (moves) this.moving.push(object);
        else {
          if (!object.geometry.boundingSphere) object.geometry.computeBoundingSphere();
          if (object instanceof THREE.InstancedMesh) {
            for (let i = 0; i < object.count; i++) {
              const matrix = new THREE.Matrix4();
              object.getMatrixAt(i, matrix);
              add(object.geometry, matrix.premultiply(object.matrixWorld));
            }
          } else add(object.geometry, object.matrixWorld.clone());
        }
      }
      for (const child of object.children) visit(child, moves);
    };
    for (const group of this.groups()) {
      group.updateWorldMatrix(true, true);
      visit(group, false);
    }
    return things;
  }

  private tile(col: number, row: number): Uint32Array | null {
    const key = row * 100_000 + col;
    const known = this.tiles.get(key);
    if (known !== undefined) return known;
    this.things ??= this.collect();
    const things = this.things.get(key);
    const cells = things ? new Uint32Array(SIDE * SIDE) : null;
    if (cells) for (const thing of things!) this.fill(cells, thing, col * TILE, row * TILE);
    this.tiles.set(key, cells);
    return cells;
  }

  /** Puts small dots all over each triangle, and marks the squares they fall into. */
  private fill(cells: Uint32Array, { geometry, matrix }: Thing, left: number, top: number): void {
    const { terrain } = this;
    const position = geometry.getAttribute('position');
    const { index } = geometry;
    const spots = new Float32Array(position.count * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) v.fromBufferAttribute(position, i).applyMatrix4(matrix).divideScalar(SCALE).toArray(spots, i * 3);
    const corners = index ? index.count : position.count;
    for (let i = 0; i < corners; i += 3) {
      const [a, b, c] = [0, 1, 2].map(k => (index ? index.getX(i + k) : i + k) * 3);
      const [ax, ay, az] = [spots[a], spots[a + 1], spots[a + 2]];
      const [bx, by, bz] = [spots[b] - ax, spots[b + 1] - ay, spots[b + 2] - az];
      const [cx, cy, cz] = [spots[c] - ax, spots[c + 1] - ay, spots[c + 2] - az];
      if (ax + Math.max(0, bx, cx) < left || ax + Math.min(0, bx, cx) > left + TILE || az + Math.max(0, bz, cz) < top || az + Math.min(0, bz, cz) > top + TILE) continue;
      const steps = Math.max(1, Math.ceil(Math.max(Math.hypot(bx, by, bz), Math.hypot(cx, cy, cz), Math.hypot(bx - cx, by - cy, bz - cz)) / (CELL * 0.8)));
      for (let u = 0; u <= steps; u++) {
        for (let w = 0; w <= steps - u; w++) {
          const [f, g] = [u / steps, w / steps];
          const [x, z] = [ax + bx * f + cx * g, az + bz * f + cz * g];
          const [k, n] = [Math.floor((x - left) / CELL), Math.floor((z - top) / CELL)];
          if (k < 0 || n < 0 || k >= SIDE || n >= SIDE) continue;
          const high = ay + by * f + cy * g - terrain.height(x, z);
          if (high >= 0 && high < HIGHEST) cells[n * SIDE + k] |= 1 << Math.floor(high / LAYER);
        }
      }
    }
    this.stuff(cells, spots, geometry, matrix.determinant() < 0 ? -1 : 1, left, top);
  }

  /** Fills the inside of a thing, too: nobody can be in a wall, or in the base of a lift station. */
  private stuff(cells: Uint32Array, spots: Float32Array, { index }: THREE.BufferGeometry, side: number, left: number, top: number): void {
    // Seen from above, every square knows where a line straight down goes into the thing (1) and out of it (-1).
    const ways = new Map<number, [high: number, into: number][]>();
    // A little off the middle, so that lines don't run along the edges of things.
    const [offX, offZ] = [0.5137, 0.4871];
    const corners = index ? index.count : spots.length / 3;
    for (let i = 0; i < corners; i += 3) {
      const [a, b, c] = [0, 1, 2].map(k => (index ? index.getX(i + k) : i + k) * 3);
      const [ax, az, bx, bz, cx, cz] = [spots[a], spots[a + 2], spots[b], spots[b + 2], spots[c], spots[c + 2]];
      const area = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
      if (Math.abs(area) < 1e-7) continue;
      const [fromK, toK] = [Math.max(0, Math.ceil((Math.min(ax, bx, cx) - left) / CELL - offX)), Math.min(SIDE - 1, Math.floor((Math.max(ax, bx, cx) - left) / CELL - offX))];
      const [fromN, toN] = [Math.max(0, Math.ceil((Math.min(az, bz, cz) - top) / CELL - offZ)), Math.min(SIDE - 1, Math.floor((Math.max(az, bz, cz) - top) / CELL - offZ))];
      for (let n = fromN; n <= toN; n++) {
        for (let k = fromK; k <= toK; k++) {
          const [x, z] = [left + (k + offX) * CELL - ax, top + (n + offZ) * CELL - az];
          const f = (z * (cx - ax) - x * (cz - az)) / area;
          const g = ((bz - az) * x - (bx - ax) * z) / area;
          if (f < 0 || g < 0 || f + g > 1) continue;
          const key = n * SIDE + k;
          const way: [number, number] = [spots[a + 1] + (spots[b + 1] - spots[a + 1]) * f + (spots[c + 1] - spots[a + 1]) * g, area > 0 ? side : -side];
          const list = ways.get(key);
          if (list) list.push(way);
          else ways.set(key, [way]);
        }
      }
    }
    for (const [key, list] of ways) {
      // Whatever has no bottom has no inside.
      if (list.reduce((sum, [, into]) => sum + into, 0) !== 0) continue;
      list.sort((a, b) => b[0] - a[0]);
      const ground = this.terrain.height(left + ((key % SIDE) + offX) * CELL, top + (Math.floor(key / SIDE) + offZ) * CELL);
      let deep = 0;
      for (let i = 0; i < list.length - 1; i++) {
        deep += list[i][1];
        if (deep > 0) cells[key] |= layers(list[i + 1][0] - ground, list[i][0] - ground);
      }
    }
  }

  private filled(k: number, n: number, mask: number): boolean {
    const [col, row] = [Math.floor(k / SIDE), Math.floor(n / SIDE)];
    const cells = this.tile(col, row);
    return cells !== null && (cells[(n - row * SIDE) * SIDE + k - col * SIDE] & mask) !== 0;
  }

  /** Finds the cars, machines and people around a spot. Call once for each picture. */
  look(at: Point): void {
    this.things ??= this.collect();
    this.near = [];
    const matrix = new THREE.Matrix4();
    for (const mesh of this.moving) {
      let shown: THREE.Object3D | null = mesh;
      while (shown?.visible) shown = shown.parent;
      if (shown) continue;
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const box = mesh.geometry.boundingBox!;
      if (!(mesh instanceof THREE.InstancedMesh)) mesh.updateWorldMatrix(true, false);
      const many = mesh instanceof THREE.InstancedMesh ? mesh.count : 1;
      for (let i = 0; i < many; i++) {
        if (mesh instanceof THREE.InstancedMesh) mesh.getMatrixAt(i, matrix);
        else matrix.copy(mesh.matrixWorld);
        const e = matrix.elements;
        if (Math.hypot(e[12] / SCALE - at.x, e[14] / SCALE - at.z) > NEAR) continue;
        const scale = Math.hypot(e[0], e[1], e[2]);
        if (scale > 1e-5) this.near.push({ box, matrix: matrix.clone(), back: matrix.clone().invert(), scale: scale / SCALE });
      }
    }
  }

  /** What someone at a spot would run into. `y` is the height of their skis above the sea, or on the ground if left out. */
  hit({ x, z, y }: Point & { y?: number }): Obstacle | null {
    const ground = this.terrain.height(x, z);
    const above = y === undefined ? 0 : Math.max(0, y - ground);
    return this.still(x, z, above) ?? this.passing(x, z, ground + above);
  }

  private still(x: number, z: number, above: number): Obstacle | null {
    if (above + STEP >= HIGHEST) return null;
    const mask = layers(above + STEP, above + TALL);
    const [k, n] = [Math.floor(x / CELL), Math.floor(z / CELL)];
    const away = (dk: number, dn: number) => [(k + dk + 0.5) * CELL - x, (n + dn + 0.5) * CELL - z];
    let hit = false;
    for (let dn = -2; dn <= 2 && !hit; dn++) for (let dk = -2; dk <= 2 && !hit; dk++) hit = Math.hypot(...away(dk, dn)) < BODY && this.filled(k + dk, n + dn, mask);
    if (!hit) return null;
    // The way out is away from everything close.
    let [nx, nz] = [0, 0];
    for (let dn = -4; dn <= 4; dn++) {
      for (let dk = -4; dk <= 4; dk++) {
        if (!this.filled(k + dk, n + dn, mask)) continue;
        const [ox, oz] = away(dk, dn);
        const far = Math.max(0.1, Math.hypot(ox, oz));
        nx -= ox / far ** 3;
        nz -= oz / far ** 3;
      }
    }
    const long = Math.hypot(nx, nz);
    return { x, z, r: BODY, ...(long > 0.01 ? { nx: nx / long, nz: nz / long } : {}) };
  }

  private passing(x: number, z: number, y: number): Obstacle | null {
    const p = new THREE.Vector3();
    for (const { box, back, matrix, scale } of this.near) {
      // At half their height, or as much of it as reaches the thing.
      p.set(x, y + TALL / 2, z).multiplyScalar(SCALE).applyMatrix4(back);
      const [room, tall] = [BODY / scale, TALL / 2 / scale];
      if (p.y + tall < box.min.y || p.y - tall > box.max.y) continue;
      const deep = [p.x - box.min.x, box.max.x - p.x, p.z - box.min.z, box.max.z - p.z].map(d => d + room);
      const least = Math.min(...deep);
      if (least < 0) continue;
      const side = deep.indexOf(least);
      p.set(side === 0 ? -1 : side === 1 ? 1 : 0, 0, side === 2 ? -1 : side === 3 ? 1 : 0).transformDirection(matrix);
      const long = Math.hypot(p.x, p.z) || 1;
      return { x, z, r: BODY, nx: p.x / long, nz: p.z / long };
    }
    return null;
  }
}
