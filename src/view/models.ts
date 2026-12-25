import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { EnemyKind, TowerKind } from '../sim/types';

/*
 * Every model is baked into two or three meshes with vertex colors, so a big
 * swarm stays cheap to draw. Models face +z and stand on y = 0.
 *
 * Towers have a still 'base' and a turning 'head'.
 * Enemies have a 'body' and two limb sets, 'limbsA' and 'limbsB', that move in turn.
 */

type Vec = [number, number, number];

interface Part {
  geometry: THREE.BufferGeometry;
  color: number;
  at?: Vec;
  turn?: Vec;
  scale?: Vec;
}

export const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45 });
export const icyMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true,
  color: 0x9fd8ff,
  emissive: 0x2f8fe0,
  emissiveIntensity: 0.75,
  roughness: 0.2,
});

function bake(parts: Part[]): THREE.BufferGeometry {
  const color = new THREE.Color();
  const matrix = new THREE.Matrix4();
  const pieces = parts.map(({ geometry, color: hex, at = [0, 0, 0], turn = [0, 0, 0], scale = [1, 1, 1] }) => {
    const piece = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    piece.deleteAttribute('uv');
    matrix.compose(
      new THREE.Vector3(...at),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)),
      new THREE.Vector3(...scale),
    );
    piece.applyMatrix4(matrix);
    color.set(hex);
    const count = piece.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) color.toArray(colors, i * 3);
    piece.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return piece;
  });
  return mergeGeometries(pieces);
}

const ball = (r: number) => new THREE.SphereGeometry(r, 16, 12);
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const tube = (top: number, bottom: number, h: number, sides = 20) => new THREE.CylinderGeometry(top, bottom, h, sides);
const FORWARD: Vec = [Math.PI / 2, 0, 0];

const GOLD = 0xffc83d;

// ---------- Towers ----------

interface TowerGeometry {
  base: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  /** Height the head turns at. */
  pivot: number;
}

/** One gold bead per upgrade, on the front of the base. */
function beads(level: number, y: number, z: number): Part[] {
  return Array.from({ length: level }, (_, i) => ({
    geometry: ball(0.065),
    color: GOLD,
    at: [(i - (level - 1) / 2) * 0.18, y, z] as Vec,
  }));
}

function toothpickLauncher(level: number): TowerGeometry {
  const cork = 0xd9a56b;
  const base = [
    { geometry: tube(0.36, 0.42, 0.34), color: cork, at: [0, 0.17, 0] as Vec },
    { geometry: tube(0.1, 0.1, 0.3), color: 0x6e4a30, at: [0, 0.45, 0] as Vec },
    ...beads(level, 0.2, 0.4),
  ];
  const head: Part[] = [];
  const barrels = level === 2 ? [-0.2, 0.2] : [0];
  for (const x of barrels) {
    head.push({ geometry: box(0.36, 0.34, 0.62), color: 0xe23d3d, at: [x, 0, 0] });
    head.push({ geometry: box(0.37, 0.1, 0.63), color: 0xfff3df, at: [x, 0, 0] });
    if (level > 0) head.push({ geometry: box(0.4, 0.38, 0.08), color: GOLD, at: [x, 0, 0.28] });
    for (const [dx, dy] of [[-0.09, 0.08], [0.09, 0.08], [-0.09, -0.08], [0.09, -0.08], [0, 0]]) {
      head.push({ geometry: tube(0.022, 0.022, 0.5, 6), color: 0xf3d9a4, at: [x + dx, dy, 0.45], turn: FORWARD });
      head.push({ geometry: new THREE.ConeGeometry(0.022, 0.1, 6), color: 0xc99a5b, at: [x + dx, dy, 0.75], turn: FORWARD });
    }
  }
  return { base: bake(base), head: bake(head), pivot: 0.72 };
}

function popcornPopper(level: number): TowerGeometry {
  const base = [
    { geometry: tube(0.4, 0.44, 0.16), color: 0x3b3f4c, at: [0, 0.08, 0] as Vec },
    { geometry: tube(0.12, 0.2, 0.2), color: 0x6b7284, at: [0, 0.25, 0] as Vec },
    ...beads(level, 0.1, 0.43),
  ];
  const tilt = 0.45;
  const spin = (local: Vec): Vec => {
    const v = new THREE.Vector3(...local).applyAxisAngle(new THREE.Vector3(1, 0, 0), tilt);
    return [v.x, v.y, v.z];
  };
  const head: Part[] = [];
  const size = 0.34 + level * 0.035;
  // A striped bucket, one slat per stripe.
  const slats = 12;
  for (let i = 0; i < slats; i++) {
    const angle = (i / slats) * Math.PI * 2;
    const geometry = new THREE.CylinderGeometry(size, size * 0.75, 0.6, 3, 1, false, angle, (Math.PI * 2) / slats);
    head.push({ geometry, color: i % 2 ? 0xfff6e6 : 0xd9312f, at: spin([0, 0.1, 0]), turn: [tilt, 0, 0] });
  }
  head.push({
    geometry: new THREE.TorusGeometry(size, 0.035, 8, 28),
    color: level > 0 ? GOLD : 0xfff6e6,
    at: spin([0, 0.4, 0]),
    turn: [Math.PI / 2 + tilt, 0, 0],
  });
  const kernels = 9 + level * 6;
  for (let i = 0; i < kernels; i++) {
    const angle = i * 2.4;
    const r = size * 0.85 * Math.sqrt(i / kernels);
    const lift = 0.44 + (1 - r / size) * (0.12 + level * 0.07);
    const color = i % 3 === 0 ? 0xffe08a : 0xfff8e4;
    head.push({ geometry: new THREE.IcosahedronGeometry(0.105, 0), color, at: spin([Math.cos(angle) * r, lift, Math.sin(angle) * r]), turn: [i, i * 2, 0] });
  }
  return { base: bake(base), head: bake(head), pivot: 0.5 };
}

function iceCubeTray(level: number): TowerGeometry {
  const base = [
    { geometry: tube(0.36, 0.42, 0.14), color: 0x2d5f8f, at: [0, 0.07, 0] as Vec },
    { geometry: tube(0.09, 0.13, 0.4), color: 0x9cc7e8, at: [0, 0.3, 0] as Vec },
    ...beads(level, 0.1, 0.4),
  ];
  const tilt = 0.95;
  const place = (x: number, y: number, z: number): Vec => {
    const v = new THREE.Vector3(x, y, z).applyAxisAngle(new THREE.Vector3(1, 0, 0), tilt);
    return [v.x, v.y, v.z];
  };
  const head: Part[] = [
    { geometry: box(0.76, 0.14, 0.56), color: 0x2f7fd6, at: place(0, 0, 0), turn: [tilt, 0, 0] },
    { geometry: box(0.82, 0.05, 0.62), color: 0x74b5f2, at: place(0, 0.07, 0), turn: [tilt, 0, 0] },
  ];
  const cube = 0.17 + level * 0.02;
  for (const x of [-0.24, 0, 0.24]) {
    for (const z of [-0.13, 0.13]) {
      head.push({ geometry: box(cube, cube, cube), color: 0xd9f4ff, at: place(x, 0.15, z), turn: [tilt, x * 0.5, 0] });
    }
  }
  for (let i = 0; i < level * 3; i++) {
    const x = [0, -0.36, 0.36, -0.18, 0.18, 0][i];
    const z = [-0.32, -0.24, -0.24, -0.34, -0.34, -0.2][i];
    head.push({ geometry: new THREE.ConeGeometry(0.075, 0.34 + level * 0.05, 5), color: 0xa8e6ff, at: place(x, 0.1, z), turn: [-0.25, 0, -x] });
  }
  return { base: bake(base), head: bake(head), pivot: 0.62 };
}

function chiliBlowgun(level: number): TowerGeometry {
  const wood = 0xc48a52;
  const base: Part[] = [0, 1, 2].map(i => {
    const angle = (i / 3) * Math.PI * 2 + Math.PI / 6;
    return {
      geometry: tube(0.035, 0.05, 0.85, 8),
      color: wood,
      at: [Math.sin(angle) * 0.2, 0.38, Math.cos(angle) * 0.2],
      turn: [-Math.cos(angle) * 0.5, 0, Math.sin(angle) * 0.5],
    };
  });
  base.push({ geometry: tube(0.13, 0.13, 0.12), color: 0x6e4a30, at: [0, 0.74, 0] }, ...beads(level, 0.74, 0.14));
  const reach = 1 + level * 0.14;
  const head: Part[] = [
    { geometry: tube(0.085, 0.085, reach, 14), color: 0x8fbf4d, at: [0, 0, 0.18], turn: FORWARD },
    { geometry: tube(0.1, 0.1, 0.06, 14), color: 0x5f8f2c, at: [0, 0, 0.18 - reach * 0.25], turn: FORWARD },
    { geometry: tube(0.1, 0.1, 0.06, 14), color: 0x5f8f2c, at: [0, 0, 0.18 + reach * 0.25], turn: FORWARD },
    // The loaded chili pokes out of the front.
    { geometry: new THREE.ConeGeometry(0.095, 0.42, 14), color: 0xf0261a, at: [0, 0, 0.36 + reach / 2], turn: FORWARD },
    { geometry: ball(0.15), color: 0xf0261a, at: [0, 0, 0.12 - reach / 2], scale: [1, 1, 1.5] },
    { geometry: tube(0.03, 0.05, 0.2, 8), color: 0x3f8a2e, at: [0, 0.05, -0.16 - reach / 2], turn: [1.2, 0, 0] },
  ];
  if (level > 0) {
    head.push({ geometry: tube(0.06, 0.06, 0.34, 12), color: 0x2c2f3a, at: [0, 0.17, 0.05], turn: FORWARD });
    head.push({ geometry: ball(0.062), color: 0x7fe0ff, at: [0, 0.17, 0.22] });
  }
  if (level === 2) {
    for (const z of [0.02, 0.34]) head.push({ geometry: tube(0.11, 0.11, 0.07, 14), color: GOLD, at: [0, 0, z], turn: FORWARD });
    for (const x of [-0.15, 0.15]) head.push({ geometry: new THREE.ConeGeometry(0.06, 0.4, 10), color: 0xff7a1a, at: [x, 0, 0.35], turn: FORWARD });
  }
  return { base: bake(base), head: bake(head), pivot: 0.88 };
}

const TOWER_BUILDERS: Record<TowerKind, (level: number) => TowerGeometry> = {
  arrow: toothpickLauncher,
  cannon: popcornPopper,
  frost: iceCubeTray,
  sniper: chiliBlowgun,
};

// ---------- Enemies ----------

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
  boss: rat,
};

/** Height of the health bar above the counter. */
export const BAR_HEIGHT: Record<EnemyKind, number> = { normal: 0.85, fast: 0.7, armored: 0.95, swarm: 0.95, boss: 1.65 };

// ---------- Assembly ----------

const cache = new Map<string, TowerGeometry | EnemyGeometry>();

function cached<T extends TowerGeometry | EnemyGeometry>(key: string, make: () => T): T {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key) as T;
}

function part(name: string, geometry: THREE.BufferGeometry): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function towerModel(kind: TowerKind, level: 0 | 1 | 2): THREE.Group {
  const { base, head, pivot } = cached(`${kind}${level}`, () => TOWER_BUILDERS[kind](level));
  const model = new THREE.Group();
  model.name = 'model';
  const top = part('head', head);
  top.position.y = pivot;
  model.add(part('base', base), top);
  return model;
}

export function enemyModel(kind: EnemyKind): THREE.Group {
  const { body, limbsA, limbsB } = cached(kind, ENEMY_BUILDERS[kind]);
  const model = new THREE.Group();
  model.name = 'model';
  const parts = [part('body', body), part('limbsA', limbsA), part('limbsB', limbsB)];
  if (kind === 'swarm') for (const p of parts) p.position.y = FLY_HEIGHT;
  model.add(...parts);
  return model;
}
