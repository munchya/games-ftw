import * as THREE from 'three';
import { seeded } from '../../../shared/random';
import { BUILDINGS } from '../data/buildings';
import type { House, Land } from '../sim/land';
import { closest } from '../sim/network';
import type { Resort } from '../sim/resort';
import { distance, type Terrain } from '../sim/terrain';
import { grained } from './grain';
import { box, GLASS, merged, painted, SCALE, stillToy } from './world';

const WALLS = [0xf1e6d2, 0xe9d3b0, 0xd9b48a, 0xb98a5e, 0xf6f1e7, 0xe5c6b4, 0xcfd6d8, 0x9d6b45];
/** Houses larger than this many square meters get a flat roof. */
const LARGE = 520;
const FLOOR = 3.4;

/** One meter in each direction, stretched to the size of each house. */
const walls = (): THREE.BufferGeometry => {
  const body = new THREE.BoxGeometry(1, 1.3, 1).translate(0, 0.35, 0).toNonIndexed();
  body.deleteAttribute('uv');
  return body;
};
const windows = (): THREE.BufferGeometry =>
  merged(
    ...[0.32, 0.7].flatMap(y => [
      ...[-0.28, 0, 0.28].flatMap(x => [box(0.13, 0.16, 1.02, x, y, 0, GLASS)]),
      ...[-0.25, 0.25].map(z => box(1.02, 0.16, 0.13, 0, y, z, GLASS)),
    ]),
  );
/** A snowy gable along the longer side, half as high as it is wide. */
const gable = (): THREE.BufferGeometry => {
  const shape = new THREE.Shape([new THREE.Vector2(-0.58, 0), new THREE.Vector2(0.58, 0), new THREE.Vector2(0, 0.5)]);
  const snow = painted(new THREE.ExtrudeGeometry(shape, { depth: 1.14, bevelEnabled: false }).translate(0, 0, -0.57), 0xf3f7fc);
  return merged(snow, box(1.17, 0.07, 1.15, 0, -0.02, 0, 0x6f5140));
};
const slab = (): THREE.BufferGeometry => merged(box(1.04, 0.08, 1.04, 0, 0.02, 0, 0x8b8f98), box(0.98, 0.08, 0.98, 0, 0.06, 0, 0xf3f7fc));
const spire = (): THREE.BufferGeometry =>
  merged(box(0.07, 0.24, 0.07, 0, 0.12, 0, 0xf4efe4), painted(new THREE.ConeGeometry(0.058, 0.16, 4).rotateY(Math.PI / 4).translate(0, 0.32, 0), 0x4c5a68));

/** The real houses on the map. */
export class TownView {
  readonly group = new THREE.Group();
  private readonly houses: House[];
  private readonly parts: { mesh: THREE.InstancedMesh; which: number[]; matrices: THREE.Matrix4[] }[] = [];

  constructor(
    terrain: Terrain,
    land: Land,
  ) {
    this.houses = land.houses;
    const random = seeded(17);
    const place = this.houses.map(h => {
      const floors = h.floors || (h.w * h.d > LARGE ? 3 : h.w * h.d > 160 ? 2.6 : 2);
      const [c, s] = [Math.cos(h.turn), Math.sin(h.turn)];
      const corners = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([u, v]) => terrain.height(h.x + (c * u * h.w - s * v * h.d) / 2, h.z + (s * u * h.w + c * v * h.d) / 2));
      return { h, tall: floors * FLOOR * (h.church ? 1.5 : 1), up: Math.max(terrain.height(h.x, h.z), (Math.max(...corners) + Math.min(...corners)) / 2), hue: WALLS[Math.floor(random() * WALLS.length)] };
    });
    const all = this.houses.map((_, i) => i);
    const flat = (i: number) => !this.houses[i].church && this.houses[i].w * this.houses[i].d > LARGE;
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, which: number[], matrixOf: (i: number) => THREE.Matrix4) => {
      const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, which.length));
      mesh.count = which.length;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.parts.push({ mesh, which, matrices: which.map(matrixOf) });
      this.group.add(mesh);
      return mesh;
    };
    const pose = (i: number, above: number, x: number, y: number, z: number, extra = 0) => {
      const { h, up } = place[i];
      return new THREE.Matrix4()
        .makeRotationY(-h.turn + extra)
        .scale(new THREE.Vector3(x * SCALE, y * SCALE, z * SCALE))
        .setPosition(h.x * SCALE, (up + above) * SCALE, h.z * SCALE);
    };
    const bodies = add(walls(), grained(new THREE.MeshStandardMaterial({ roughness: 0.85 }), { name: 'walls', look: 'thing', still: true }), all, i => pose(i, 0, place[i].h.w, place[i].tall, place[i].h.d));
    place.forEach(({ hue, h }, i) => bodies.setColorAt(i, new THREE.Color(h.church ? 0xf7f3ea : hue)));
    add(windows(), stillToy, all, i => pose(i, 0, place[i].h.w, place[i].tall, place[i].h.d)).castShadow = false;
    add(gable(), stillToy, all.filter(i => !flat(i)), i => {
      const { h, tall } = place[i];
      const [across, long] = [Math.min(h.w, h.d), Math.max(h.w, h.d)];
      return pose(i, tall, across, Math.min(across, 16), long, h.w > h.d ? Math.PI / 2 : 0);
    });
    add(slab(), stillToy, all.filter(flat), i => pose(i, place[i].tall, place[i].h.w, 12, place[i].h.d));
    add(spire(), stillToy, all.filter(i => this.houses[i].church), i => pose(i, 0, 100, 100, 100));
  }

  /** Hides houses where an older resort has built, and those on the village square. */
  sync({ slopes, buildings, village }: Resort): void {
    const gone = this.houses.map(
      h =>
        distance(h, village) < 40 ||
        buildings.some(b => distance(b.at, h) < BUILDINGS[b.type].radius * 0.8 + 4) ||
        slopes.some(s => closest(s.path, h).away < s.width / 2),
    );
    const none = new THREE.Matrix4().makeScale(0, 0, 0);
    for (const { mesh, which, matrices } of this.parts) {
      which.forEach((i, k) => mesh.setMatrixAt(k, gone[i] ? none : matrices[k]));
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const { mesh } of this.parts) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    this.group.removeFromParent();
  }
}
