import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ShooterKind, TowerKind } from '../sim/types';
import { bake, ball, cached, FORWARD, iceMaterial, material, outline, type Part, solid, tube, type Vec } from './bake';

/*
 * The towers. Each stands on a plinth that shows its level, has a 'head' that
 * turns to the target, and moving parts inside the head that a pose function
 * drives from the time since the last shot. Models face +z and stand on y = 0.
 */

type Level = 0 | 1 | 2;

export interface TowerPose {
  /** Game seconds, for idle motion. */
  time: number;
  /** Game seconds since the last call. */
  dt: number;
  /** Infinity before the first shot. */
  sinceShot: number;
  /** 0 right after a shot, 1 when ready to fire. */
  loaded: number;
}

export interface TowerRig {
  model: THREE.Group;
  head: THREE.Group;
  pose(pose: TowerPose): void;
  dispose(): void;
}

/** Where shots leave a tower: height, distance in front of its middle, and sideways steps used in turn. */
interface Muzzle {
  height: number;
  reach: number;
  sides: number[];
}

const BRASS = { color: 0xe2a83a, metal: 1, rough: 0.24 };
const GOLD = { color: 0xffc23a, metal: 1, rough: 0.18 };
const STEEL = { color: 0xb4bdcc, metal: 1, rough: 0.3 };
const DARK = { color: 0x3a4052, metal: 0.85, rough: 0.38 };
const WOOD = { color: 0xb06a30, rough: 0.62, grain: 'wood' as const };
const DARK_WOOD = { color: 0x74401f, rough: 0.6, grain: 'wood' as const };
const LEATHER = { color: 0x6b3017, rough: 0.75 };
const CORD = { color: 0xe6cf9c, rough: 0.9 };
const paint = (color: number, rough = 0.32) => ({ color, rough, grain: 'paint' as const });

const TONES: Record<TowerKind, number> = { arrow: 0xff2410, cannon: 0xffa414, frost: 0x2aa8ff, sniper: 0x9be23c, mill: 0xd9c2ff, coffee: 0xff8a4a };

/** Deeper than the lights, as paint has to be to look rich. */
const BANDS: Record<TowerKind, number> = { arrow: 0xc8201a, cannon: 0xe08a0c, frost: 0x1668cc, sniper: 0x4f9a1e, mill: 0x5b4a72, coffee: 0x7a4426 };

const PIVOT: Record<TowerKind, number> = { arrow: 0.66, cannon: 0.42, frost: 0.5, sniper: 0.86, mill: 0.2, coffee: 0.2 };

/** How much larger than drawn everything above the plinth is, by level. */
const SIZE: Record<TowerKind, [number, number, number]> = {
  arrow: [1.5, 1.55, 1.5],
  cannon: [1.32, 1.32, 1.32],
  frost: [1.36, 1.36, 1.36],
  sniper: [1.42, 1.42, 1.42],
  mill: [1.3, 1.36, 1.42],
  coffee: [1.3, 1.36, 1.42],
};
/** The heads are drawn for a plinth this high, and stand on one that high. */
const DRAWN_TOP = 0.2;
const TOP = 0.32;
const raised = (kind: TowerKind, level: Level, y: number) => TOP + (y - DRAWN_TOP) * SIZE[kind][level];

export function muzzle(kind: ShooterKind, level: Level): Muzzle {
  const { height, reach, sides } = drawnMuzzle(kind, level);
  const size = SIZE[kind][level];
  return { height: raised(kind, level, height), reach: reach * size, sides: sides.map(side => side * size) };
}

function drawnMuzzle(kind: ShooterKind, level: Level): Muzzle {
  switch (kind) {
    case 'arrow':
      return { height: 0.7, reach: 0.72, sides: level === 2 ? [-0.16, 0.16] : [0] };
    case 'cannon':
      return { height: 1.05, reach: 0.34, sides: [0] };
    case 'frost':
      return { height: 1.12, reach: 0.12, sides: [0] };
    case 'sniper':
      return { height: 0.9, reach: 0.86 + level * 0.1, sides: [0] };
  }
}

// ---------- Shapes ----------

const rounded = (w: number, h: number, d: number, r = 0.04) => new RoundedBoxGeometry(w, h, d, 2, r);
const ring = (r: number, thickness: number, sides = 40) => new THREE.TorusGeometry(r, thickness, 8, sides);
const lathe = (profile: [number, number][], sides = 36) => new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), sides);
const FLAT: Vec = [Math.PI / 2, 0, 0];

/** `count` copies around the y axis. */
function around(count: number, make: (angle: number, i: number) => Part): Part[] {
  return Array.from({ length: count }, (_, i) => make((i / count) * Math.PI * 2, i));
}

/** A piece of popped corn: a few lumps grown together. */
export function popcornGeometry(size = 1): THREE.BufferGeometry {
  const lumps: [number, number, number, number, number][] = [
    [0, 0, 0, 0.62, 0xd69a3c], [0.42, 0.18, 0.1, 0.5, 0xf6dfa4], [-0.36, 0.26, 0.16, 0.52, 0xf2d084],
    [0.05, 0.42, -0.24, 0.5, 0xfff0c8], [-0.1, 0.1, 0.46, 0.44, 0xe8b654], [0.1, -0.3, -0.1, 0.36, 0xa8560e],
  ];
  return bake(lumps.map(([x, y, z, r, color]) => ({ geometry: new THREE.IcosahedronGeometry(r * size, 1), color, at: [x * size, y * size, z * size], rough: 0.8 })));
}

/** A chili along z with its tip in front, bent a little. */
function chiliParts(length: number, radius: number, glow = 0): Part[] {
  const body = new THREE.CylinderGeometry(0.004, radius, length, 14, 10).rotateX(Math.PI / 2);
  const at = body.getAttribute('position');
  for (let i = 0; i < at.count; i++) {
    const along = at.getZ(i) / length + 0.5;
    // Swells just after the stem, then tapers and curls up.
    const swell = 1 + 0.25 * Math.sin(Math.min(1, along * 2.2) * Math.PI);
    at.setXYZ(i, at.getX(i) * swell, at.getY(i) * swell + along ** 2 * radius * 0.9, at.getZ(i));
  }
  body.computeVertexNormals();
  return [
    { geometry: body, color: 0xf02314, rough: 0.16, glow },
    { geometry: ball(radius), color: 0xf02314, rough: 0.16, glow, at: [0, 0, -length / 2], scale: [1, 1, 0.6] },
    { geometry: tube(radius * 0.95, radius * 0.5, radius * 0.7, 10), color: 0x4f9a2c, rough: 0.5, at: [0, 0, -length / 2 - radius * 0.35], turn: [-Math.PI / 2, 0, 0] },
    { geometry: tube(radius * 0.16, radius * 0.26, radius * 2, 8), color: 0x3f7d22, rough: 0.5, at: [0, radius * 0.45, -length / 2 - radius * 1.3], turn: [-1.1, 0, 0] },
  ];
}

/** The chili the blowgun fires. */
export const chiliGeometry = () => cached('sniper chili', () => bake(chiliParts(0.36, 0.068, 0.25)));

/** Wood, then steel, then gold with a lit ring, so a level can be read from afar. The painted band shows the kind. */
function plinth(kind: TowerKind, level: Level): Part[] {
  const tone = TONES[kind];
  const body = [WOOD, DARK, { color: 0x2c3046, metal: 0.9, rough: 0.3 }][level];
  const post = [DARK_WOOD, STEEL, GOLD][level];
  const trim = [STEEL, BRASS, GOLD][level];
  const parts: Part[] = [
    // A foot, a painted drum, and a top plate that sticks out over it.
    { geometry: lathe([[0, 0], [0.49, 0], [0.5, 0.03], [0.485, 0.09], [0.44, 0.11], [0, 0.11]]), ...body },
    { geometry: tube(0.4, 0.43, 0.16, 40), ...paint(BANDS[kind]), at: [0, 0.18, 0] },
    { geometry: lathe([[0, 0.24], [0.43, 0.24], [0.455, 0.26], [0.45, 0.3], [0.41, TOP], [0, TOP]]), ...body },
    { geometry: ring(0.485, 0.016), ...trim, at: [0, 0.075, 0], turn: FLAT },
    { geometry: ring(0.445, 0.02), ...trim, at: [0, 0.27, 0], turn: FLAT },
    { geometry: ring(0.33, 0.014), ...trim, at: [0, TOP, 0], turn: FLAT },
    // Posts around the drum, bolted at both ends.
    ...around(10, a => ({ geometry: rounded(0.055, 0.15, 0.05, 0.015), ...post, at: [Math.sin(a) * 0.425, 0.175, Math.cos(a) * 0.425], turn: [0, a, 0] })),
    ...around(10, a => ({ geometry: ball(0.02), ...trim, at: [Math.sin(a) * 0.375, TOP, Math.cos(a) * 0.375] })),
  ];
  if (level > 0) parts.push(...around(20, a => ({ geometry: ball(0.017), ...trim, at: [Math.sin(a + 0.16) * 0.468, 0.1, Math.cos(a + 0.16) * 0.468] })));
  if (level === 2) {
    parts.push({ geometry: ring(0.41, 0.014), color: tone, glow: 1.9, at: [0, 0.115, 0], turn: FLAT });
    parts.push(...around(4, a => ({ geometry: rounded(0.15, 0.2, 0.09, 0.03), ...GOLD, at: [Math.sin(a + 0.785) * 0.45, 0.11, Math.cos(a + 0.785) * 0.45], turn: [0, a + 0.785, 0] })));
  }
  // One lit bead per level on the side the camera sees.
  for (let i = 0; i <= level; i++) {
    const a = (i - level / 2) * 0.26;
    parts.push({ geometry: ball(0.036), color: tone, glow: 2, rough: 0.2, at: [Math.sin(a) * 0.45, 0.18, Math.cos(a) * 0.45] });
  }
  return parts;
}

/** The blowgun's tripod, which stays put while the gun turns. */
function tripod(level: Level): Part[] {
  const wood = level ? DARK : DARK_WOOD;
  const metal = [BRASS, BRASS, GOLD][level];
  return around(3, a => {
    const [x, z] = [Math.sin(a + 0.52), Math.cos(a + 0.52)];
    return { geometry: tube(0.04, 0.058, 0.62, 10), ...wood, at: [x * 0.18, 0.44, z * 0.18], turn: [-z * 0.42, 0, x * 0.42] };
  }).concat(around(3, a => ({ geometry: ball(0.055), ...metal, at: [Math.sin(a + 0.52) * 0.3, 0.2, Math.cos(a + 0.52) * 0.3] })));
}

// ---------- Motion ----------

/** 0 to 1 in `attack` seconds, then falls back with a time constant of `decay`. */
export function kick(since: number, attack: number, decay: number): number {
  if (since < 0) return 0;
  return since < attack ? since / attack : Math.exp((attack - since) / decay);
}

/** A push that rings out: starts at 1 and swings through 0. */
const wobble = (since: number, speed: number, decay: number) => (since === Infinity ? 0 : Math.cos(since * speed) * Math.exp(-since / decay));

const smooth = (t: number) => t * t * (3 - 2 * t);

// ---------- Assembly ----------

function group(name: string, ...children: THREE.Object3D[]): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  g.add(...children);
  return g;
}

/** A lit part whose brightness changes; its material is its own. */
function lamp(geometry: THREE.BufferGeometry, color: number): { mesh: THREE.Mesh; set(strength: number): void } {
  const own = new THREE.MeshBasicMaterial();
  const base = new THREE.Color(color);
  const mesh = new THREE.Mesh(geometry, own);
  mesh.name = 'lamp';
  return { mesh, set: strength => own.color.copy(base).multiplyScalar(strength) };
}

type Motion = (pose: TowerPose) => void;
type Built = [parts: THREE.Object3D[], motion: Motion];

function toothpickLauncher(level: Level): Built {
  const twin = level === 2;
  const picks = [5, 6, 7][level];
  const frame = cached(`arrow frame ${level}`, () => {
    const wide = twin ? 0.36 : 0.25;
    return bake([
      { geometry: tube(0.17, 0.24, 0.1, 28), ...DARK, at: [0, -0.4, 0] },
      { geometry: tube(0.09, 0.13, 0.22, 20), ...STEEL, at: [0, -0.28, 0] },
      { geometry: rounded(wide * 2 + 0.06, 0.07, 0.2, 0.03), ...DARK, at: [0, -0.2, 0] },
      ...[-1, 1].flatMap((side): Part[] => [
        { geometry: rounded(0.05, 0.34, 0.17, 0.02), ...(level ? DARK : DARK_WOOD), at: [side * wide, -0.05, 0] },
        { geometry: tube(0.06, 0.06, 0.05, 18), ...(twin ? GOLD : BRASS), at: [side * (wide + 0.03), 0.02, 0], turn: [0, 0, Math.PI / 2] },
      ]),
    ]);
  });
  const body = cached(`arrow body ${level}`, () => {
    const width = twin ? 0.6 : 0.38;
    const parts: Part[] = [
      { geometry: rounded(width, 0.27, 0.4, 0.06), ...paint(0xcf1f17, 0.28), at: [0, 0, -0.1] },
      { geometry: rounded(width + 0.012, 0.06, 0.405, 0.025), ...paint(0xffe9c4, 0.35), at: [0, 0.01, -0.1] },
      // Cooling slots, a riveted lid and a leather strap over the back.
      ...[-1, 0, 1].map((i): Part => ({ geometry: rounded(width * 0.5, 0.018, 0.03, 0.006), color: 0x1a1218, rough: 0.8, at: [0, 0.137, 0.02 + i * 0.035] })),
      { geometry: rounded(width + 0.02, 0.285, 0.06, 0.02), ...LEATHER, at: [0, 0, -0.24] },
      ...[-1, 1].flatMap((side): Part[] => [-0.09, 0.09].map((y): Part => ({ geometry: ball(0.02), ...(level ? GOLD : BRASS), at: [side * (width / 2 - 0.03), y, 0.13] }))),
      { geometry: rounded(width + 0.03, 0.3, 0.05, 0.02), ...(level ? GOLD : BRASS), at: [0, 0, 0.1] },
      { geometry: rounded(width * 0.8, 0.2, 0.06, 0.02), ...DARK, at: [0, 0, -0.31] },
      // The tin it feeds from.
      { geometry: tube(0.135, 0.12, 0.2, 24), ...paint(0x1f7f8c, 0.3), at: [0, 0.2, -0.13] },
      { geometry: tube(0.137, 0.131, 0.07, 24), color: 0xffe9c4, rough: 0.7, at: [0, 0.2, -0.13] },
      { geometry: ring(0.124, 0.014, 28), ...(level ? GOLD : BRASS), at: [0, 0.12, -0.13], turn: FLAT },
      { geometry: ring(0.135, 0.018, 28), ...(level ? GOLD : BRASS), at: [0, 0.3, -0.13], turn: FLAT },
    ];
    for (let i = 0; i < 13; i++) {
      const a = i * 2.4;
      const r = 0.1 * Math.sqrt(i / 13);
      const at: Vec = [Math.cos(a) * r, 0.33 + (i % 4) * 0.012, -0.13 + Math.sin(a) * r];
      parts.push({ geometry: tube(0.008, 0.02, 0.18, 6), color: i % 3 ? 0xffdf9e : 0xe9b565, rough: 0.7, at, turn: [Math.sin(a) * 0.16, 0, -Math.cos(a) * 0.16] });
    }
    if (level > 0) parts.push(...[-1, 1].map((side): Part => ({ geometry: rounded(0.03, 0.14, 0.24, 0.012), ...STEEL, at: [side * (width / 2 + 0.01), 0.01, -0.12] })));
    return bake(parts);
  });
  const barrel = cached(`arrow barrel ${level}`, () => {
    const metal = level ? GOLD : BRASS;
    return bake([
      { geometry: tube(0.035, 0.035, 0.5, 12), ...DARK, at: [0, 0, 0.25], turn: FORWARD },
      ...[0.06, 0.3, 0.45].map((z, i): Part => ({ geometry: tube(0.115 - i * 0.004, 0.115 - i * 0.004, 0.035, 24), ...metal, at: [0, 0, z], turn: FORWARD })),
      ...around(picks, (a): Part => ({ geometry: tube(0.024, 0.024, 0.5, 8), color: 0xf0c47c, rough: 0.6, grain: 'wood', at: [Math.cos(a) * 0.08, Math.sin(a) * 0.08, 0.29], turn: FORWARD })),
      ...around(picks, (a): Part => ({ geometry: new THREE.ConeGeometry(0.02, 0.09, 8), color: 0xb9763a, rough: 0.6, at: [Math.cos(a) * 0.08, Math.sin(a) * 0.08, 0.585], turn: FORWARD })),
    ]);
  });
  const barrels = (twin ? [-0.16, 0.16] : [0]).map(x => {
    const mesh = solid('barrel', barrel);
    mesh.position.set(x, 0, 0.12);
    return mesh;
  });
  const gun = group('gun', solid('body', body), ...barrels);
  gun.position.y = 0.04;
  let spin = 0;
  return [
    [solid('frame', frame), gun],
    ({ time, dt, sinceShot }) => {
      // Winds up while it keeps firing and runs down after.
      const wanted = sinceShot < 0.6 ? 26 : 0;
      spin += (wanted - spin) * (1 - Math.exp(-dt * (wanted ? 9 : 2)));
      barrels.forEach((b, i) => (b.rotation.z += (i ? -1 : 1) * spin * dt));
      const recoil = kick(sinceShot, 0.015, 0.06);
      gun.position.z = -0.11 * recoil;
      gun.rotation.x = -0.05 * recoil + Math.sin(time * 1.7) * 0.012;
    },
  ];
}

function popcornPopper(level: Level): Built {
  const size = 0.29 + level * 0.03;
  const frame = cached(`cannon frame ${level}`, () => {
    const metal = [STEEL, BRASS, GOLD][level];
    return bake([
      { geometry: tube(0.3, 0.33, 0.08, 32), ...DARK, at: [0, -0.18, 0] },
      ...around(9, (a): Part => ({ geometry: rounded(0.05, 0.055, 0.03, 0.01), ...metal, at: [Math.sin(a) * 0.325, -0.17, Math.cos(a) * 0.325], turn: [0, a, 0] })),
      ...[-1, 1].flatMap((side): Part[] => [
        { geometry: rounded(0.055, 0.42, 0.2, 0.025), ...(level ? DARK : STEEL), at: [side * (size + 0.07), 0.04, 0] },
        { geometry: tube(0.07, 0.07, 0.06, 20), ...metal, at: [side * (size + 0.1), 0.18, 0], turn: [0, 0, Math.PI / 2] },
      ]),
      // Butter tanks, for the big one.
      ...(level === 2
        ? [-1, 1].flatMap((side): Part[] => [
            { geometry: new THREE.CapsuleGeometry(0.065, 0.2, 6, 14), color: 0xffc227, rough: 0.12, glow: 0.7, at: [side * 0.23, 0.02, -0.33] },
            { geometry: ring(0.068, 0.013, 20), ...GOLD, at: [side * 0.23, 0.08, -0.33], turn: FLAT },
          ])
        : []),
    ]);
  });
  const slats = 16;
  const bucket = cached(`cannon bucket ${level}`, () => {
    const metal = [STEEL, BRASS, GOLD][level];
    const wall = (from: number, to: number, y: number, h: number) =>
      around(slats, (a, i): Part => ({
        geometry: new THREE.CylinderGeometry(to, from, h, 3, 1, true, a, (Math.PI * 2) / slats),
        ...paint(i % 2 ? 0xffe8c6 : 0xc81616, 0.34),
        at: [0, y, 0],
      }));
    return bake([
      ...wall(size * 0.74, size * 1.02, 0.02, 0.5),
      { geometry: tube(size * 0.98, size * 0.72, 0.44, 32), color: 0x7a1410, rough: 0.7, at: [0, 0, 0] },
      { geometry: ring(size * 1.03, 0.032), ...metal, at: [0, 0.27, 0], turn: FLAT },
      // Scallops hanging from the rim, and a star on the front and back.
      ...around(slats, (a, i): Part => ({ geometry: ball(0.052), ...paint(i % 2 ? 0xc81616 : 0xffd24a, 0.4), at: [Math.sin(a) * size * 1.02, 0.215, Math.cos(a) * size * 1.02], turn: [0, a, 0], scale: [1, 1.05, 0.35] })),
      ...[0, Math.PI].flatMap((a): Part[] => [
        { geometry: tube(0.115, 0.115, 0.03, 24), ...metal, at: [0, 0.03, Math.cos(a) * size * 0.92], turn: FORWARD },
        { geometry: tube(0.09, 0.09, 0.04, 5), ...paint(0xc81616, 0.3), at: [0, 0.03, Math.cos(a) * size * 0.92], turn: FORWARD },
      ]),
      ...around(12, (a): Part => ({ geometry: ball(0.016), ...metal, at: [Math.cos(a) * size * 0.8, -0.18, Math.sin(a) * size * 0.8] })),
      { geometry: ring(size * 0.76, 0.03), ...metal, at: [0, -0.22, 0], turn: FLAT },
      ...(level > 0 ? [{ geometry: ring(size * 0.91, 0.02), ...metal, at: [0, 0.05, 0], turn: FLAT } as Part] : []),
      { geometry: lathe([[0, -0.36], [size * 0.5, -0.34], [size * 0.74, -0.23], [0, -0.22]]), ...DARK },
      ...(level === 2 ? around(8, (a): Part => ({ geometry: new THREE.ConeGeometry(0.045, 0.13, 4), ...GOLD, at: [Math.cos(a) * size * 1.06, 0.34, Math.sin(a) * size * 1.06] })) : []),
    ]);
  });
  const heapGeometry = cached(`cannon heap ${level}`, () => {
    const piece = popcornGeometry(0.105);
    const count = 15 + level * 6;
    const matrix = new THREE.Matrix4();
    const pieces = Array.from({ length: count }, (_, i) => {
      const a = i * 2.4;
      const r = size * 0.84 * Math.sqrt(i / count);
      matrix.makeRotationFromEuler(new THREE.Euler(i, i * 2.1, i * 0.7));
      matrix.setPosition(Math.cos(a) * r, (1 - (r / size) ** 2) * (0.13 + level * 0.03), Math.sin(a) * r);
      return piece.clone().applyMatrix4(matrix);
    });
    return mergeGeometries(pieces);
  });
  const heap = solid('heap', heapGeometry);
  const coil = lamp(cached('cannon coil', () => ring(0.2, 0.03)), 0xff5a14);
  coil.mesh.rotation.x = Math.PI / 2;
  coil.mesh.position.y = -0.1;
  const gun = group('gun', solid('bucket', bucket), heap);
  gun.position.y = 0.24;
  return [
    [solid('frame', frame), coil.mesh, gun],
    ({ time, sinceShot, loaded }) => {
      const ring = wobble(sinceShot, 26, 0.13);
      gun.rotation.x = 0.5 - 0.16 * kick(sinceShot, 0.03, 0.14);
      gun.position.y = 0.24 - 0.09 * kick(sinceShot, 0.03, 0.1);
      gun.scale.set(1 + ring * 0.13, 1 - ring * 0.2, 1 + ring * 0.13);
      // The heap is thrown out, then pops back up, livelier as it gets ready.
      const pop = Math.abs(Math.sin(time * 17) * Math.sin(time * 7.3)) * 0.035 * loaded;
      heap.position.y = 0.08 + 0.2 * smooth(loaded) + pop;
      heap.rotation.y = Math.sin(time * 3) * 0.05 * loaded;
      coil.set(0.8 + 2.6 * loaded + Math.sin(time * 9) * 0.25);
    },
  ];
}

/** A long gem, pointed at both ends. */
function crystalGeometry(radius: number, height: number): THREE.BufferGeometry {
  return lathe([[0, -height / 2], [radius, -height * 0.12], [radius * 0.86, height * 0.14], [0, height / 2]], 6).toNonIndexed();
}

function iceCubeTray(level: Level): Built {
  const metal = [STEEL, STEEL, GOLD][level];
  const wide = 0.7 + level * 0.05;
  const frame = cached(`frost frame ${level}`, () =>
    bake([
      { geometry: lathe([[0.2, -0.3], [0.2, -0.24], [0.1, -0.16], [0.09, 0], [0.15, 0.06], [0, 0.07]]), ...(level ? DARK : STEEL) },
      { geometry: ring(0.105, 0.02, 24), ...metal, at: [0, -0.12, 0], turn: FLAT },
      { geometry: rounded(wide, 0.15, 0.58, 0.05), ...paint(0x1458b4, 0.25), at: [0, 0.12, 0.02], turn: [0.22, 0, 0] },
      // Coolant pipes up both sides of the column, and bolts along the front.
      ...[-1, 1].flatMap((side): Part[] => [
        { geometry: tube(0.026, 0.026, 0.36, 10), color: 0xc86a35, metal: 1, rough: 0.3, at: [side * 0.17, -0.1, 0], turn: [0, 0, side * -0.25] },
        { geometry: ring(0.034, 0.012, 14), ...metal, at: [side * 0.15, -0.14, 0], turn: FLAT },
      ]),
      ...[-1.5, -0.5, 0.5, 1.5].map((i): Part => ({ geometry: ball(0.022), ...metal, at: [i * wide * 0.24, 0.06, 0.32] })),
      // Snow piled on the corners.
      ...[-1, 1].flatMap((side): Part[] => [-1, 1].map((end): Part => ({ geometry: ball(0.075), color: 0xf2fbff, rough: 1, at: [side * wide * 0.47, 0.225 - end * 0.065, 0.035 + end * 0.29], scale: [1.25, 0.6, 1] }))),
      { geometry: rounded(wide + 0.07, 0.04, 0.65, 0.02), ...(level === 2 ? GOLD : level ? STEEL : paint(0x2f86dc, 0.2)), at: [0, 0.2, 0.035], turn: [0.22, 0, 0] },
      { geometry: rounded(wide - 0.04, 0.045, 0.53, 0.02), color: 0x072250, rough: 0.5, at: [0, 0.207, 0.036], turn: [0.22, 0, 0] },
    ]),
  );
  const cubes = cached(`frost cubes ${level}`, () => {
    const cube = 0.158 + level * 0.01;
    const pieces: Part[] = [];
    for (const x of [-1, 0, 1]) {
      for (const z of [-1, 1]) {
        pieces.push({ geometry: rounded(cube, cube, cube, 0.03), color: 0xffffff, at: [x * (wide / 3.3), 0.25 - z * 0.03, 0.035 + z * 0.135], turn: [0.22, x * 0.25 + z * 0.1, 0] });
      }
    }
    // Icicles grow from the edge with each level.
    for (let i = 0; i < level * 4; i++) {
      const x = ((i % 4) - 1.5) * (wide / 4);
      const front = i < 4 ? 1 : -1;
      pieces.push({ geometry: new THREE.ConeGeometry(0.035, 0.17 + (i % 3) * 0.05, 6), color: 0xffffff, at: [x, front > 0 ? 0.03 : 0.17, 0.035 + front * 0.33], turn: [Math.PI, 0, 0] });
    }
    return bake(pieces);
  });
  const ice = solid('ice', cubes, iceMaterial);
  ice.castShadow = false;
  const crystal = solid('crystal', cached(`frost crystal ${level}`, () => crystalGeometry(0.125 + level * 0.018, 0.46 + level * 0.06)), iceMaterial);
  crystal.castShadow = false;
  const core = lamp(cached(`frost core ${level}`, () => crystalGeometry(0.06 + level * 0.012, 0.27 + level * 0.04)), 0x58c8ff);
  const floating = group('gun', crystal, core.mesh);
  const shards = Array.from({ length: [0, 3, 5][level] }, () => {
    const shard = solid('shard', cached('frost shard', () => crystalGeometry(0.042, 0.17)), iceMaterial);
    shard.castShadow = false;
    return shard;
  });
  const halo = level === 2 ? [lamp(cached('frost halo', () => ring(0.27, 0.011)), 0x58c8ff)] : [];
  return [
    [solid('frame', frame), ice, floating, ...shards, ...halo.map(h => h.mesh)],
    ({ time, sinceShot, loaded }) => {
      const flash = kick(sinceShot, 0.02, 0.12);
      // Shrinks as it throws its shard, then grows back.
      const grown = 0.45 + 0.55 * smooth(loaded) + flash * 0.35;
      const y = 0.6 + Math.sin(time * 2.1) * 0.035;
      floating.position.set(0, y, 0.02 + flash * 0.12);
      floating.rotation.y = time * 1.3;
      floating.scale.setScalar(grown);
      core.set(1.1 + 1.6 * loaded + 5 * flash);
      shards.forEach((shard, i) => {
        const a = time * 1.9 + (i / shards.length) * Math.PI * 2;
        const out = 0.27 + flash * 0.16;
        shard.position.set(Math.cos(a) * out, y + Math.sin(time * 2.6 + i * 1.9) * 0.06, Math.sin(a) * out);
        shard.rotation.set(0.35, -a, 0);
      });
      for (const { mesh, set } of halo) {
        mesh.position.y = y;
        mesh.rotation.set(Math.PI / 2 + Math.sin(time * 1.1) * 0.22, Math.cos(time * 0.9) * 0.22, 0);
        set(1.4 + 4 * flash);
      }
    },
  ];
}

function chiliBlowgun(level: Level): Built {
  const metal = [BRASS, BRASS, GOLD][level];
  const long = 0.86 + level * 0.1;
  const frame = cached(`sniper frame ${level}`, () =>
    bake([
      { geometry: tube(0.1, 0.12, 0.09, 20), ...DARK, at: [0, -0.16, 0] },
      { geometry: tube(0.05, 0.05, 0.1, 14), ...metal, at: [0, -0.1, 0] },
      ...[-1, 1].map((side): Part => ({ geometry: rounded(0.035, 0.17, 0.12, 0.015), ...metal, at: [side * 0.105, -0.02, 0] })),
    ]),
  );
  const body = cached(`sniper body ${level}`, () => {
    const bamboo = paint(0x7cb82a, 0.4);
    const parts: Part[] = [
      { geometry: tube(0.075, 0.082, long, 20), ...bamboo, at: [0, 0, 0.2], turn: FORWARD },
      ...[-0.3, 0.02, 0.32].map((k): Part => ({ geometry: ring(0.079, 0.016, 24), color: 0x466d18, rough: 0.5, at: [0, 0, 0.2 + k * long] })),
      // A flared mouth, dark inside.
      { geometry: lathe([[0.078, -0.09], [0.088, 0], [0.13 + level * 0.012, 0.09], [0.12 + level * 0.012, 0.1], [0.07, 0.01]]), ...metal, at: [0, 0, 0.2 + long / 2], turn: FORWARD },
      { geometry: tube(0.066, 0.066, 0.02, 18), color: 0x120808, rough: 0.9, at: [0, 0, 0.2 + long / 2 + 0.012], turn: FORWARD },
      // Leather grip and breech, bound with cord.
      { geometry: tube(0.092, 0.092, 0.17, 20), ...LEATHER, at: [0, 0, -0.04], turn: FORWARD },
      ...[-0.125, -0.1, 0.03, 0.055].map((z): Part => ({ geometry: ring(0.092, 0.011, 24), ...CORD, at: [0, 0, z] })),
      ...[0.36, 0.385, 0.41].map((k): Part => ({ geometry: ring(0.082, 0.011, 24), ...paint(0xd92a1c), at: [0, 0, 0.2 + k * long] })),
      // Feathers tied on behind the mouth.
      ...[-1, 1].flatMap((side): Part[] => [0xe8301c, 0xffb31f, 0x1f8fd0].map((color, i): Part => ({
        geometry: ball(0.05), color, rough: 0.9, at: [side * (0.105 + i * 0.012), -0.075 - i * 0.012, 0.36 - i * 0.055], turn: [0.5, 0, side * (0.7 + i * 0.12)], scale: [0.28, 2.1, 0.75],
      }))),
      { geometry: tube(0.1, 0.085, 0.08, 20), ...metal, at: [0, 0, 0.2 - long / 2], turn: FORWARD },
      // Scope.
      { geometry: tube(0.036, 0.036, 0.26 + level * 0.05, 14), ...DARK, at: [0, 0.155, 0.06], turn: FORWARD },
      { geometry: tube(0.052, 0.04, 0.06, 16), ...DARK, at: [0, 0.155, 0.2 + level * 0.025], turn: FORWARD },
      { geometry: tube(0.043, 0.043, 0.012, 16), color: level === 2 ? 0xff4a2a : 0x6fe4ff, glow: 2.2, at: [0, 0.155, 0.232 + level * 0.025], turn: FORWARD },
      ...[-0.03, 0.13].map((z): Part => ({ geometry: rounded(0.03, 0.08, 0.035, 0.01), ...metal, at: [0, 0.1, z] })),
    ];
    // Fins that sweep back like flames.
    if (level > 0) {
      for (const side of [-1, 1]) {
        for (let i = 0; i < level + 1; i++) {
          parts.push({ geometry: new THREE.ConeGeometry(0.036, 0.24 - i * 0.04, 4), color: [0xffa21f, 0xff6a14, 0xf5300c][i], rough: 0.25, metal: 0.4, glow: 0.35, at: [side * (0.1 + i * 0.012), 0.02, 0.48 - i * 0.13], turn: [-Math.PI / 2, 0, side * 0.42] });
        }
      }
    }
    if (level === 2) parts.push(...[-1, 1].flatMap(side => chiliParts(0.34, 0.05).map((c): Part => ({ ...c, at: [side * 0.15, -0.03, -0.1 + (c.at?.[2] ?? 0)] }))));
    return bake(parts);
  });
  const ammo = solid('ammo', chiliGeometry());
  const ember = lamp(cached(`sniper ember ${level}`, () => ring(0.105 + level * 0.012, 0.016, 28)), 0xff5a18);
  ember.mesh.position.z = 0.2 + long / 2 + 0.085;
  const gun = group('gun', solid('body', body), ammo, ember.mesh);
  gun.position.y = 0.04;
  // Stout enough to be seen from above.
  gun.scale.set(1.45, 1.45, 1);
  return [
    [solid('frame', frame), gun],
    ({ time, sinceShot, loaded }) => {
      const recoil = kick(sinceShot, 0.02, 0.22);
      gun.position.z = -0.24 * recoil;
      gun.rotation.x = -0.24 * recoil + Math.sin(time * 1.3) * 0.01;
      // The next chili slides into the breech during the second half of the reload.
      const slide = smooth(THREE.MathUtils.clamp((loaded - 0.45) / 0.4, 0, 1));
      ammo.visible = slide > 0;
      ammo.position.set(0, 0.1 * (1 - slide), 0.2 - long / 2 - 0.3 + 0.14 * slide);
      ammo.scale.setScalar(0.4 + 0.6 * slide);
      ember.set(0.35 + 7 * kick(sinceShot, 0.01, 0.35) + 0.5 * loaded);
    },
  ];
}

/** A turned wooden mill whose head spins as it grinds. Everything stands on y = 0. */
function pepperMill(level: Level): Built {
  const metal = [STEEL, BRASS, GOLD][level];
  const wood = [WOOD, DARK_WOOD, paint(0x3b2a52, 0.25)][level];
  const body = cached(`mill body ${level}`, () =>
    bake([
      { geometry: lathe([[0, 0], [0.27, 0], [0.29, 0.04], [0.26, 0.1], [0.19, 0.2], [0.155, 0.32], [0.17, 0.42], [0.215, 0.48], [0.2, 0.53], [0, 0.53]]), ...wood },
      { geometry: ring(0.285, 0.02), ...metal, at: [0, 0.045, 0], turn: FLAT },
      { geometry: ring(0.205, 0.018), ...metal, at: [0, 0.51, 0], turn: FLAT },
      ...(level > 0 ? [{ geometry: ring(0.16, 0.022), ...metal, at: [0, 0.32, 0], turn: FLAT } as Part] : []),
      // Holes the pepper comes out of.
      ...around(12, (a): Part => ({ geometry: ball(0.022), color: 0x120c10, rough: 0.9, at: [Math.sin(a) * 0.235, 0.135, Math.cos(a) * 0.235] })),
      ...(level === 2 ? around(6, (a): Part => ({ geometry: rounded(0.045, 0.2, 0.03, 0.012), ...GOLD, at: [Math.sin(a) * 0.185, 0.22, Math.cos(a) * 0.185], turn: [0, a, 0] })) : []),
    ]),
  );
  const cap = cached(`mill cap ${level}`, () =>
    bake([
      { geometry: lathe([[0, 0], [0.19, 0], [0.225, 0.06], [0.2, 0.15], [0.1, 0.22], [0, 0.235]]), ...wood },
      { geometry: ball(0.06), ...metal, at: [0, 0.27, 0] },
      // The crank, which shows that it turns.
      { geometry: rounded(0.32, 0.03, 0.05, 0.012), ...metal, at: [0.14, 0.245, 0] },
      { geometry: tube(0.018, 0.018, 0.12, 10), ...metal, at: [0.28, 0.3, 0] },
      { geometry: ball(0.05), ...paint(0xc81616, 0.25), at: [0.28, 0.37, 0] },
      ...(level === 2 ? around(8, (a): Part => ({ geometry: ball(0.026), ...GOLD, at: [Math.sin(a) * 0.222, 0.06, Math.cos(a) * 0.222] })) : []),
    ]),
  );
  const corns = cached('mill corns', () => bake(around(7, (a, i): Part => ({ geometry: ball(0.035), color: i % 2 ? 0x2a1d1a : 0x4b332a, rough: 0.9, at: [Math.sin(a) * 0.33, 0.03, Math.cos(a) * 0.33] }))));
  const top = group('gun', solid('cap', cap));
  let turned = 0;
  return [
    [solid('body', body), solid('corns', corns), top],
    ({ dt, sinceShot }) => {
      const grind = kick(sinceShot, 0.02, 0.2);
      turned += dt * 16 * grind;
      top.rotation.y = turned;
      top.position.y = 0.53 - 0.045 * grind;
    },
  ];
}

/** An eight-sided stove pot over a glowing ring, with a lid that rattles. */
function coffeePot(level: Level): Built {
  const metal = [STEEL, paint(0xb3261e, 0.22), paint(0x2b2436, 0.2)][level];
  const trim = [DARK, BRASS, GOLD][level];
  const eight = (profile: [number, number][]) => lathe(profile, 8).toNonIndexed();
  const body = cached(`coffee body ${level}`, () =>
    bake([
      { geometry: eight([[0, 0.07], [0.26, 0.07], [0.27, 0.12], [0.18, 0.34], [0, 0.34]]), ...metal },
      { geometry: tube(0.19, 0.19, 0.05, 24), ...trim, at: [0, 0.355, 0] },
      { geometry: eight([[0, 0.38], [0.175, 0.38], [0.25, 0.68], [0, 0.68]]), ...metal },
      { geometry: ring(0.243, 0.016, 8), ...trim, at: [0, 0.68, 0], turn: [Math.PI / 2, 0, Math.PI / 8] },
      // Spout in front, handle behind.
      { geometry: new THREE.ConeGeometry(0.085, 0.2, 4), ...metal, at: [0, 0.62, 0.24], turn: [2.55, 0, 0] },
      { geometry: rounded(0.06, 0.05, 0.17, 0.02), ...DARK, at: [0, 0.63, -0.29] },
      { geometry: rounded(0.06, 0.3, 0.05, 0.02), ...DARK, at: [0, 0.5, -0.36], turn: [0.12, 0, 0] },
      // Feet, so the ring underneath shows.
      ...around(4, (a): Part => ({ geometry: rounded(0.05, 0.08, 0.05, 0.012), ...trim, at: [Math.sin(a + 0.785) * 0.22, 0.035, Math.cos(a + 0.785) * 0.22] })),
      ...(level === 2 ? around(8, (a): Part => ({ geometry: ball(0.022), ...GOLD, at: [Math.sin(a) * 0.268, 0.13, Math.cos(a) * 0.268] })) : []),
    ]),
  );
  const lid = solid('lid', cached(`coffee lid ${level}`, () =>
    bake([
      { geometry: eight([[0, 0], [0.24, 0], [0.12, 0.075], [0, 0.085]]), ...metal },
      { geometry: tube(0.02, 0.03, 0.05, 10), ...trim, at: [0, 0.1, 0] },
      { geometry: ball(0.045), ...trim, at: [0, 0.145, 0] },
    ]),
  ));
  const coil = lamp(cached('coffee coil', () => ring(0.2, 0.025)), 0xff5a14);
  coil.mesh.rotation.x = Math.PI / 2;
  coil.mesh.position.y = 0.035;
  return [
    [solid('body', body), lid, coil.mesh],
    ({ time }) => {
      const boil = Math.max(0, Math.sin(time * 1.7)) ** 3;
      lid.position.y = 0.69 + Math.abs(Math.sin(time * 23)) * 0.03 * boil;
      lid.rotation.z = Math.sin(time * 19) * 0.05 * boil;
      coil.set(1.6 + Math.sin(time * 4) * 0.4 + level * 0.4);
    },
  ];
}

const BUILDERS: Record<TowerKind, (level: Level) => Built> = {
  arrow: toothpickLauncher,
  cannon: popcornPopper,
  frost: iceCubeTray,
  sniper: chiliBlowgun,
  mill: pepperMill,
  coffee: coffeePot,
};

/** A soft dark patch on the ground, so a tower stands out from the surface it is on. */
function shade(): THREE.Mesh {
  const mesh = new THREE.Mesh(
    cached('tower shade', () => {
      const disc = new THREE.RingGeometry(0.4, 0.86, 40, 4).rotateX(-Math.PI / 2);
      const at = disc.getAttribute('position');
      const colors = new Float32Array(at.count * 4);
      for (let i = 0; i < at.count; i++) {
        const out = (Math.hypot(at.getX(i), at.getZ(i)) - 0.4) / 0.46;
        colors[i * 4 + 3] = Math.max(0, 1 - out) ** 1.6;
      }
      return disc.setAttribute('color', new THREE.BufferAttribute(colors, 4));
    }),
    cached('tower shade look', () => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.8, depthWrite: false })),
  );
  mesh.name = 'shade';
  mesh.position.y = 0.074;
  return mesh;
}

export function towerRig(kind: TowerKind, level: Level): TowerRig {
  const [parts, pose] = BUILDERS[kind](level);
  const head = group('head', ...parts);
  head.position.y = raised(kind, level, PIVOT[kind]);
  head.scale.setScalar(SIZE[kind][level]);
  const base = solid('base', cached(`${kind} plinth ${level}`, () => {
    const foot = bake(plinth(kind, level));
    if (kind !== 'sniper') return foot;
    const size = SIZE[kind][level];
    return mergeGeometries([foot, bake(tripod(level)).translate(0, -DRAWN_TOP, 0).scale(size, size, size).translate(0, TOP, 0)]);
  }));
  const model = group('model', base, head, shade());
  const drawn: THREE.Mesh[] = [];
  model.traverse(o => {
    if (o instanceof THREE.Mesh && (o.material === material || o.material === iceMaterial)) drawn.push(o);
  });
  drawn.forEach(outline);
  pose({ time: 0, dt: 0, sinceShot: Infinity, loaded: 1 });
  return {
    model,
    head,
    pose,
    // Geometry is shared between towers; only the lamps have something of their own.
    dispose: () => head.traverse(o => o.name === 'lamp' && ((o as THREE.Mesh).material as THREE.Material).dispose()),
  };
}
