import * as THREE from 'three';
import { RIDE } from '../data/ride';
import { type Kicker, rampAt } from '../sim/ride';
import type { Terrain } from '../sim/terrain';
import { mark } from './solids';
import { bone, box, merged, painted, SCALE, toy } from './world';

/** Jumps and rails of a snow park. Every point of them follows the ground, so nothing hangs in the air on uneven slopes. All sizes are in meters. */

const HALF = RIDE.jumpWidth / 2;
const [FROM, LIP] = [RIDE.jumpShape[0][0], RIDE.jumpShape[RIDE.jumpShape.length - 1][0]];
/** How far the snow reaches into the ground, so there is no gap. */
const DEEP = 0.6;
const WHITE = new THREE.Color(0xffffff);
/** Steep snow, cut by the blade of a groomer, looks a bit bluer. */
const CUT = new THREE.Color(0xdfe9f7);
/** The dye that shows jumpers where the edge is. */
const DYE = new THREE.Color(0x2f74e6);

/** From meters past the middle and to the left of a jump to the map. */
const spot = ({ x, z, dx, dz }: Kicker, ahead: number, aside: number) => ({ x: x + dx * ahead + dz * aside, z: z + dz * ahead - dx * aside });

/** Collects patches of points in rows. Each patch has its own points, so the edges between them stay sharp. */
class Patches {
  readonly position: number[] = [];
  readonly uv: number[] = [];
  readonly color: number[] = [];
  readonly index: number[] = [];

  constructor(private readonly terrain: Terrain, private readonly kicker: Kicker, private readonly at: number, private readonly above: number) {}

  /** `rows` go down the slope, each from right to left. A point is meters ahead, to the left, and above the ground; `along` is how far to the left it is for the lines in the snow, if it is steep there. */
  add(rows: [ahead: number, aside: number, high: number, along?: number][][], color: THREE.Color, alpha: number): void {
    const [first, n] = [this.position.length / 3, rows[0].length];
    rows.forEach((row, r) => row.forEach(([ahead, aside, high, along = aside], k) => {
      const p = spot(this.kicker, ahead, aside);
      this.position.push(p.x * SCALE, (this.terrain.height(p.x, p.z) + this.above + high) * SCALE, p.z * SCALE);
      // The same as on the slope around it, so the lines in the snow go on.
      this.uv.push(-along / 44 + 0.5, (this.at + ahead) / 95);
      this.color.push(color.r, color.g, color.b, alpha);
      if (r === 0 || k === 0) return;
      const i = first + r * n + k;
      this.index.push(i - n - 1, i - 1, i - n, i - n, i - 1, i);
    }));
  }

  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 4));
    geometry.setIndex(this.index);
    geometry.computeVertexNormals();
    return geometry;
  }
}

const steps = (from: number, to: number, each: number): number[] => {
  const n = Math.max(1, Math.round((to - from) / each));
  return Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
};

/** A flag beside the edge of a jump, one meter wide for each meter it is really wide. */
const FLAG = merged(
  bone([0, -0.5, 0], [0, 3, 0], 0.035, 0.025, 0x2c3340, 6),
  ...[[0.5, 0xff7a14], [1, 0xffffff], [1.5, 0xff7a14]].map(([y, hex], i) => box(0.62 - i * 0.04, 0.5, 0.02, 0.33 - i * 0.02, 1.2 + y, 0, hex)),
);

/** A jump: a ramp of snow with banks on its sides, blue lines where it ends and where to land, and two flags. */
export function jump(terrain: Terrain, kicker: Kicker, at: number, close: boolean, above: number, snow: THREE.Material, paint: THREE.Material): THREE.Object3D[] {
  const high = (ahead: number, aside: number) => rampAt(kicker, spot(kicker, Math.min(ahead, LIP - 0.001), Math.max(-HALF, Math.min(HALF, aside))));
  const body = new Patches(terrain, kicker, at, above);
  const across = steps(-HALF, HALF, 2);
  const rows = steps(FROM, LIP, close ? 0.75 : 2.25);
  body.add([[FROM - 1.5, -0.5], ...rows.map((ahead, i) => [ahead, i ? 0 : -0.06])].map(([ahead, low]) => across.map(aside => [ahead, aside, low || high(ahead, aside)])), WHITE, 1);
  /** Down the bank, from its upper edge to a bit below the snow around it. */
  const bank = (h: number, f: number): [number, number] => [((h + DEEP) * f) / RIDE.jumpBank, h - (h + DEEP) * f];
  const down = [0, 0.5, 1];
  for (const side of [-1, 1]) {
    body.add(rows.map(ahead => (side < 0 ? [...down].reverse() : down).map(f => {
      const [out, y] = bank(high(ahead, side * HALF), f);
      return [ahead, side * (HALF + out), y, side * (HALF + Math.hypot(out, y - high(ahead, side * HALF)))];
    })), CUT, 1);
  }
  // The back is as steep as the sides, and meets them at its corners.
  body.add(down.map(f => across.map((aside, k) => {
    const [out, y] = bank(high(LIP, aside), f);
    const end = k === 0 ? -1 : k === across.length - 1 ? 1 : 0;
    return [LIP + out * 0.6, aside + end * out, y];
  })), CUT, 1);
  const mesh = mark(new THREE.Mesh(body.build(), snow), 'soft');
  mesh.castShadow = mesh.receiveShadow = true;

  const lines = new Patches(terrain, kicker, at, above + (close ? 0.03 : 0.2));
  const wide = close ? 0.3 : 0.9;
  const line = (from: number, to: number, aside: number, width: number, on: boolean) =>
    lines.add(steps(from, to, 0.75).map(ahead => steps(aside - width / 2, aside + width / 2, 2).map(a => [ahead, a, on ? high(ahead, a) : 0])), DYE, close ? 0.75 : 0.9);
  line(LIP - wide * 1.8, LIP - 0.05, 0, HALF * 2, true);
  for (const side of [-1, 1]) {
    line(-6, LIP - wide * 1.8, side * (HALF - wide), wide, true);
    for (let from = 16; from < 40; from += 6) line(from, from + 3, side * (HALF - wide), wide, false);
  }
  const dye = mark(new THREE.Mesh(lines.build(), paint), 'soft');
  dye.receiveShadow = true;
  dye.renderOrder = 3;

  const flags = [-1, 1].map(side => {
    const [ahead, aside] = [LIP - 0.5, side * (HALF + 0.12)];
    const p = spot(kicker, ahead, aside);
    const flag = new THREE.Mesh(FLAG, toy);
    flag.position.set(p.x * SCALE, (terrain.height(p.x, p.z) + above + high(ahead, side * HALF)) * SCALE, p.z * SCALE);
    flag.rotation.y = Math.atan2(kicker.dx, kicker.dz);
    // Drawn large to be seen from above.
    flag.scale.setScalar(SCALE * (close ? 1 : 3.2)).multiply(new THREE.Vector3(side, 1, 1));
    flag.castShadow = true;
    return flag;
  });
  return [mesh, dye, ...flags];
}

/** Two things to slide on, exactly where skis slide on them. */
const RAILS = (() => {
  const [box1, rail] = RIDE.rails;
  /** Snow to get onto it, wider at its foot. */
  const snow = ({ aside, half, shape }: typeof box1) => {
    const [[from], [to, high]] = shape;
    const side = new THREE.Shape([new THREE.Vector2(from, -DEEP), new THREE.Vector2(to, -DEEP), new THREE.Vector2(to, high), new THREE.Vector2(from, 0)]);
    const geometry = new THREE.ExtrudeGeometry(side, { depth: half * 2, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(half, 0, 0);
    const { position } = geometry.attributes;
    for (let i = 0; i < position.count; i++) if (position.getY(i) < -0.1) position.setX(i, position.getX(i) + Math.sign(position.getX(i)) * 0.7);
    geometry.computeVertexNormals();
    return painted(geometry.translate(aside, 0, 0), 0xf7fbff);
  };
  const top = rail.shape[1][1];
  return merged(
    snow(box1), snow(rail),
    box(box1.half * 2, 1.1, 12, box1.aside, -0.05, 0, 0x8d5fb0), box(box1.half * 2 - 0.16, 0.04, 12, box1.aside, 0.53, 0, 0xf4f6fa),
    ...[-1, 1].map(s => box(0.08, 0.06, 12.02, box1.aside + s * (box1.half - 0.04), 0.52, 0, 0xf2c200)),
    ...[-0.13, 0.13].map(x => bone([rail.aside + x, top - 0.06, -6], [rail.aside + x, top - 0.06, 6], 0.06, 0.06, 0xf2c200, 10)),
    ...[-5, -1.7, 1.7, 5].flatMap(z => [bone([rail.aside, -DEEP, z], [rail.aside, top - 0.1, z], 0.06, 0.06, 0x4c5568, 8), box(0.4, 0.05, 0.1, rail.aside, top - 0.12, z, 0x4c5568)]),
  );
})();

export function slides(terrain: Terrain, kicker: Kicker, close: boolean, above: number): THREE.Object3D[] {
  // Drawn large to be seen from above.
  const size = close ? 1 : 1.9;
  const geometry = RAILS.clone();
  const { position } = geometry.attributes;
  const middle = terrain.height(kicker.x, kicker.z);
  for (let i = 0; i < position.count; i++) {
    const p = spot(kicker, position.getZ(i) * size, position.getX(i) * size);
    position.setY(i, position.getY(i) + (terrain.height(p.x, p.z) - middle) / size);
  }
  geometry.computeBoundingSphere();
  // Skis slide on these, so they are part of the ground.
  const mesh = mark(new THREE.Mesh(geometry, toy), 'soft');
  mesh.position.set(kicker.x * SCALE, (middle + above) * SCALE, kicker.z * SCALE);
  mesh.rotation.y = Math.atan2(kicker.dx, kicker.dz);
  mesh.scale.setScalar(SCALE * size);
  mesh.castShadow = mesh.receiveShadow = true;
  return [mesh];
}

/** Models that all parks share. */
export const SHARED = [FLAG];
