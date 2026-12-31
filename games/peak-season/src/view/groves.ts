import * as THREE from 'three';
import { seeded } from '../../../shared/random';
import type { Point, Terrain } from '../sim/terrain';
import { grove, thickWoods, type Tree } from './trees';
import { SCALE } from './world';

/** Meters between two groves, how far their trees reach, and how many there are in one. */
const GAP = 27;
const WIDE = 13;
const MANY = 6;
/** Meters past the edge of the map that still have woods. */
const PAST = 900;
/** Meters along one block of woods, and units to its middle within which its trees have branches. */
const BLOCK = 640;
const BRANCHES = 6.5;

const material = thickWoods();

interface Place extends Point {
  turn: number;
  kind: number;
  alone?: boolean;
}

/**
 * All woods of a mountain as someone skiing sees them from far away. Trees next to them are planted one by one; these are
 * groves of the simplest trees, so that the slopes across the valley are really covered.
 */
export class Groves {
  readonly group = new THREE.Group();
  /** Worked out for the first ride. */
  private spots: Place[] | null = null;
  private blocks: { mesh: THREE.InstancedMesh; middle: THREE.Vector3; fine: THREE.BufferGeometry; plain: THREE.BufferGeometry }[] = [];
  private readonly shapes = new Map<string, THREE.BufferGeometry>();

  constructor(
    private readonly terrain: Terrain,
    private readonly forests: readonly { kind: Tree; part: number }[],
    /** How thick the forest is at a spot, 0 to 1. */
    private readonly thick: (p: Point) => number,
    private readonly land: (x: number, z: number) => number,
  ) {}

  private find(): Place[] {
    const random = seeded(63);
    const whole: Place[] = [];
    for (let z = -PAST; z < this.terrain.size + PAST; z += GAP) {
      for (let x = -PAST; x < this.terrain.size + PAST; x += GAP) {
        const p = { x: x + (random() - 0.5) * GAP * 0.7, z: z + (random() - 0.5) * GAP * 0.7, turn: random() * 6.28, kind: 0 };
        let luck = random();
        while (p.kind < this.forests.length - 1 && luck > this.forests[p.kind].part) luck -= this.forests[p.kind++].part;
        const thick = this.thick(p);
        // Where there are only a few, they stand alone.
        if (thick > 0.5) whole.push(p);
        else if (random() < thick * 2) whole.push({ ...p, alone: true });
      }
    }
    return whole;
  }

  /** `cleared` is where people took the trees away. */
  plant(on: boolean, cleared: (p: Point) => boolean): void {
    this.clear();
    if (!on) return;
    const whole = (this.spots ??= this.find());
    const { terrain, land, forests } = this;
    const height = (x: number, z: number) => (terrain.inside({ x, z }) ? terrain.height(x, z) : land(x, z));
    /** By block, kind, and how many trees are in one copy. */
    const blocks = new Map<string, { all: THREE.Matrix4[]; kind: Tree; many: number }>();
    const put = (kind: Tree, many: number, { x, z }: Point, turn: number, size: number) => {
      const matrix = new THREE.Matrix4().makeRotationY(turn).scale(new THREE.Vector3(size, size, size));
      // The ground under a grove is steep, and each of its trees stands on it.
      const [east, south] = [(height(x + WIDE, z) - height(x - WIDE, z)) / (2 * WIDE), (height(x, z + WIDE) - height(x, z - WIDE)) / (2 * WIDE)];
      const { elements: e } = matrix;
      e[1] += e[0] * east + e[2] * south;
      e[9] += e[8] * east + e[10] * south;
      const key = `${Math.floor(x / BLOCK)} ${Math.floor(z / BLOCK)} ${kind} ${many}`;
      let block = blocks.get(key);
      if (!block) blocks.set(key, (block = { all: [], kind, many }));
      block.all.push(matrix.setPosition(x * SCALE, height(x, z) * SCALE - 0.004, z * SCALE));
    };
    for (const spot of whole) {
      if (spot.alone) {
        if (!cleared(spot)) put(forests[spot.kind].kind, 1, spot, spot.turn, 0.8 + ((spot.turn * 7) % 1) * 0.3);
        continue;
      }
      const around = [0, 1, 2, 3, 4].map(k => ({ x: spot.x + Math.cos(spot.turn + k * 1.2566) * WIDE * 0.85, z: spot.z + Math.sin(spot.turn + k * 1.2566) * WIDE * 0.85 }));
      const free = around.filter(p => !cleared(p));
      if (free.length === around.length && !cleared(spot)) put(forests[spot.kind].kind, MANY, spot, spot.turn, 0.9 + ((spot.turn * 7) % 1) * 0.3);
      // Next to a slope only some of them are left.
      else for (const p of free) put(forests[spot.kind].kind, 1, p, spot.turn + p.x, 0.85 + ((p.x * 0.37) % 1) * 0.4);
    }
    const shade = new THREE.Color();
    for (const { all, kind, many } of blocks.values()) {
      const [fine, plain] = [this.shape(kind, many, 4), this.shape(kind, many, 1)];
      const mesh = new THREE.InstancedMesh(plain, material, all.length);
      all.forEach((matrix, i) => {
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, shade.setHSL(0.25 + Math.sin(i * 3.1) * 0.1, 0.14, 0.86 + Math.sin(i * 5.3) * 0.12));
      });
      mesh.computeBoundingSphere();
      // Blocks are small enough to be left out as a whole.
      mesh.userData.whole = true;
      this.blocks.push({ mesh, middle: mesh.boundingSphere!.center, fine, plain });
      this.group.add(mesh);
    }
  }

  private shape(kind: Tree, many: number, tiers: number): THREE.BufferGeometry {
    const key = `${kind} ${many} ${tiers}`;
    return this.shapes.get(key) ?? this.shapes.set(key, grove(kind, many, tiers)).get(key)!;
  }

  /** Branches only where they can be seen. */
  showDetail(camera: THREE.Vector3): void {
    for (const { mesh, middle, fine, plain } of this.blocks) mesh.geometry = camera.distanceTo(middle) < BRANCHES ? fine : plain;
  }

  private clear(): void {
    for (const { mesh } of this.blocks) {
      mesh.removeFromParent();
      mesh.dispose();
    }
    this.blocks = [];
  }

  dispose(): void {
    this.clear();
    for (const shape of this.shapes.values()) shape.dispose();
  }
}
