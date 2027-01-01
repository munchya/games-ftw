import * as THREE from 'three';
import type { LiftType } from '../data/lifts';
import type { LiftLine } from '../sim/liftline';
import { distance, type Point, type Terrain } from '../sim/terrain';
import { ACCENT } from './liftshapes';
import { entranceSign, otherSideSign } from './liftsigns';
import { crafted, PAINT, stillSleek } from './sleek';
import { mark } from './solids';
import { onGround } from './strips';
import { bone, box, painted, SCALE } from './world';

/** Meters that a spot lies above the ground, because of the snow there. */
export type Snow = (p: Point) => number;

/** Blue dye on the snow, as in races, with white edges. */
const DYE = new THREE.MeshStandardMaterial({ ...onGround, polygonOffsetFactor: -6, polygonOffsetUnits: -6, roughness: 0.9, side: THREE.DoubleSide });
const BLUE = new THREE.Color(0x0a4fd0);
/** Meters between two arrows, half their width, how far their wings reach back, and how thick they are. */
const ARROW = { gap: 3.4, half: 1.25, back: 1.15, thick: 0.75 };
/** Half the room between the posts of a gate, and how high it is: the camera behind the skier passes below it, too. */
const GATE = { half: 2.9, high: 5.9 };

/** A smooth way through a few spots: where it is after some meters, and its direction. */
function smoothWay(spots: Point[]): { long: number; at(m: number): Point & { dx: number; dz: number } } {
  const curve = new THREE.CatmullRomCurve3(spots.map(p => new THREE.Vector3(p.x, 0, p.z)), false, 'centripetal');
  const long = curve.getLength();
  return {
    long,
    at(m) {
      const u = Math.min(1, Math.max(0, m / long));
      const [p, way] = [curve.getPointAt(u), curve.getTangentAt(u)];
      return { x: p.x, z: p.z, dx: way.x, dz: way.z };
    },
  };
}

/** Shows on the snow how to get to a lift: arrows that lead to its right side from above and around its back, a gate over each way, poles along them, and no-entry signs on the side where the chairs come down. */
export function liftWay(terrain: Terrain, line: LiftLine, type: LiftType, snow: Snow): THREE.Group {
  const group = new THREE.Group();
  const level = (p: Point) => terrain.height(p.x, p.z) + snow(p);
  const position: number[] = [];
  const color: number[] = [];
  const corner = (p: Point, alpha: number) => {
    position.push(p.x * SCALE, (level(p) + 0.03) * SCALE, p.z * SCALE);
    color.push(BLUE.r, BLUE.g, BLUE.b, alpha);
  };
  const things: THREE.BufferGeometry[] = [];
  const pole = (p: Point, high: number, thick: number, hex: number, tip: number) => {
    const y = level(p);
    things.push(bone([p.x, y - 0.7, p.z], [p.x, y + high * 0.72, p.z], thick, thick, hex, 8), bone([p.x, y + high * 0.72, p.z], [p.x, y + high, p.z], thick * 1.02, thick * 1.02, tip, 8));
  };
  /** Something that was built around 0 and looks along +z, put onto the snow with its front this way. */
  const stand = (shape: THREE.BufferGeometry, p: Point, turn: number) => things.push(shape.rotateY(turn).translate(p.x, level(p), p.z));
  const hang = (sign: THREE.Mesh | null, p: Point, high: number, turn: number, out: number) => {
    if (!sign) return;
    sign.position.set(p.x + Math.sin(turn) * out, level(p) + high, p.z + Math.cos(turn) * out).multiplyScalar(SCALE);
    sign.rotation.y = turn;
    group.add(mark(sign, 'soft'));
  };
  const accent = ACCENT[type];
  line.lanes.forEach((spots, lane) => {
    const way = smoothWay(spots);
    for (let m = way.long - 0.6; m > 1; m -= ARROW.gap) {
      const p = way.at(m);
      const alpha = 0.92 * Math.min(1, m / 9);
      const on = (aside: number, ahead: number): Point => ({ x: p.x + p.dz * aside + p.dx * ahead, z: p.z - p.dx * aside + p.dz * ahead });
      // Each wing in a few pieces, so that it lies flat on the snow.
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
        const [a, b] = [i / 3, (i + 1) / 3];
        const edge = (f: number) => [on(s * f * ARROW.half, -f * ARROW.back), on(s * f * ARROW.half, -f * ARROW.back - ARROW.thick)];
        const [[q, r], [t, u]] = [edge(a), edge(b)];
        for (const spot of [q, r, t, t, r, u]) corner(spot, alpha);
      }
    }
    // Poles on both sides, as far as the gate. Nothing closes the way for whoever comes from the side.
    const gate = lane === 0 ? distanceTo(way, line.at(line.size.half + 8.6, 12)) : distanceTo(way, line.at(line.where(line.boarding).right, -9.6));
    for (let m = gate - 5; m > 1; m -= 5) {
      const p = way.at(m);
      for (const s of [-1, 1]) pole({ x: p.x + p.dz * s * 2.6, z: p.z - p.dx * s * 2.6 }, 1.5, 0.028, PAINT.white, 0xf26a12);
    }
    const p = way.at(gate);
    const turn = Math.atan2(p.dx, p.dz);
    const feet = [-1, 1].map(s => ({ x: p.x + p.dz * s * GATE.half, z: p.z - p.dx * s * GATE.half }));
    // It hangs level, over the higher one of its feet.
    const top = Math.max(level(p), ...feet.map(level)) - level(p) + GATE.high;
    for (const foot of feet) {
      const y = level(p) + top;
      things.push(bone([foot.x, level(foot) - 0.7, foot.z], [foot.x, y, foot.z], 0.06, 0.06, PAINT.galvanized, 12), bone([foot.x, level(foot) + 0.05, foot.z], [foot.x, level(foot) + 1.7, foot.z], 0.17, 0.17, accent, 16));
    }
    stand(box(GATE.half * 2 + 0.12, 0.96, 0.07, 0, top - 0.5, 0, accent), p, turn);
    for (const back of [0, Math.PI]) hang(entranceSign(), p, top - 0.5, turn + Math.PI + back, 0.05);
  });
  const { half } = line.size;
  // Round and red with a white bar: nobody gets on where the chairs come down. Below it says where to go instead.
  for (const [right, up, turn] of [[-half - 2.6, 9, 0], [-half - 1.5, -half - 3.2, Math.PI]] as const) {
    const p = line.at(right, up);
    const facing = line.angle + turn;
    pole(p, 2.75, 0.035, PAINT.galvanized, PAINT.galvanized);
    const plate = (r: number, thick: number, hex: number) => painted(new THREE.CylinderGeometry(r, r, thick, 32).rotateX(Math.PI / 2).translate(0, 2.35, 0.05), hex);
    for (const shape of [plate(0.5, 0.03, PAINT.white), plate(0.465, 0.045, PAINT.red), box(0.62, 0.15, 0.06, 0, 2.35, 0.05, PAINT.white), box(1.5, 0.44, 0.03, 0, 1.5, 0.05, accent)]) stand(shape, p, facing);
    // Seen from above the way in is to the left, and from below to the right.
    hang(otherSideSign(turn === 0 ? 'left' : 'right'), p, 1.5, facing, 0.075);
  }
  const arrows = new THREE.BufferGeometry();
  arrows.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  arrows.setAttribute('color', new THREE.Float32BufferAttribute(color, 4));
  arrows.setAttribute('normal', new THREE.Float32BufferAttribute(position.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  const dye = new THREE.Mesh(arrows, DYE);
  dye.receiveShadow = true;
  dye.renderOrder = 4;
  const rest = new THREE.Mesh(crafted(...things), stillSleek);
  rest.castShadow = rest.receiveShadow = true;
  // All of it gives way, so nobody falls right in front of the lift.
  group.add(mark(dye, 'soft'), mark(rest, 'soft'));
  return group;
}

/** Meters along a way to where it comes closest to a spot. */
function distanceTo(way: ReturnType<typeof smoothWay>, to: Point): number {
  let best = 0;
  for (let m = 0; m < way.long; m += 0.25) if (distance(way.at(m), to) < distance(way.at(best), to)) best = m;
  return best;
}
