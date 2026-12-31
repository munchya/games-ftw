import * as THREE from 'three';
import type { Land } from '../sim/land';
import type { Point, Terrain } from '../sim/terrain';
import { SCALE } from './world';

/** Meters between trees of the thicket, how far around the skier it is planted, and within which its trees have every branch. */
const GAP = 12.5;
const REACH = 260;
const FINE = 55;
/** Beyond this they are pictures of trees. */
const PLAIN = 125;
/** Meters to move before it is planted again. */
const AGAIN = 9;
const MOST = 1800;
/** Trees up to this size just bend. */
const YOUNG = 0.27;
/** Meters around a trunk in which nobody gets through. */
export const TRUNK = 1.15;

export interface Stem extends Point {
  size: number;
  turn: number;
  /** Which of the forest's sorts it is, from 0 to 1. */
  luck: number;
}

/** One sort of tree, as it looks from close by and farther away, and how much of the forest it makes. `far` is its picture, and `shade` the shape that casts the shadow of that. */
export interface Sort {
  fine: THREE.BufferGeometry;
  rest: THREE.BufferGeometry;
  far: THREE.BufferGeometry;
  shade: THREE.BufferGeometry;
  part: number;
}

/** From above, a few large trees make a forest. Someone skiing next to it needs many more of them. */
export class Thicket {
  readonly group = new THREE.Group();
  private readonly known = new Map<number, Stem | null>();
  private readonly young = new Map<number, Stem | null>();
  private readonly sorts: { fine: THREE.InstancedMesh; rest: THREE.InstancedMesh; far: THREE.InstancedMesh; shade: THREE.InstancedMesh; until: number }[];
  private at: Point | null = null;

  constructor(
    private readonly terrain: Terrain,
    private readonly land: Land,
    material: THREE.Material,
    pictures: THREE.Material,
    private readonly free: (p: Point) => boolean,
    sorts: Sort[],
  ) {
    const mesh = (shape: THREE.BufferGeometry, flat = false) => {
      const mesh = new THREE.InstancedMesh(shape, flat ? pictures : material, MOST);
      mesh.castShadow = mesh.receiveShadow = !flat;
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.setColorAt(0, new THREE.Color(1, 1, 1));
      this.group.add(mesh);
      return mesh;
    };
    /** Only its shadow is seen. */
    const unseen = (mesh: THREE.InstancedMesh) => {
      let count = 0;
      mesh.onBeforeRender = () => {
        count = mesh.count;
        mesh.count = 0;
      };
      mesh.onAfterRender = () => void (mesh.count = count);
      return mesh;
    };
    let until = 0;
    this.sorts = sorts.map(({ fine, rest, far, shade, part }) => ({ fine: mesh(fine), rest: mesh(rest), far: mesh(far, true), shade: unseen(mesh(shade)), until: (until += part) }));
    this.group.visible = false;
  }

  /** The tree in one square, always the same one. */
  private stem(col: number, row: number): Stem | null {
    const key = row * 10_000 + col;
    const known = this.known.get(key);
    if (known !== undefined) return known;
    const chance = (n: number) => {
      const v = Math.sin(col * 127.1 + row * 311.7 + n * 74.7) * 43758.5453;
      return v - Math.floor(v);
    };
    const p = { x: (col + 0.15 + chance(1) * 0.7) * GAP, z: (row + 0.15 + chance(2) * 0.7) * GAP };
    const { terrain, land } = this;
    const kind = terrain.inside(p, 30) ? land.at(p) : 'open';
    const often = kind === 'forest' || kind === 'wild' ? 0.72 : kind === 'scrub' ? 0.16 : 0;
    const grows = chance(3) < often && !land.houseNear(p, 9) && !land.roadNear(p, 8) && !land.streamNear(p, 5);
    // Some are young.
    const stem = grows ? { ...p, size: (chance(4) < 0.2 ? 0.14 + chance(5) * 0.12 : 0.3 + chance(5) * 0.24) * (kind === 'scrub' ? 0.6 : 1), turn: chance(6) * 6.28, luck: chance(7) } : null;
    this.known.set(key, stem);
    return stem;
  }

  /** Between the old trees young ones grow. They bend, so nobody runs into them, and only the eye finds the forest thicker. */
  private sapling(col: number, row: number): Stem | null {
    const key = row * 10_000 + col;
    const known = this.young.get(key);
    if (known !== undefined) return known;
    const chance = (n: number) => {
      const v = Math.sin(col * 91.7 + row * 251.3 + n * 53.9) * 24634.6345;
      return v - Math.floor(v);
    };
    const p = { x: (col + 0.65 + chance(1) * 0.7) * GAP, z: (row + 0.65 + chance(2) * 0.7) * GAP };
    const { terrain, land } = this;
    const kind = terrain.inside(p, 30) ? land.at(p) : 'open';
    const grows = (kind === 'forest' || kind === 'wild') && chance(3) < 0.62 && !land.houseNear(p, 9) && !land.roadNear(p, 8) && !land.streamNear(p, 5);
    const stem = grows ? { ...p, size: 0.13 + chance(4) * (YOUNG - 0.14), turn: chance(5) * 6.28, luck: chance(6) } : null;
    this.young.set(key, stem);
    return stem;
  }

  show(on: boolean): void {
    this.group.visible = on;
    this.at = null;
    if (on) return;
    this.known.clear();
    this.young.clear();
  }

  /** Something was built or cleared. */
  replant(): void {
    this.at = null;
  }

  /** `others` are large trees close by, which also get every branch. */
  update(at: Point, others: (at: Point, reach: number) => Stem[]): void {
    if (this.at && Math.hypot(at.x - this.at.x, at.z - this.at.z) < AGAIN) return;
    this.at = { x: at.x, z: at.z };
    const { sorts, terrain } = this;
    for (const { fine, rest, far, shade } of sorts) fine.count = rest.count = far.count = shade.count = 0;
    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const tone = new THREE.Color();
    const plant = ({ x, z, size, turn: angle, luck }: Stem, away: number) => {
      const sort = sorts.find(s => luck < s.until) ?? sorts[0];
      const wide = size * (0.9 + Math.sin(angle * 7) * 0.14);
      for (const mesh of away < FINE ? [sort.fine] : away < PLAIN ? [sort.rest] : [sort.far, sort.shade]) {
        if (mesh.count >= MOST) return;
        const i = mesh.count++;
        mesh.setMatrixAt(i, matrix.compose(new THREE.Vector3(x * SCALE, terrain.height(x, z) * SCALE, z * SCALE), turn.setFromAxisAngle(up, angle), new THREE.Vector3(wide, size, wide)));
        mesh.setColorAt(i, tone.setHSL(0.2 + Math.sin(angle * 3) * 0.1, 0.16, 0.86 + Math.sin(angle * 5) * 0.1));
      }
    };
    const [col, row, reach] = [Math.floor(at.x / GAP), Math.floor(at.z / GAP), Math.ceil(REACH / GAP)];
    for (let dz = -reach; dz <= reach; dz++) {
      for (let dx = -reach; dx <= reach; dx++) {
        for (const stem of [this.stem(col + dx, row + dz), this.sapling(col + dx, row + dz)]) {
          if (!stem) continue;
          const away = Math.hypot(stem.x - at.x, stem.z - at.z);
          if (away < REACH && this.free(stem)) plant(stem, away);
        }
      }
    }
    for (const stem of others(at, REACH)) plant(stem, Math.hypot(stem.x - at.x, stem.z - at.z));
    for (const mesh of sorts.flatMap(s => [s.fine, s.rest, s.far, s.shade])) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    }
  }

  /** A trunk someone would run into. */
  hit(p: Point): (Point & { r: number }) | null {
    if (!this.group.visible) return null;
    const [col, row] = [Math.floor(p.x / GAP), Math.floor(p.z / GAP)];
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const stem = this.stem(col + dx, row + dz);
        // Young trees just bend.
        if (stem && stem.size > YOUNG && Math.hypot(stem.x - p.x, stem.z - p.z) < TRUNK && this.free(stem)) return { x: stem.x, z: stem.z, r: TRUNK + 0.2 };
      }
    }
    return null;
  }

  dispose(): void {
    for (const { fine, rest, far, shade } of this.sorts) {
      fine.dispose();
      rest.dispose();
      far.dispose();
      shade.dispose();
    }
  }
}
