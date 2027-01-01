import * as THREE from 'three';
import type { LiftType } from '../data/lifts';
import { HALL, type LiftLine } from '../sim/liftline';
import { distance, type Point, type Terrain } from '../sim/terrain';
import { ACCENT } from './liftshapes';
import { boardSign, laneSign, slowSign, stopSign, totemSign } from './liftsigns';
import { crafted, PAINT, pipe, plate, sleek, stillSleek, type Vec3 } from './sleek';
import { net } from './slopes';
import { mark } from './solids';
import { onGround } from './strips';
import { bone, box, isPlain, painted, SCALE, soft } from './world';

/** Meters that a spot lies above the ground, because of the snow there. */
export type Snow = (p: Point) => number;
/** What the signs in front of a lift say: its name, and the runs that begin at its top. */
export interface About {
  name: string;
  runs: { name: string; color: number }[];
}
export interface Hall {
  group: THREE.Group;
  /** Opens the small gates in front of the carpet, 0 to 1. */
  show(open: number): void;
}

const { galvanized, chrome, black, anthracite, rubber, white, red, yellow } = PAINT;
const WOOD = 0x8a5f3a;
const SNOW = 0xf6f9fd;
const GREEN = 0x1fc15a;
/** How high the lower edge of the beam is that holds the ticket gates. People fit below it, and the camera passes above. */
const BEAM = 2.42;
/** Tracks of everybody who was here before. */
const TRODDEN = new THREE.MeshStandardMaterial({ ...onGround, polygonOffsetFactor: -6, polygonOffsetUnits: -6, roughness: 0.9, side: THREE.DoubleSide });
let mesh: THREE.MeshStandardMaterial | null = null;
const netting = () => (mesh ??= new THREE.MeshStandardMaterial({ ...(typeof document === 'undefined' ? {} : { map: net() }), alphaTest: 0.05, transparent: true, side: THREE.DoubleSide, roughness: 0.8 }));

/** Everything people pass on their way to a lift, after photos of real ones: ticket gates that hang from a steel beam, lanes between barriers, small gates in front of the carpet, signs, ropes and nets. Chairs go up at `half` meters to the right. */
export function hall(terrain: Terrain, line: LiftLine, type: LiftType, snow: Snow, { name, runs }: About): Hall {
  const group = new THREE.Group();
  const { half, seats, wide: gap } = line.size;
  const lanes = HALL.lanes[type];
  const accent = ACCENT[type];
  const things: THREE.BufferGeometry[] = [];
  const spot = (right: number, up: number): Point => line.at(half + right, up);
  const level = (p: Point) => terrain.height(p.x, p.z) + snow(p);
  const on = (right: number, up: number, high: number): Vec3 => {
    const p = spot(right, up);
    return [p.x, level(p) + high, p.z];
  };
  /** Something that was built around 0 and looks along +z, put there with its front this way. */
  const stand = (shape: THREE.BufferGeometry, p: Point, turn: number, y = level(p)) => things.push(shape.rotateY(turn).translate(p.x, y, p.z));
  const hang = (sign: THREE.Mesh | null, p: Point, y: number, turn: number, out: number) => {
    if (!sign) return;
    sign.position.set(p.x + Math.sin(turn) * out, y, p.z + Math.cos(turn) * out).multiplyScalar(SCALE);
    sign.rotation.y = turn;
    group.add(mark(sign, 'soft'));
  };
  // Lanes lead to the left, seen up the lift. Whoever comes in looks that way, and sees what faces outward.
  const inward = line.angle + Math.PI / 2;
  const outward = inward + Math.PI;
  const edge = (i: number) => HALL.first + HALL.wide / 2 - i * HALL.wide;
  const last = edge(lanes);

  // The beam with a ticket reader on both sides of each lane.
  const beam = Math.max(...Array.from({ length: lanes + 1 }, (_, i) => on(HALL.gate, edge(i), 0)[1])) + BEAM;
  const middle = spot(HALL.gate, (edge(0) + last) / 2);
  const long = lanes * HALL.wide;
  stand(soft(long + 0.62, 0.26, 0.24, 0, 0.13, 0, galvanized, 0.12), middle, inward, beam);
  stand(soft(long + 0.5, 0.1, 0.2, 0, 0.3, 0, SNOW, 0.45), middle, inward, beam);
  for (let i = 0; i <= lanes; i++) {
    const at = spot(HALL.gate, edge(i));
    const ground = level(at);
    const post = i === 0 || i === lanes;
    if (post) {
      const beside = spot(HALL.gate, edge(i) + (i ? -0.2 : 0.2));
      stand(soft(0.19, beam - level(beside) + 0.9, 0.19, 0, (beam - level(beside) - 0.9) / 2, 0, galvanized, 0.12), beside, inward);
      stand(soft(0.36, 0.06, 0.36, 0, 0.05, 0, galvanized, 0.2), beside, inward);
    } else stand(box(0.07, beam - ground - 1.5, 0.09, 0, (beam - ground + 1.5) / 2, 0, galvanized), at, inward);
    stand(soft(0.15, 1.3, 0.62, 0, 1.02, 0, white, 0.3), at, inward);
    stand(soft(0.16, 0.86, 0.5, 0, 1.08, -0.02, black, 0.3), at, inward);
    stand(soft(0.17, 0.09, 0.52, 0, 0.56, -0.02, accent, 0.3), at, inward);
    // Where the ticket is read, and a green light.
    stand(soft(0.11, 0.3, 0.02, 0, 1.25, -0.31, anthracite, 0.3), at, inward);
    stand(soft(0.07, 0.07, 0.03, 0, 1.52, -0.315, GREEN, 0.4), at, inward);
    // Turned away by whoever goes through.
    if (i < lanes) stand(bone([-0.08, 0.86, 0.1], [-0.16, 0.86, 0.56], 0.02, 0.02, chrome, 8), at, inward);
  }
  const arrow: [number, number][] = [[0, -0.1], [0.13, 0.03], [0.05, 0.03], [0.05, 0.11], [-0.05, 0.11], [-0.05, 0.03], [-0.13, 0.03]];
  for (let i = 0; i < lanes; i++) {
    const at = spot(HALL.gate, edge(i) - HALL.wide / 2);
    stand(plate(arrow, 0.02, GREEN, { soft: 0 }), at, outward, beam + 0.13);
    things[things.length - 1].translate(Math.sin(outward) * 0.13, 0, Math.cos(outward) * 0.13);
  }
  for (const [text, from, to] of lanes > 2 ? [['SINGLES', 0, 1], ['GROUPS', 1, lanes]] as const : [['WELCOME', 0, lanes]] as const) {
    hang(laneSign(text), spot(HALL.gate, (edge(from) + edge(to)) / 2), beam - 0.17, outward, 0.06);
  }

  // Barriers of bent tube between the lanes, and one that closes them at the end.
  const barrier = (a: [number, number], b: [number, number]) => {
    const pieces = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2.1));
    for (let i = 0; i < pieces; i++) {
      const at = (f: number, high: number): Vec3 => {
        const part = (i + 0.03 + f * 0.94) / pieces;
        return on(a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part, high);
      };
      things.push(pipe([at(0, -0.4), at(0, 1.04), at(1, 1.04), at(1, -0.4)], 0.024, galvanized, 0.16, 7), bone(at(0, 0.56), at(1, 0.56), 0.017, 0.017, galvanized, 6));
      for (const f of [0, 1]) things.push(bone(at(f, 0), at(f, 0.05), 0.07, 0.07, rubber, 10));
    }
  };
  for (let i = 0; i <= lanes; i++) barrier([i ? 1.5 : 3.9, edge(i)], [HALL.gate - 0.5, edge(i)]);
  if (lanes > 2) barrier([-0.4, edge(1) - 0.1], [-0.4, last]);

  // Small gates in front of the carpet: one for each seat.
  const arms: { arm: THREE.Object3D; shut: number }[] = [];
  if (type !== 'gondola') {
    const room = type === 'button' ? 0.9 : gap;
    for (let i = 0; i <= seats; i++) {
      const at = spot((i - seats / 2) * room, -3.72);
      stand(soft(0.1, 1.06, 0.26, 0, 0.53, 0, black, 0.25), at, line.angle);
      stand(soft(0.11, 0.1, 0.27, 0, 0.94, 0, accent, 0.25), at, line.angle);
      stand(soft(0.2, 0.05, 0.42, 0, 0.03, 0, galvanized, 0.3), at, line.angle);
      if (i === seats) continue;
      const arm = new THREE.Mesh(crafted(soft(0.03, 0.17, room - 0.14, 0, 0, (room - 0.14) / 2 + 0.07, red, 0.3)), sleek);
      arm.castShadow = true;
      arm.position.set(at.x, level(at) + 0.78, at.z).multiplyScalar(SCALE);
      for (const s of [-1, 1]) {
        const stop = stopSign();
        if (!stop) continue;
        stop.position.set(s * 0.017, 0, room / 2).multiplyScalar(SCALE);
        stop.rotation.y = (s * Math.PI) / 2;
        arm.add(stop);
      }
      arms.push({ arm, shut: line.angle - Math.PI / 2 });
      group.add(mark(arm, 'soft'));
    }
  }

  // A tall sign next to the gates: which lift this is, and where it goes.
  const sign = spot(HALL.gate + 0.5, HALL.first + 2.5);
  const seen = line.angle - Math.PI / 4;
  stand(soft(1.5, 3.7, 0.16, 0, 1.75, 0, anthracite, 0.25), sign, seen);
  stand(soft(1.52, 0.2, 0.18, 0, 3.5, 0, accent, 0.25), sign, seen);
  stand(soft(1.44, 0.1, 0.16, 0, 3.64, 0, SNOW, 0.45), sign, seen);
  for (const [turn, way] of [[seen, 'left'], [seen + Math.PI, 'right']] as const) hang(totemSign(type, name, runs, way), sign, level(sign) + 1.85, turn, 0.084);

  // A board with the map, under a little roof, and a rack with skis of people who have a break.
  const board = spot(HALL.gate - 0.3, last - 2.1);
  const facing = line.angle;
  const shown = outward - 0.35;
  for (const x of [-1.15, 1.15]) stand(soft(0.13, 3, 0.13, x, 1.0, 0, WOOD, 0.15), board, shown);
  stand(soft(2.3, 1.5, 0.08, 0, 1.55, 0, WOOD, 0.1), board, shown);
  stand(soft(2.8, 0.08, 0.75, 0, 2.56, 0, WOOD, 0.2).rotateX(0.16), board, shown);
  stand(soft(2.76, 0.15, 0.72, 0, 2.67, 0, SNOW, 0.45).rotateX(0.16), board, shown);
  hang(boardSign(name, runs), board, level(board) + 1.55, shown, 0.05);
  const rack = spot(3.4, last - 1.5);
  for (const x of [-1.2, 1.2]) for (const s of [-1, 1]) stand(bone([x, -0.3, s * 0.45], [x, 1.1, 0], 0.04, 0.04, WOOD, 8), rack, facing);
  for (const y of [0.45, 1.08]) stand(bone([-1.35, y, y > 1 ? 0 : 0.26], [1.35, y, y > 1 ? 0 : 0.26], 0.035, 0.035, WOOD, 8), rack, facing);
  const paints = [0xd0202a, 0x1b5fc4, 0xf2c200, 0x14161a, 0x1f9d55, 0xe8e6df, 0xf26a12];
  for (let i = 0; i < 7; i++) for (const s of [-1, 1]) stand(soft(0.075, 1.74, 0.02, 0, 0.87, 0, paints[i], 0.3).rotateX(-0.24 - (i % 3) * 0.03).rotateZ(s * 0.012).translate(-1.02 + i * 0.34 + s * 0.045, 0, 0.42), rack, facing);

  // A rope with little flags leads in from below.
  const rope = [[HALL.gate + 0.3, last - 0.2], [HALL.gate + 1.9, last - 0.3], [HALL.gate + 3.5, last - 0.7]];
  rope.forEach(([right, up], i) => {
    things.push(bone(on(right, up, -0.5), on(right, up, 1.25), 0.021, 0.021, 0xd3222a, 8));
    if (!i) return;
    const [a, b] = [on(...(rope[i - 1] as [number, number]), 1.05), on(right, up, 1.05)];
    const at = (f: number): Vec3 => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f - Math.sin(f * Math.PI) * 0.13, a[2] + (b[2] - a[2]) * f];
    for (let k = 0; k < 6; k++) things.push(bone(at(k / 6), at((k + 1) / 6), 0.009, 0.009, yellow, 5));
    const turn = Math.atan2(b[0] - a[0], b[2] - a[2]) + Math.PI / 2;
    if (!isPlain()) for (let k = 1; k < 5; k++) things.push(plate([[-0.09, 0], [0, -0.24], [0.09, 0]], 0.008, k % 2 ? 0xd3222a : white, { soft: 0 }).rotateY(turn).translate(...at(k / 5)));
  });

  // The orange net that keeps people from skiing in front of the chairs, and a banner above it.
  const path = line.net;
  const position: number[] = [];
  const uv: number[] = [];
  let far = 0;
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]];
    const wide = distance(a, b);
    const n = Math.ceil(wide / 1.5);
    for (let k = 0; k < n; k++) {
      const at = (f: number): Point => ({ x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f });
      const [p, q] = [at(k / n), at((k + 1) / n)];
      const [u, v] = [(far + (wide * k) / n) / 1.1, (far + (wide * (k + 1)) / n) / 1.1];
      const corner = (s: Point, high: number, x: number) => {
        position.push(s.x * SCALE, (level(s) + 0.08 + high * 1.1) * SCALE, s.z * SCALE);
        uv.push(x, high);
      };
      corner(p, 0, u), corner(q, 0, v), corner(p, 1, u), corner(p, 1, u), corner(q, 0, v), corner(q, 1, v);
    }
    far += wide;
    for (const p of i === path.length - 1 ? [a, b] : [a]) things.push(bone([p.x, level(p) - 0.5, p.z], [p.x, level(p) + 1.4, p.z], 0.026, 0.026, 0xf2c200, 8));
  }
  const fence = new THREE.BufferGeometry();
  fence.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  fence.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  fence.computeVertexNormals();
  const orange = new THREE.Mesh(fence, netting());
  orange.castShadow = true;
  const slow = spot(9.2, 12.5);
  for (const x of [-1.6, 1.6]) stand(bone([x, -0.5, 0], [x, 2.1, 0], 0.03, 0.03, 0xd3222a, 8), slow, line.angle);
  for (const turn of [line.angle, line.angle + Math.PI]) hang(slowSign(), slow, level(slow) + 1.45, turn, 0.01);

  // Round and red with a white bar, on the side where the chairs come down.
  const no = line.at(-half - 2.6, 9);
  stand(bone([0, -0.7, 0], [0, 2.75, 0], 0.035, 0.035, galvanized, 10), no, line.angle);
  for (const [r, thick, hex] of [[0.5, 0.03, white], [0.465, 0.045, red]]) stand(painted(new THREE.CylinderGeometry(r, r, thick, 32).rotateX(Math.PI / 2).translate(0, 2.35, 0.05), hex), no, line.angle);
  stand(box(0.62, 0.15, 0.06, 0, 2.35, 0.05, white), no, line.angle);

  const solid = new THREE.Mesh(crafted(...things), stillSleek);
  solid.castShadow = solid.receiveShadow = true;
  // What people touch here gives way, so that nobody falls right in front of the lift. The net holds them back by itself.
  group.add(mark(solid, 'soft'), mark(orange, 'soft'), mark(tracks(line, level, lanes), 'soft'));
  return {
    group,
    show(open) {
      for (const { arm, shut } of arms) arm.rotation.y = shut + open * 1.45;
    },
  };
}

/** Where many skis came together in front of the gates and went on through the lanes. */
function tracks(line: LiftLine, level: (p: Point) => number, lanes: number): THREE.Mesh {
  const position: number[] = [];
  const color: number[] = [];
  const { half } = line.size;
  const luck = (n: number) => Math.abs(Math.sin(n * 91.7 + 3.1) * 4373.5) % 1;
  for (let i = 0; i < 34; i++) {
    const lane = HALL.first - (i % lanes) * HALL.wide + (luck(i) - 0.5) * 0.55;
    const from = HALL.gate + 6 + luck(i + 50) * 7;
    const start = (luck(i + 99) - 0.35) * 17;
    const way = new THREE.CatmullRomCurve3([[from, lane + start], [HALL.gate + 3.4, lane + start * 0.22], [HALL.gate, lane], [2.5 + luck(i + 7) * 2, lane]].map(([right, up]) => {
      const p = line.at(half + right, up);
      return new THREE.Vector3(p.x, 0, p.z);
    }), false, 'centripetal');
    const dots = way.getSpacedPoints(26);
    for (const side of [-0.13, 0.13]) for (let k = 1; k < dots.length; k++) {
      const edge = (n: number, s: number): Point => {
        const d = dots[Math.min(dots.length - 1, n + 1)].clone().sub(dots[Math.max(0, n - 1)]).normalize();
        return { x: dots[n].x + d.z * (side + s * 0.035), z: dots[n].z - d.x * (side + s * 0.035) };
      };
      for (const [n, s] of [[k - 1, -1], [k, -1], [k - 1, 1], [k - 1, 1], [k, -1], [k, 1]]) {
        const p = edge(n, s);
        position.push(p.x * SCALE, (level(p) + 0.02) * SCALE, p.z * SCALE);
        color.push(0.5, 0.62, 0.84, 0.5 * Math.min(1, n / 6));
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 4));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(position.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  const mesh = new THREE.Mesh(geometry, TRODDEN);
  mesh.receiveShadow = true;
  mesh.renderOrder = 4;
  return mesh;
}
