import * as THREE from 'three';
import type { Gathering } from '../data/race';
import { NORDIC, SKI } from '../people/gear';
import type { Look } from './riders';
import { ball, bone, box, merged, painted, soft } from './world';

/** Everything that stands around winners in the village. In meters, facing the photographers at +z. */

/** Steps for first, second and third: how far they are to the left, how high, and their metal. */
export const STEPS = [{ aside: 0, high: 0.78, metal: '#e8b93a' }, { aside: -1.5, high: 0.55, metal: '#b9c3cf' }, { aside: 1.5, high: 0.4, metal: '#c98350' }] as const;
export const STEP = { wide: 1.5, deep: 1.3, back: -0.5 };
export const WALL = { wide: 8.6, high: 3.53, z: -2.1, above: 0.12 };
/** Flags behind the wall, in the order of the winners, and how high each one goes. */
export const POLES = [{ x: 0, top: 6.1 }, { x: -2.3, top: 5.6 }, { x: 2.3, top: 5.3 }] as const;
export const FLAG = { wide: 1.35, high: 0.9 };
/** Where the rope in front of the photographers hangs. */
export const ROPE = [[-4.1, 2.1], [-2.9, 2.75], [-1.5, 3.1], [0, 3.2], [1.5, 3.1], [2.9, 2.75], [4.1, 2.1]] as const;
type Spot = readonly [x: number, z: number];
/** Fences on both sides with the crowd behind them: where they begin and end. */
const SIDES: readonly (readonly [Spot, Spot])[] = [[[-5.9, 3.9], [-5.3, -1.3]], [[5.3, -1.3], [5.9, 3.9]]];
/** The same behind the photographers, with a way through for the cameras in the middle. */
const BACK: readonly (readonly [Spot, Spot])[] = [[[5.5, 5.15], [1.9, 5.15]], [[-1.9, 5.15], [-5.5, 5.15]]];
export const fencesOf = ({ behind }: Pick<Gathering, 'behind'>): typeof SIDES => (behind ? [...SIDES, ...BACK] : SIDES);

/** Photographers on one knee behind the rope, so nobody is in front of the winners, and others who stand at the sides. Those in the best places come first. */
const KNEELING: readonly Spot[] = [[-0.45, 3.72], [0.5, 3.7], [-1.35, 3.62], [1.4, 3.6], [-2.25, 3.35], [2.3, 3.3]];
const STANDING: readonly Spot[] = [[-3.15, 3.5], [3.2, 3.6], [-3.9, 2.95], [-4.5, 2.3], [-2.6, 4.3], [3.5, 4.35]];
export const pressOf = ({ kneeling, standing }: Pick<Gathering, 'kneeling' | 'standing'>): { at: Spot; kneels: boolean }[] =>
  [...KNEELING.slice(0, kneeling).map(at => ({ at, kneels: true })), ...STANDING.slice(0, standing).map(at => ({ at, kneels: false }))];

/** Where the crowd stands. `reach` is how far from the middle of the place there is level snow. */
export function crowdOf({ rows, each, behind }: Pick<Gathering, 'rows' | 'each' | 'behind'>, reach: number): Spot[] {
  const all: Spot[] = [];
  const luck = (i: number) => (i * 0.6180339 + 0.37) % 1;
  for (let row = 0; row < rows; row++) for (let i = 0; i < each; i++) for (const side of [-1, 1]) {
    const along = (i + (row % 2) * 0.5 + luck(all.length) * 0.3) / (each - 0.2);
    all.push([side * (5.85 + along * 0.6 + row * 0.72 + luck(all.length + 7) * 0.12), -1.15 + along * 4.9]);
  }
  for (let row = 0; row < behind; row++) for (let i = 0; i < 6; i++) for (const side of [-1, 1]) all.push([side * (2.1 + (i + (row % 2) * 0.5 + luck(all.length) * 0.2) * 0.58), 5.6 + row * 0.74 + luck(all.length + 7) * 0.1]);
  return all.filter(([x, z]) => Math.hypot(x, z - MIDDLE) < reach - 0.3);
}
/** The middle of the place is between the winners and the photographers. */
export const MIDDLE = 1.3;

const NAVY = 0x10285a;
const DARK = 0x191c23;
const STEEL = 0x9aa5b5;
const GOLD = 0xe3ae2c;

/** Steps with dark, rough tops and steel edges. Their fronts are separate. */
export const steps = (): THREE.BufferGeometry =>
  merged(
    // The stage they stand on, with a carpet in front of it.
    soft(6.6, 0.1, 2.7, 0, 0.05, STEP.back - 0.05, NAVY, 0.2), box(6.5, 0.012, 2.6, 0, 0.104, STEP.back - 0.05, 0x23304f), box(6.6, 0.014, 1.5, 0, 0.012, 1.6, 0x1c3c86),
    ...STEPS.flatMap(({ aside, high }) => [
      box(STEP.wide - 0.01, high - 0.03, STEP.deep, aside, high / 2, STEP.back, NAVY), box(STEP.wide, 0.035, STEP.deep + 0.03, aside, high - 0.0175, STEP.back, DARK),
      box(STEP.wide + 0.004, 0.014, 0.02, aside, high - 0.004, STEP.back + STEP.deep / 2 + 0.012, STEEL),
    ]),
  );

/** The frame that holds the wall, with lights along its top. */
export const frame = (): THREE.BufferGeometry => {
  const { wide, high, z, above } = WALL;
  const top = above + high;
  const truss = (from: [number, number, number], to: [number, number, number], across: [number, number][]): THREE.BufferGeometry[] => {
    const at = (f: number, [a, b]: [number, number]): [number, number, number] => {
      const upright = from[0] === to[0];
      return [from[0] + (to[0] - from[0]) * f + (upright ? a : 0), from[1] + (to[1] - from[1]) * f + (upright ? 0 : a), from[2] + b];
    };
    const count = Math.round(Math.hypot(to[0] - from[0], to[1] - from[1]) / 0.34);
    return [
      ...across.map(c => bone(at(0, c), at(1, c), 0.022, 0.022, STEEL, 8)),
      ...Array.from({ length: count }, (_, i) => bone(at(i / count, across[i % 2 ? 0 : 1]), at((i + 1) / count, across[i % 2 ? 1 : 0]), 0.01, 0.01, STEEL, 5)),
    ];
  };
  const corners: [number, number][] = [[-0.11, 0.11], [0.11, 0.11], [-0.11, -0.11], [0.11, -0.11]];
  return merged(
    box(wide, high, 0.05, 0, above + high / 2, z - 0.03, NAVY),
    ...[-1, 1].flatMap(s => [...truss([s * (wide / 2 + 0.16), 0.05, z], [s * (wide / 2 + 0.16), top + 0.42, z], corners), box(0.5, 0.05, 0.6, s * (wide / 2 + 0.16), 0.025, z, DARK), box(0.34, 0.16, 0.3, s * (wide / 2 + 0.16), 0.13, z - 0.3, 0x30343d)]),
    ...truss([-wide / 2 - 0.16, top + 0.28, z], [wide / 2 + 0.16, top + 0.28, z], corners),
    ...POLES.flatMap(({ x, top: tip }) => [bone([x, 0, z - 0.55], [x, tip + 0.1, z - 0.55], 0.035, 0.024, 0xe6e9ee, 12), ball(0.05, x, tip + 0.13, z - 0.55, GOLD, 12), box(0.5, 0.08, 0.5, x, 0.04, z - 0.55, 0x30343d)]),
    ...lamps(0.13, DARK),
  );
};
/** Lights on the frame, or only their bright fronts. */
function lamps(long: number, color: number): THREE.BufferGeometry[] {
  return [-3.4, -2.1, -0.7, 0.7, 2.1, 3.4].map(x => painted(new THREE.CylinderGeometry(0.1, 0.08, long, 16).rotateX(Math.PI / 2).translate(0, 0, long === 0.13 ? 0 : 0.07).rotateX(0.55).translate(x, WALL.above + WALL.high + 0.12, WALL.z + 0.3), color));
}
export const beams = (): THREE.BufferGeometry => merged(...lamps(0.012, 0xffffff));

/** A fence of steel bars, along +x from 0. */
const fence = (long: number): THREE.BufferGeometry[] => {
  const parts = Math.round(long / 2.1);
  const one = long / parts;
  return Array.from({ length: parts }, (_, i) => [
    ...[0.18, 1.08].map(y => bone([i * one + 0.04, y, 0], [(i + 1) * one - 0.04, y, 0], 0.019, 0.019, STEEL, 8)), ...[0.04, one - 0.04].map(x => bone([i * one + x, 0, 0], [i * one + x, 1.08, 0], 0.019, 0.019, STEEL, 8)),
    ...Array.from({ length: 13 }, (_, k) => bone([i * one + 0.04 + ((k + 1) / 14) * (one - 0.08), 0.18, 0], [i * one + 0.04 + ((k + 1) / 14) * (one - 0.08), 1.08, 0], 0.007, 0.007, STEEL, 5)),
    ...[0.3, one - 0.3].map(x => box(0.05, 0.03, 0.56, i * one + x, 0.015, 0, STEEL)),
  ]).flat();
};
/** Puts something that runs along +x between two places. */
export const between = ([[ax, az], [bx, bz]]: (typeof SIDES)[number]): { long: number; turn: number; x: number; z: number } => ({ long: Math.hypot(bx - ax, bz - az), turn: Math.atan2(-(bz - az), bx - ax), x: ax, z: az });

/** What stands on the snow: fences, the rope, a table with a cloth, the loudspeakers and the camera for television. */
export const around = (gathering: Gathering): THREE.BufferGeometry =>
  merged(
    ...fencesOf(gathering).flatMap(f => {
      const { long, turn, x, z } = between(f);
      return fence(long).map(g => g.rotateY(turn).translate(x, 0, z));
    }),
    ...ROPE.flatMap(([x, z]) => [bone([x, 0.02, z], [x, 0.84, z], 0.02, 0.02, STEEL, 10), painted(new THREE.CylinderGeometry(0.13, 0.15, 0.03, 20).translate(x, 0.015, z), DARK), ball(0.034, x, 0.86, z, GOLD, 12)]),
    ...ROPE.slice(1).flatMap(([x, z], i) => {
      const [fromX, fromZ] = ROPE[i];
      const at = (f: number): [number, number, number] => [fromX + (x - fromX) * f, 0.79 - 0.15 * (1 - (f * 2 - 1) ** 2), fromZ + (z - fromZ) * f];
      return Array.from({ length: 8 }, (_, k) => bone(at(k / 8), at((k + 1) / 8), 0.014, 0.014, 0xb5182a, 7));
    }),
    soft(1.3, 0.76, 0.56, TABLE.x, 0.38, TABLE.z, NAVY, 0.06), soft(1.36, 0.03, 0.62, TABLE.x, 0.775, TABLE.z, 0xf0f2f6, 0.3),
    ...[-1, 1].flatMap(s => [bone([s * 4.85, 0, -1.7], [s * 4.85, 1.7, -1.7], 0.022, 0.022, DARK, 8), ...[0, 2.1, 4.2].map(a => bone([s * 4.85, 0.5, -1.7], [s * 4.85 + Math.sin(a) * 0.42, 0, -1.7 + Math.cos(a) * 0.42], 0.014, 0.014, DARK, 6)), soft(0.42, 0.7, 0.38, s * 4.85, 2.0, -1.7, DARK, 0.1), box(0.35, 0.62, 0.01, s * 4.85, 2.0, -1.505, 0x2d313b)]),
    ...(gathering.television ? tripod() : []).map(g => g.rotateY(Math.PI + 0.72).translate(FILM.x, 0, FILM.z)),
  );
export const TABLE = { x: 3.45, z: -0.75 };
/** Where the television camera stands. */
export const FILM = { x: 4.35, z: 3.0 };

/** A camera for television on its tripod, looking along +z. */
function tripod(): THREE.BufferGeometry[] {
  return [
    ...[0.3, 2.4, 4.5].map(a => bone([0, 1.16, 0], [Math.sin(a) * 0.5, 0, Math.cos(a) * 0.5], 0.026, 0.018, DARK, 8)), soft(0.16, 0.1, 0.16, 0, 1.2, 0, 0x30343d), soft(0.15, 0.24, 0.42, 0, 1.4, -0.04, DARK, 0.2),
    bone([0, 1.42, 0.15], [0, 1.42, 0.44], 0.075, 0.095, 0x23262e, 18), box(0.21, 0.16, 0.05, 0, 1.42, 0.46, DARK), box(0.16, 0.11, 0.02, 0, 1.58, -0.16, 0x23262e), bone([-0.1, 1.2, -0.08], [-0.17, 1.13, -0.5], 0.012, 0.012, DARK, 7), bone([0.1, 1.2, -0.08], [0.17, 1.13, -0.5], 0.012, 0.012, DARK, 7),
    bone([0.05, 1.53, 0.2], [0.05, 1.56, 0.42], 0.022, 0.022, 0x6d7480, 9), box(0.03, 0.012, 0.012, 0.05, 1.53, 0.04, 0xff2a1c),
  ];
}

/** A cup with two handles, held by its stem at 0. */
export const cup = (): THREE.BufferGeometry => {
  const outline = [[0, -0.15], [0.075, -0.15], [0.078, -0.13], [0.05, -0.115], [0.02, -0.08], [0.017, 0], [0.026, 0.035], [0.022, 0.05], [0.06, 0.085], [0.098, 0.15], [0.112, 0.235], [0.118, 0.3], [0.111, 0.3], [0.1, 0.22], [0.06, 0.12], [0, 0.1]].map(([x, y]) => new THREE.Vector2(x, y));
  const handle = (s: number) => new THREE.TorusGeometry(0.062, 0.009, 8, 20, Math.PI * 1.15).rotateZ(s > 0 ? -Math.PI / 2 - 0.1 : Math.PI / 2 - 0.1).translate(s * 0.108, 0.2, 0);
  return merged(...[new THREE.LatheGeometry(outline, 40), handle(1), handle(-1)].map(g => painted(g, 0xffffff)));
};
/** Flowers in paper, held at 0. */
export const flowers = (): THREE.BufferGeometry => {
  const heads = Array.from({ length: 17 }, (_, i) => {
    const [a, r] = [i * 2.4, Math.sqrt(i / 17) * 0.1];
    return { x: Math.sin(a) * r, z: Math.cos(a) * r, y: 0.24 - r * r * 4, color: [0xd92b3f, 0xf7f3ea, 0xf0b429, 0xe86a8a][i % 4] };
  });
  return merged(
    painted(new THREE.CylinderGeometry(0.11, 0.022, 0.27, 20, 1, true).translate(0, 0.075, 0), 0xeef1f5), painted(new THREE.ConeGeometry(0.112, 0.2, 18).rotateX(Math.PI).translate(0, 0.105, 0), 0x2f6b36), bone([0, -0.14, 0], [0, -0.03, 0], 0.014, 0.018, 0x3f7f45, 9),
    ...heads.flatMap(({ x, y, z, color }) => [ball(0.033, x, y, z, color, 9), ball(0.013, x, y + 0.026, z, 0xf2d06a, 6)]), ...[0.4, 1.7, 3, 4.2, 5.4].map(a => painted(new THREE.SphereGeometry(0.04, 8, 6).scale(0.5, 1.5, 0.3).rotateZ(-Math.sin(a) * 0.7).rotateX(Math.cos(a) * 0.7).translate(Math.sin(a) * 0.115, 0.2, Math.cos(a) * 0.115), 0x3f8a48)),
  );
};
/** A ribbon around the neck. The medal hangs at 0, in front of the chest. */
export const ribbon = (): THREE.BufferGeometry =>
  merged(...[-1, 1].map(s => {
    // From the medal up over the chest and around the neck.
    const line = [[0.004, 0.035, 0.004], [0.032, 0.12, 0.0], [0.064, 0.2, -0.022], [0.082, 0.262, -0.075], [0.088, 0.3, -0.13], [0.084, 0.325, -0.19], [0.05, 0.34, -0.245], [0, 0.345, -0.262]];
    const position: number[] = [];
    line.slice(1).forEach(([x, y, z], i) => {
      const [fx, fy, fz] = line[i];
      const [a, b, c, d] = [[fx - 0.013, fy, fz], [fx + 0.013, fy, fz], [x - 0.013, y, z], [x + 0.013, y, z]];
      for (const p of s > 0 ? [a, b, c, c, b, d] : [a, c, b, c, d, b]) position.push(p[0] * s, p[1], p[2]);
    });
    const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.computeVertexNormals();
    return painted(geometry, 0x1a4aa6);
  }));
export const medal = (): THREE.BufferGeometry => merged(...[new THREE.CylinderGeometry(0.046, 0.046, 0.008, 32).rotateX(Math.PI / 2), new THREE.TorusGeometry(0.044, 0.005, 8, 32), new THREE.TorusGeometry(0.01, 0.003, 6, 12).translate(0, 0.053, 0)].map(g => painted(g, 0xffffff)));
export const microphone = (): THREE.BufferGeometry => merged(bone([0, -0.1, 0], [0, 0.06, 0], 0.014, 0.019, DARK, 12), ball(0.03, 0, 0.085, 0, 0x6d7480, 14), box(0.06, 0.05, 0.06, 0, 0.03, 0, 0xcf2338));

/** A pair of skis that stand upright, base to base, as winners show them: where each one is. `at` is where their tails touch the ground. */
export function pairOf(at: THREE.Vector3, { long, nordic, size }: Look, tilt: number): THREE.Matrix4[] {
  const scale = ((nordic ? (long ?? NORDIC) / NORDIC : (long ?? 1.72) / SKI) * size);
  const up = (nordic ? 0.86 : 0.81) * scale;
  const lean = new THREE.Matrix4().makeRotationZ(tilt);
  return [1, -1].map(front =>
    new THREE.Matrix4().makeTranslation(at.x, at.y, at.z).multiply(lean)
      .multiply(new THREE.Matrix4().makeBasis(new THREE.Vector3(-front, 0, 0), new THREE.Vector3(0, 0, front), new THREE.Vector3(0, 1, 0)).setPosition(0, up, front * 0.004)),
  );
}
