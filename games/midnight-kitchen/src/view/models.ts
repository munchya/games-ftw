import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { EnemyKind } from '../sim/types';
import { bake, ball, box, cached, FORWARD, type Part, solid, tube, type Vec } from './bake';

/*
 * The bugs. They face +z and stand on y = 0, and have a 'body' and two limb
 * sets, 'limbsA' and 'limbsB', that move in turn.
 */

/** Clear enough to see who is inside. */
const cubeMaterial = new THREE.MeshPhysicalMaterial({
  color: 0xc8edff,
  emissive: 0x2a93e6,
  emissiveIntensity: 0.35,
  roughness: 0.05,
  clearcoat: 1,
  transparent: true,
  opacity: 0.4,
  depthWrite: false,
});

interface EnemyGeometry {
  body: THREE.BufferGeometry;
  limbsA: THREE.BufferGeometry;
  limbsB: THREE.BufferGeometry;
}

/** Six legs split into two sets of three that step in turn, like a real insect. */
function sixLegs(color: number, spread: number, y: number, gap: number, thickness = 0.035): Pick<EnemyGeometry, 'limbsA' | 'limbsB'> {
  const sets: [Part[], Part[]] = [[], []];
  [-1, 0, 1].forEach((row, i) => {
    for (const side of [-1, 1]) {
      const set = sets[(i + (side > 0 ? 1 : 0)) % 2];
      const splay = -row * side * 0.45;
      set.push({ geometry: box(spread, thickness, thickness), color, at: [side * spread * 0.55, y * 0.75, row * gap], turn: [0, splay, side * -0.55] });
    }
  });
  return { limbsA: bake(sets[0]), limbsB: bake(sets[1]) };
}

function eyes(x: number, y: number, z: number, r: number): Part[] {
  return [-1, 1].flatMap(side => [
    { geometry: ball(r), color: 0xffffff, at: [side * x, y, z] as Vec },
    { geometry: ball(r * 0.55), color: 0x111111, at: [side * x, y + r * 0.1, z + r * 0.62] as Vec },
  ]);
}

function feelers(color: number, length: number, y: number, z: number, spread: number): Part[] {
  return [-1, 1].map(side => ({
    geometry: tube(0.012, 0.018, length, 6),
    color,
    at: [side * (0.06 + Math.sin(spread) * length * 0.4), y + length * 0.25, z + length * 0.35] as Vec,
    turn: [0.95, 0, -side * spread] as Vec,
  }));
}

function ant(): EnemyGeometry {
  const c = 0x3b2036;
  return {
    body: bake([
      { geometry: ball(0.21), color: c, at: [0, 0.27, -0.27], scale: [1, 0.9, 1.25] },
      { geometry: ball(0.12), color: 0x512c49, at: [0, 0.25, 0.02] },
      { geometry: ball(0.17), color: c, at: [0, 0.3, 0.25] },
      ...eyes(0.09, 0.37, 0.35, 0.06),
      ...feelers(c, 0.3, 0.42, 0.3, 0.5),
    ]),
    ...sixLegs(0x2a1626, 0.36, 0.22, 0.13),
  };
}

function cockroach(): EnemyGeometry {
  return {
    body: bake([
      { geometry: ball(0.27), color: 0x7a2618, at: [0, 0.17, -0.08], scale: [0.85, 0.42, 1.65] },
      { geometry: box(0.02, 0.02, 0.6), color: 0x3a0f0a, at: [0, 0.285, -0.14] },
      { geometry: ball(0.17), color: 0xc9713a, at: [0, 0.19, 0.3], scale: [1.1, 0.6, 0.8] },
      ...eyes(0.09, 0.24, 0.42, 0.055),
      ...feelers(0x3a0f0a, 0.55, 0.24, 0.4, 0.45),
    ]),
    ...sixLegs(0x3a0f0a, 0.38, 0.16, 0.2, 0.03),
  };
}

function beetle(): EnemyGeometry {
  return {
    body: bake([
      { geometry: ball(0.36), color: 0x16996f, at: [0, 0.26, -0.08], scale: [1, 0.85, 1.12] },
      { geometry: box(0.025, 0.03, 0.62), color: 0x0a3d30, at: [0, 0.555, -0.1] },
      ...[-0.17, 0.17].flatMap(x => [-0.22, 0.08].map(z => ({ geometry: ball(0.075), color: 0xb6f05c, at: [x, 0.47, z] as Vec, scale: [1, 0.6, 1] as Vec }))),
      { geometry: ball(0.2), color: 0x12343a, at: [0, 0.23, 0.33] },
      { geometry: new THREE.ConeGeometry(0.07, 0.4, 10), color: 0x12343a, at: [0, 0.42, 0.52], turn: [0.6, 0, 0] },
      ...eyes(0.12, 0.3, 0.46, 0.06),
    ]),
    ...sixLegs(0x12343a, 0.48, 0.2, 0.18, 0.055),
  };
}

const FLY_HEIGHT = 0.55;

function fruitFly(): EnemyGeometry {
  const wing = (side: number) =>
    bake([{ geometry: ball(0.13), color: 0xe6f4ff, at: [side * 0.16, 0.04, -0.06], turn: [0, side * 0.4, 0], scale: [1.35, 0.1, 0.75] }]);
  return {
    body: bake([
      { geometry: ball(0.12), color: 0xf2b632, at: [0, 0, -0.08], scale: [0.9, 0.9, 1.4] },
      { geometry: tube(0.105, 0.105, 0.035, 14), color: 0x5a3a10, at: [0, 0, -0.12], turn: FORWARD },
      { geometry: ball(0.09), color: 0x8a5a1c, at: [0, 0.02, 0.11] },
      ...[-1, 1].map(side => ({ geometry: ball(0.065), color: 0xff2e2e, at: [side * 0.06, 0.05, 0.16] as Vec })),
    ]),
    limbsA: wing(-1),
    limbsB: wing(1),
  };
}

/** A pale night moth with broad wings and feathery feelers. */
function moth(): EnemyGeometry {
  const wing = (side: number) =>
    bake([
      { geometry: ball(0.2), color: 0xd9c7e8, at: [side * 0.25, 0.03, 0.06], turn: [0, side * 0.5, 0], scale: [1.35, 0.08, 0.95] },
      { geometry: ball(0.15), color: 0xb79bd0, at: [side * 0.21, 0.02, -0.17], turn: [0, side * -0.4, 0], scale: [1.2, 0.08, 0.95] },
      { geometry: ball(0.055), color: 0x5b3a78, at: [side * 0.32, 0.045, 0.08], scale: [1, 0.2, 1], glow: 0.6 },
    ]);
  return {
    body: bake([
      { geometry: ball(0.1), color: 0xf3e9d8, at: [0, 0, -0.1], scale: [0.85, 0.85, 1.9] },
      { geometry: ball(0.12), color: 0xfff8ea, at: [0, 0.02, 0.1], rough: 0.95 },
      ...eyes(0.065, 0.05, 0.19, 0.045),
      ...feelers(0x8a6fa8, 0.26, 0.08, 0.16, 0.7),
    ]),
    limbsA: wing(-1),
    limbsB: wing(1),
  };
}

/** The two limb sets are its eye stalks, which sway as it glides along. */
function snail(): EnemyGeometry {
  const skin = 0xc9a878;
  const stalk = (side: number) =>
    bake([
      { geometry: tube(0.025, 0.04, 0.32, 8), color: skin, at: [side * 0.1, 0.42, 0.42], turn: [0.35, 0, side * -0.25] },
      { geometry: ball(0.065), color: 0xffffff, at: [side * 0.14, 0.59, 0.48] },
      { geometry: ball(0.035), color: 0x111111, at: [side * 0.14, 0.6, 0.53] },
    ]);
  const coil: Part[] = [-1, 1].flatMap(side =>
    [0.27, 0.17, 0.08].map((r, i) => ({
      geometry: new THREE.TorusGeometry(r, 0.035, 8, 24),
      color: i % 2 ? 0xff9ec4 : 0xffd6e6,
      at: [side * (0.17 + i * 0.035), 0.45, -0.1] as Vec,
      turn: [0, Math.PI / 2, 0] as Vec,
      glow: 0.25,
    })),
  );
  return {
    body: bake([
      { geometry: ball(0.2), color: skin, at: [0, 0.1, 0.02], scale: [0.95, 0.5, 2.5], rough: 0.25 },
      { geometry: ball(0.16), color: skin, at: [0, 0.24, 0.36], rough: 0.25 },
      { geometry: ball(0.36), color: 0xd8508a, at: [0, 0.45, -0.1], scale: [0.62, 1, 1], rough: 0.25 },
      ...coil,
    ]),
    limbsA: stalk(-1),
    limbsB: stalk(1),
  };
}

function spider(): EnemyGeometry {
  const dark = 0x2b2440;
  const sets: [Part[], Part[]] = [[], []];
  [-1.5, -0.5, 0.5, 1.5].forEach((row, i) => {
    for (const side of [-1, 1]) {
      const set = sets[(i + (side > 0 ? 1 : 0)) % 2];
      const splay = -row * side * 0.42;
      // A thigh going up and a shin coming down.
      set.push(
        { geometry: box(0.34, 0.045, 0.045), color: dark, at: [side * 0.24, 0.33, row * 0.12], turn: [0, splay, side * 0.6] },
        { geometry: box(0.42, 0.035, 0.035), color: 0x4a3d6b, at: [side * 0.5, 0.22, row * 0.24], turn: [0, splay, side * -1.05] },
      );
    }
  });
  return {
    body: bake([
      { geometry: ball(0.27), color: dark, at: [0, 0.36, -0.24], scale: [1, 0.9, 1.15] },
      { geometry: ball(0.09), color: 0xb7ff4a, at: [0, 0.57, -0.26], scale: [0.7, 0.35, 1.5], glow: 0.7 },
      { geometry: ball(0.17), color: 0x3a3054, at: [0, 0.29, 0.12] },
      ...eyes(0.07, 0.36, 0.24, 0.055),
      ...eyes(0.13, 0.31, 0.2, 0.035),
    ]),
    limbsA: bake(sets[0]),
    limbsB: bake(sets[1]),
  };
}

function rat(): EnemyGeometry {
  const fur = 0x8a8f9e;
  const pink = 0xff9fb0;
  const tail: Part[] = Array.from({ length: 9 }, (_, i) => ({
    geometry: ball(0.085 - i * 0.006),
    color: pink,
    at: [Math.sin(i * 0.6) * 0.16, 0.3 - i * 0.015, -0.85 - i * 0.11] as Vec,
    scale: [1, 1, 1.3] as Vec,
  }));
  const feet = (corners: [number, number][]) =>
    bake(corners.map(([x, z]) => ({ geometry: ball(0.14), color: pink, at: [x, 0.09, z] as Vec, scale: [0.8, 0.6, 1.4] as Vec })));
  return {
    body: bake([
      { geometry: ball(0.52), color: fur, at: [0, 0.55, -0.3], scale: [1, 0.95, 1.25] },
      { geometry: ball(0.34), color: 0xb9bdc9, at: [0, 0.42, 0.05], scale: [1, 0.85, 1.1] },
      { geometry: ball(0.34), color: fur, at: [0, 0.68, 0.45] },
      { geometry: new THREE.ConeGeometry(0.22, 0.45, 16), color: 0xa3a7b5, at: [0, 0.62, 0.82], turn: FORWARD },
      { geometry: ball(0.075), color: 0xff5f7e, at: [0, 0.62, 1.05] },
      { geometry: box(0.13, 0.13, 0.04), color: 0xffffff, at: [0, 0.48, 0.86] },
      ...[-1, 1].flatMap(side => [
        { geometry: ball(0.2), color: fur, at: [side * 0.29, 1, 0.34] as Vec, scale: [1, 1, 0.35] as Vec },
        { geometry: ball(0.14), color: pink, at: [side * 0.29, 1, 0.39] as Vec, scale: [1, 1, 0.3] as Vec },
      ]),
      ...eyes(0.16, 0.82, 0.68, 0.085),
      ...tail,
    ]),
    limbsA: feet([[-0.32, 0.3], [0.36, -0.6]]),
    limbsB: feet([[0.32, 0.3], [-0.36, -0.6]]),
  };
}

const ENEMY_BUILDERS: Record<EnemyKind, () => EnemyGeometry> = {
  normal: ant,
  fast: cockroach,
  armored: beetle,
  swarm: fruitFly,
  moth,
  snail,
  spider,
  boss: rat,
};

/** Height of the health bar above the counter. */
export const BAR_HEIGHT: Record<EnemyKind, number> = { normal: 0.85, fast: 0.7, armored: 0.95, swarm: 0.95, moth: 1.05, snail: 1.05, spider: 0.95, boss: 1.65 };

/** Bugs that fly instead of walk. */
export const FLIES: ReadonlySet<EnemyKind> = new Set<EnemyKind>(['swarm', 'moth']);

/** Size of the ice cube a frozen bug sits in, and the height of its middle. */
const CUBE: Record<EnemyKind, [size: number, height: number]> = {
  normal: [0.72, 0.3],
  fast: [0.8, 0.26],
  armored: [0.95, 0.36],
  swarm: [0.42, 0.55],
  moth: [0.7, 0.55],
  snail: [1.05, 0.42],
  spider: [1.05, 0.36],
  boss: [1.6, 0.66],
};

/** The cube a frozen bug sits in; hidden until then. */
export function iceCube(kind: EnemyKind): THREE.Mesh {
  const [size, height] = CUBE[kind];
  const cube = solid('ice', cached('ice cube', () => new RoundedBoxGeometry(1, 0.85, 1, 2, 0.1)), cubeMaterial);
  cube.castShadow = false;
  cube.scale.setScalar(size);
  cube.position.y = height;
  cube.rotation.y = 0.35;
  cube.visible = false;
  return cube;
}

export function enemyModel(kind: EnemyKind): THREE.Group {
  const { body, limbsA, limbsB } = cached(`enemy ${kind}`, ENEMY_BUILDERS[kind]);
  const model = new THREE.Group();
  model.name = 'model';
  const parts = [solid('body', body), solid('limbsA', limbsA), solid('limbsB', limbsB)];
  if (FLIES.has(kind)) for (const p of parts) p.position.y = FLY_HEIGHT;
  model.add(...parts);
  return model;
}
