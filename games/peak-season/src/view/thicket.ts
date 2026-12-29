import * as THREE from 'three';
import type { Land } from '../sim/land';
import type { Point, Terrain } from '../sim/terrain';
import { bone, merged, SCALE } from './world';

/** A slim fir with many layers of drooping branches, for looking at it from close by. */
export function spruce(tiers: number, branches: number): THREE.BufferGeometry {
  const trunk = bone([0, -0.02, 0], [0, 0.3, 0], 0.0085, 0.003, 0x4a3527, tiers > 7 ? 7 : 4);
  const [deep, green, tip, snow] = [0x12352a, 0x235743, 0x3f7a58, 0xf2f7fd].map(c => new THREE.Color(c));
  const position: number[] = [];
  const normal: number[] = [];
  const color: number[] = [];
  const tone = new THREE.Color();
  const face = new THREE.Vector3();
  const [ab, ac] = [new THREE.Vector3(), new THREE.Vector3()];
  type Corner = { p: THREE.Vector3; c: THREE.Color };
  const triangle = (...corners: Corner[]) => {
    const [a, b, c] = corners.map(k => k.p);
    face.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a)).normalize();
    for (const { p, c: shade } of corners) {
      position.push(p.x, p.y, p.z);
      // Rounded light: as if the whole tree was one soft cone.
      const n = new THREE.Vector3(p.x, 0, p.z).normalize().multiplyScalar(0.75).add(new THREE.Vector3(0, 0.5, 0)).addScaledVector(face, 0.55).normalize();
      normal.push(n.x, n.y, n.z);
      color.push(shade.r, shade.g, shade.b);
    }
  };
  for (let tier = 0; tier < tiers; tier++) {
    const f = tier / tiers;
    const low = 0.035 + f * 0.355;
    const reach = 0.082 * (1 - f) ** 0.85 + 0.009;
    const tall = (0.385 / tiers) * 1.9;
    const turn = tier * 2.4;
    const ring = Array.from({ length: branches }, (_, i) => {
      const odd = Math.sin(i * 12.9898 + tier * 78.233) * 43758.5453;
      const own = odd - Math.floor(odd);
      const angle = turn + (i / branches) * Math.PI * 2 + (own - 0.5) * 0.25;
      const out = reach * (0.8 + own * 0.42);
      const at = (r: number, a: number, y: number) => new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
      const half = Math.PI / branches;
      const white = own > 0.34;
      const top = { p: at(reach * 0.1, angle, low + tall), c: tone.copy(deep).lerp(green, 0.6).clone() };
      const middle = { p: at(out * 0.62, angle, low + tall * 0.42), c: (white ? tone.copy(snow) : tone.copy(green).lerp(tip, own)).clone() };
      const end = { p: at(out, angle, low - 0.007 - own * 0.008), c: (white ? tone.copy(snow).lerp(tip, 0.35) : tone.copy(tip)).clone() };
      const gap = { p: at(out * 0.5, angle + half, low + tall * 0.22), c: tone.copy(deep).lerp(green, 0.35).clone() };
      return { top, middle, end, gap };
    });
    ring.forEach((here, i) => {
      const next = ring[(i + 1) % branches];
      triangle(here.top, here.gap, here.middle);
      triangle(here.top, next.top, here.gap);
      triangle(next.top, next.middle, here.gap);
      triangle(here.middle, here.gap, here.end);
      triangle(next.middle, next.end, here.gap);
    });
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  return merged(trunk, geometry);
}

/** Several firs as one, for the forest farther away. */
export function clump(): THREE.BufferGeometry {
  return merged(...[[0, 0, 1], [0.3, 0.16, 0.8], [-0.22, 0.27, 0.9], [-0.1, -0.32, 0.7]].map(([x, z, s]) => spruce(3, 5).scale(s, s, s).translate(x, -0.03, z)));
}

/** Meters between trees of the thicket, how far around the skier it is planted, and within which its trees have every branch. */
const GAP = 12.5;
const REACH = 260;
const FINE = 75;
/** Meters to move before it is planted again. */
const AGAIN = 9;
const MOST = 1800;
/** Meters around a trunk in which nobody gets through. */
export const TRUNK = 1.15;

export interface Stem extends Point {
  size: number;
  turn: number;
}

/** From above, a few large trees make a forest. Someone skiing next to it needs many more of them. */
export class Thicket {
  readonly group = new THREE.Group();
  private readonly known = new Map<number, Stem | null>();
  private readonly fine: THREE.InstancedMesh;
  private readonly rest: THREE.InstancedMesh;
  private at: Point | null = null;

  constructor(
    private readonly terrain: Terrain,
    private readonly land: Land,
    material: THREE.Material,
    private readonly free: (p: Point) => boolean,
    detailed: THREE.BufferGeometry,
    simple: THREE.BufferGeometry,
  ) {
    [this.fine, this.rest] = [detailed, simple].map(shape => {
      const mesh = new THREE.InstancedMesh(shape, material, MOST);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.setColorAt(0, new THREE.Color(1, 1, 1));
      this.group.add(mesh);
      return mesh;
    });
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
    const stem = grows ? { ...p, size: (chance(4) < 0.2 ? 0.14 + chance(5) * 0.12 : 0.3 + chance(5) * 0.24) * (kind === 'scrub' ? 0.6 : 1), turn: chance(6) * 6.28 } : null;
    this.known.set(key, stem);
    return stem;
  }

  show(on: boolean): void {
    this.group.visible = on;
    this.at = null;
    if (!on) this.known.clear();
  }

  /** Something was built or cleared. */
  replant(): void {
    this.at = null;
  }

  /** `others` are large trees close by, which also get every branch. */
  update(at: Point, others: (at: Point, reach: number) => Stem[]): void {
    if (this.at && Math.hypot(at.x - this.at.x, at.z - this.at.z) < AGAIN) return;
    this.at = { x: at.x, z: at.z };
    const { fine, rest, terrain } = this;
    [fine.count, rest.count] = [0, 0];
    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const shade = new THREE.Color();
    const plant = ({ x, z, size, turn: angle }: Stem, away: number) => {
      const mesh = away < FINE ? fine : rest;
      if (mesh.count >= MOST) return;
      const i = mesh.count++;
      const wide = size * (0.9 + Math.sin(angle * 7) * 0.14);
      mesh.setMatrixAt(i, matrix.compose(new THREE.Vector3(x * SCALE, terrain.height(x, z) * SCALE, z * SCALE), turn.setFromAxisAngle(up, angle), new THREE.Vector3(wide, size, wide)));
      mesh.setColorAt(i, shade.setHSL(0.2 + Math.sin(angle * 3) * 0.1, 0.16, 0.86 + Math.sin(angle * 5) * 0.1));
    };
    const [col, row, reach] = [Math.floor(at.x / GAP), Math.floor(at.z / GAP), Math.ceil(REACH / GAP)];
    for (let dz = -reach; dz <= reach; dz++) {
      for (let dx = -reach; dx <= reach; dx++) {
        const stem = this.stem(col + dx, row + dz);
        if (!stem || !this.free(stem)) continue;
        const away = Math.hypot(stem.x - at.x, stem.z - at.z);
        if (away < REACH) plant(stem, away);
      }
    }
    for (const stem of others(at, REACH)) plant(stem, Math.hypot(stem.x - at.x, stem.z - at.z));
    for (const mesh of [fine, rest]) {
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
        if (stem && stem.size > 0.27 && Math.hypot(stem.x - p.x, stem.z - p.z) < TRUNK && this.free(stem)) return { x: stem.x, z: stem.z, r: TRUNK + 0.2 };
      }
    }
    return null;
  }

  dispose(): void {
    this.fine.dispose();
    this.rest.dispose();
  }
}
