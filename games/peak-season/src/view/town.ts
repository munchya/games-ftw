import * as THREE from 'three';
import { seeded } from '../../../shared/random';
import { goneFrom } from '../sim/layout';
import type { House, Land } from '../sim/land';
import type { Resort } from '../sim/resort';
import { type Terrain } from '../sim/terrain';
import { puffs } from './air';
import { grained } from './grain';
import { sight } from './sight';
import { surfaced } from './surfaces';
import { box, GLASS, merged, painted, SCALE, stillToy } from './world';

const WALLS = [0xf1e6d2, 0xe9d3b0, 0xf4ead8, 0xdcc3a0, 0xf6f1e7, 0xe5c6b4, 0xcfd6d8, 0xf0dcae];
const WOODS = [0x8a5a34, 0x6f452a, 0xa36d3f, 0x7c5a44, 0x5a3b28];
const [WHITE, STONE, TIMBER, SNOW, PANE] = [0xf7f3ea, 0x8d8a86, 0x6f4a30, 0xf3f7fc, 0x6d89a6];
const SHUTTERS = [0x2f6b4c, 0x8f3a2e, 0x3f5f86, 0x7a5233];
/** Houses larger than this many square meters get a flat roof. */
const LARGE = 520;
const FLOOR = 3.4;
/** Houses near the middle of the view whose chimneys smoke, and puffs for each. */
const SMOKING = 34;
const PUFFS = 7;

type Geometry = THREE.BufferGeometry;

/**
 * Three sizes of houses, as long as x and as deep as z. The shapes below are one unit in each direction and get stretched,
 * so everything on the walls is measured for a house of this many meters.
 */
const SIZES = [
  { long: 11, deep: 8, tall: 7, columns: 2, side: 2, rows: 2 },
  { long: 17, deep: 12, tall: 8.5, columns: 4, side: 2, rows: 2 },
  { long: 34, deep: 22, tall: 10.5, columns: 7, side: 4, rows: 3 },
];
type Size = (typeof SIZES)[number];

const walls = (): Geometry => {
  const body = new THREE.BoxGeometry(1, 1.3, 1).translate(0, 0.35, 0).toNonIndexed();
  body.deleteAttribute('uv');
  return body;
};

/** Windows with frames and shutters on all sides, some of them lit at night, doors, and the stone the house stands on. */
function openings({ long, deep, tall, columns, side, rows }: Size, look: number): Geometry {
  const random = seeded(40 + look);
  const parts: Geometry[] = [box(1.012, 0.38, 1.016, 0, -0.12, 0, STONE)];
  /** The same flat piece on two walls facing away from each other, `out` meters from them. */
  const pair = (front: boolean, at: number, y: number, w: number, h: number, out: number, hexes: [number, number], aside = 0) => {
    const [across, away] = front ? [long, deep] : [deep, long];
    hexes.forEach((hex, back) => {
      const piece = new THREE.PlaneGeometry(w / across, h / tall).translate(at + aside / across, y, 0.5 + out / away);
      parts.push(painted(piece.rotateY((front ? 0 : Math.PI / 2) + back * Math.PI), hex));
    });
  };
  const glass = () => (random() < 0.62 ? GLASS : PANE);
  const shutter = SHUTTERS[look % SHUTTERS.length];
  for (let row = 0; row < rows; row++) {
    const y = (row + 0.52) / rows;
    for (const [front, count] of [[true, columns], [false, side]] as const) {
      for (let i = 0; i < count; i++) {
        const at = (i + 0.5) / count - 0.5;
        if (row === 0 && front && i === 0 && rows === 2) {
          // The front door, a bit lower, with a light above it.
          pair(front, at, 1.15 / tall, 1.5, 2.3, 0.2, [TIMBER, TIMBER]);
          pair(front, at, 2.75 / tall, 0.7, 0.35, 0.22, [GLASS, GLASS]);
          continue;
        }
        if (rows === 2) pair(front, at, y, 2.5, 1.4, 0.12, [shutter, shutter]);
        pair(front, at, y, 1.5, 1.6, 0.2, [WHITE, WHITE]);
        // Two wings in a frame, above a sill with snow on it.
        const panes: [number, number] = [glass(), glass()];
        for (const wing of [-0.32, 0.32]) pair(front, at, y, 0.56, 1.24, 0.28, panes, wing);
        pair(front, at, y - 0.86 / tall, 1.7, 0.16, 0.3, [SNOW, SNOW]);
      }
    }
  }
  return merged(...parts);
}

/** A roof along x: wooden gables, boards that reach over the walls, and thick snow on top. */
const roof = (): Geometry => {
  const slice = (points: [number, number][], depth: number, hex: number) =>
    painted(new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), { depth, bevelEnabled: false }).translate(0, 0, -depth / 2).rotateY(Math.PI / 2), hex);
  const band = (low: number, high: number, out: number): [number, number][] => [[-out, 0.5 - out + low], [0, 0.5 + low], [out, 0.5 - out + low], [out, 0.5 - out + high], [0, 0.5 + high], [-out, 0.5 - out + high]];
  return merged(slice([[-0.5, 0], [0.5, 0], [0, 0.5]], 1, 0x8a6242), slice(band(0, 0.05, 0.63), 1.15, TIMBER), slice(band(0.05, 0.17, 0.61), 1.13, SNOW));
};
const slab = (): Geometry =>
  merged(box(1.03, 0.1, 1.04, 0, 0.03, 0, 0x8b8f98), box(0.98, 0.1, 0.98, 0, 0.07, 0, SNOW), box(0.12, 0.26, 0.16, 0.24, 0.14, 0.14, 0x9ba1ab), box(0.13, 0.05, 0.17, 0.24, 0.29, 0.14, SNOW), box(0.07, 0.18, 0.1, -0.26, 0.14, -0.2, 0x9ba1ab));
const spire = (): Geometry =>
  merged(box(0.07, 0.24, 0.07, 0, 0.12, 0, 0xf4efe4), painted(new THREE.ConeGeometry(0.058, 0.16, 4).rotateY(Math.PI / 4).translate(0, 0.32, 0), 0x4c5a68), box(0.022, 0.034, 0.074, 0, 0.19, 0, 0x4a3a2c), box(0.074, 0.034, 0.022, 0, 0.19, 0, 0x4a3a2c));
/** Both in meters. */
const chimney = (): Geometry => merged(box(1.1, 3.4, 1.1, 0, 0.6, 0, 0xa06a55), box(1.4, 0.3, 1.4, 0, 2.3, 0, STONE), box(1.1, 0.3, 1.1, 0, 2.55, 0, SNOW));
const BALCONY = 8;
const balcony = (): Geometry =>
  merged(
    box(BALCONY, 0.25, 1.5, 0, 0, 0.75, TIMBER), box(BALCONY, 0.16, 0.18, 0, 1.15, 1.45, 0xb07a48), box(BALCONY - 0.4, 0.14, 0.5, 0, 1.28, 1.45, SNOW),
    ...Array.from({ length: 9 }, (_, i) => box(0.42, 0.95, 0.1, -BALCONY / 2 + 0.45 + (i * (BALCONY - 0.9)) / 8, 0.6, 1.45, i % 2 ? 0x9a683c : 0xb07a48)),
    ...[-1, 1].flatMap(x => [box(0.1, 0.95, 1.4, (x * (BALCONY - 0.1)) / 2, 0.6, 0.72, 0x9a683c), box(0.2, 0.9, 0.9, x * (BALCONY / 2 - 0.6), -0.45, 0.45, TIMBER)]),
  );

/** The real houses on the map. */
export class TownView {
  readonly group = new THREE.Group();
  private readonly houses: House[];
  private readonly parts: { mesh: THREE.InstancedMesh; which: number[]; matrices: THREE.Matrix4[]; colors: THREE.Color[] }[] = [];
  /** How high each house stands, in meters, and whether it is drawn now. */
  private readonly heights: number[];
  private shown: boolean[] = [];
  /** The tops of the chimneys, by house, and whether that house is gone. */
  private readonly tops = new Map<number, THREE.Vector3>();
  private gone: boolean[] = [];
  private smoking: THREE.Vector3[] = [];
  private looked = -Infinity;
  private readonly smoke = puffs(0.038, 0xc6ceda, 0.42, SMOKING * PUFFS);

  constructor(
    terrain: Terrain,
    land: Land,
  ) {
    this.houses = land.houses;
    const random = seeded(17);
    const place = this.houses.map(h => {
      const area = h.w * h.d;
      const floors = h.floors || (area > LARGE ? 3 : area > 160 ? 2.6 : 2);
      const [c, s] = [Math.cos(h.turn), Math.sin(h.turn)];
      const corners = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([u, v]) => terrain.height(h.x + (c * u * h.w - s * v * h.d) / 2, h.z + (s * u * h.w + c * v * h.d) / 2));
      const pick = <T,>(list: readonly T[]): T => list[Math.floor(random() * list.length)];
      const [long, deep] = [Math.max(h.w, h.d), Math.min(h.w, h.d)];
      return {
        h, long, deep, floors,
        turn: -h.turn + (h.d > h.w ? Math.PI / 2 : 0),
        tall: floors * FLOOR * (h.church ? 1.5 : 1),
        up: Math.max(terrain.height(h.x, h.z), (Math.max(...corners) + Math.min(...corners)) / 2),
        hue: pick(WALLS), wood: pick(WOODS), look: Math.floor(random() * 4),
        size: area > LARGE ? 2 : long > 14 ? 1 : 0,
        // Wood upstairs, plaster below, as in the Alps. Some are all wood.
        boards: random(), balcony: random(), smokes: random(),
      };
    });
    this.heights = place.map(({ up }) => up);
    const all = this.houses.map((_, i) => i);
    const flat = (i: number) => !this.houses[i].church && this.houses[i].w * this.houses[i].d > LARGE;
    const add = (geometry: Geometry, material: THREE.Material, which: number[], matrixOf: (i: number) => THREE.Matrix4, colorOf?: (i: number) => THREE.Color) => {
      const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, which.length));
      mesh.count = which.length;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.parts.push({ mesh, which, matrices: which.map(matrixOf), colors: colorOf ? which.map(colorOf) : [] });
      this.group.add(mesh);
      return mesh;
    };
    /** Stretched to so many meters, and moved along the house and to its front. */
    const pose = (i: number, above: number, x: number, y: number, z: number, along = 0, front = 0) => {
      const { h, up, turn } = place[i];
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      return new THREE.Matrix4()
        .makeRotationY(turn)
        .scale(new THREE.Vector3(x * SCALE, y * SCALE, z * SCALE))
        .setPosition((h.x + c * along + s * front) * SCALE, (up + above) * SCALE, (h.z - s * along + c * front) * SCALE);
    };
    const wall = (name: string) => grained(surfaced(new THREE.MeshStandardMaterial({ roughness: 0.85 })), { name, look: 'thing', still: true });
    const paint = wall('walls');
    add(walls(), paint, all, i => pose(i, 0, place[i].long, place[i].tall, place[i].deep), i => {
      const { hue, wood, boards, h } = place[i];
      return new THREE.Color(h.church ? WHITE : boards > 0.86 && !flat(i) ? wood : hue);
    });
    const upstairs = all.filter(i => !flat(i) && !this.houses[i].church && place[i].boards < 0.55);
    const half = new THREE.BoxGeometry(1, 0.5, 1).translate(0, 0.75, 0).toNonIndexed();
    half.deleteAttribute('uv');
    add(half, paint, upstairs, i => pose(i, 0, place[i].long + 0.14, place[i].tall, place[i].deep + 0.14), i => new THREE.Color(place[i].wood));
    SIZES.forEach((size, s) => {
      for (let look = 0; look < 4; look++) {
        const which = all.filter(i => place[i].size === s && place[i].look === look);
        if (which.length) add(openings(size, look), stillToy, which, i => pose(i, 0, place[i].long, place[i].tall, place[i].deep)).castShadow = false;
      }
    });
    const rise = (i: number) => Math.min(place[i].deep, 18) * 0.84;
    add(roof(), stillToy, all.filter(i => !flat(i)), i => pose(i, place[i].tall, place[i].long, rise(i), place[i].deep));
    add(slab(), stillToy, all.filter(flat), i => pose(i, place[i].tall, place[i].long, 12, place[i].deep));
    add(spire(), stillToy, all.filter(i => this.houses[i].church), i => pose(i, 0, 100, 100, 100));
    const warm = all.filter(i => !flat(i) && !this.houses[i].church && this.houses[i].w * this.houses[i].d > 55);
    const stack = (i: number) => pose(i, place[i].tall + rise(i) * 0.3, 1, 1, 1, place[i].long * 0.22, -place[i].deep * 0.14);
    add(chimney(), stillToy, warm, stack);
    for (const i of warm) if (place[i].smokes < 0.7) this.tops.set(i, new THREE.Vector3(0, 2.8, 0).applyMatrix4(stack(i)));
    // Balconies look over the valley side, one for each floor above the ground.
    const seats = all.filter(i => !this.houses[i].church && place[i].balcony < (flat(i) ? 0.8 : 0.6) && place[i].long > 8);
    const rows = Math.max(1, ...seats.map(i => Math.min(4, Math.floor(place[i].floors) - 1)));
    for (let row = 1; row <= rows; row++) {
      const which = seats.filter(i => row === 1 || row <= Math.floor(place[i].floors) - 1);
      add(balcony(), stillToy, which, i => pose(i, (place[i].tall / Math.max(2, Math.floor(place[i].floors))) * row + 0.1, (place[i].long * 0.74) / BALCONY, 1, 1, 0, place[i].deep / 2)).castShadow = false;
    }
    this.smoke.count = 0;
    this.group.add(this.smoke);
  }

  /** Hides houses where an older resort has built, and those on the village square and the road. */
  sync(resort: Resort): void {
    this.gone = this.houses.map(goneFrom(resort));
    this.cull(true);
    this.looked = -Infinity;
  }

  /** Leaves out the houses outside the picture, or puts all of them back. */
  cull(all = false): void {
    let changed = false;
    this.houses.forEach(({ x, z }, i) => {
      const shows = !this.gone[i] && (all || sight.has(x, this.heights[i], z));
      if (shows === this.shown[i]) return;
      this.shown[i] = shows;
      changed = true;
    });
    if (!changed) return;
    for (const { mesh, which, matrices, colors } of this.parts) {
      let count = 0;
      which.forEach((i, k) => {
        if (!this.shown[i]) return;
        mesh.setMatrixAt(count, matrices[k]);
        if (colors.length) mesh.setColorAt(count, colors[k]);
        count++;
      });
      mesh.count = count;
      mesh.visible = count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  /** Smoke from the chimneys around the middle of the view. */
  update(time: number, middle: THREE.Vector3, far: number, wind: number): void {
    this.smoke.visible = far < 26;
    if (!this.smoke.visible) return;
    if (Math.abs(time - this.looked) > 0.6) {
      this.looked = time;
      this.smoking = [...this.tops].filter(([i]) => !this.gone[i]).map(([, at]) => ({ at, away: at.distanceToSquared(middle) })).sort((a, b) => a.away - b.away).slice(0, SMOKING).map(o => o.at);
    }
    const matrix = new THREE.Matrix4();
    this.smoke.count = this.smoking.length * PUFFS;
    this.smoking.forEach(({ x, y, z }, i) => {
      for (let k = 0; k < PUFFS; k++) {
        // Tied to the place, so it stays the same when another chimney joins.
        const age = (time * 0.2 + k / PUFFS + x * 3.7 + z * 1.9) % 1;
        const s = Math.sin(age * Math.PI) * (0.4 + age);
        matrix.makeScale(s, s, s).setPosition(x + age * age * (0.08 + Math.min(1, wind) * 0.2), y + age * 0.22, z + age * 0.05);
        this.smoke.setMatrixAt(i * PUFFS + k, matrix);
      }
    });
    this.smoke.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const { mesh } of this.parts) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    this.smoke.geometry.dispose();
    this.smoke.dispose();
    this.group.removeFromParent();
  }
}
