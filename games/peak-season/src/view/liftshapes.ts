import * as THREE from 'three';
import type { LiftType } from '../data/lifts';
import { REAL_LIFTS } from '../sim/liftline';
import { crafted, PAINT, pipe, plate, sheave, sidePlate, skin, spring, type Vec3 } from './sleek';
import { bone, box, coarse, GLASS, isPlain, merged, painted, SCALE, soft } from './world';

/** Lifts in their real size, after photos of real ones. Everything here is built in meters. +z is up the lift, and -x is its right side, where chairs go up. */
type Geometry = THREE.BufferGeometry;
type Flat = [number, number];
const { galvanized, chrome, cast, black, anthracite, felt, rubber, vinyl, white, panel, roller, red, yellow, blue, concrete, smoke, clear } = PAINT;
const SNOW = 0xf6f9fd;
/** The color of each kind of lift, as paint. */
export const ACCENT: Record<LiftType, number> = { button: 0x556274, chair: 0x12644f, fast: 0xd2600f, gondola: 0xb01c26 };

const disc = (radius: number, thick: number, at: Vec3, hex: number, axis: 'x' | 'y' | 'z', sides = 20): Geometry => {
  const shape = new THREE.CylinderGeometry(radius, radius, thick, isPlain() ? Math.min(sides, radius < 0.1 ? 3 : 8) : sides);
  if (axis === 'x') shape.rotateZ(Math.PI / 2);
  if (axis === 'z') shape.rotateX(Math.PI / 2);
  return painted(shape.translate(...at), hex);
};
const sides = [-1, 1] as const;
/** A soft line through a few spots. */
const curve = (spots: Flat[], n: number, closed = false): Flat[] =>
  new THREE.CatmullRomCurve3(spots.map(([x, y]) => new THREE.Vector3(x, y, 0)), closed, 'centripetal').getPoints(n).slice(0, closed ? -1 : undefined).map(({ x, y }): Flat => [x, y]);

/** How far beside the cable the arm of a chair or cabin hangs, so that it gets past the wheels of a tower. */
const ASIDE = -0.27;
/** What holds on to the cable. The ones that let go of it have a strong spring, and white rollers that run on a rail in the station. */
const grip = (loose: boolean): Geometry[] => loose
  ? [
    soft(0.16, 0.15, 0.3, -0.02, 0.05, 0, galvanized, 0.25), soft(0.13, 0.1, 0.4, 0, 0.02, 0, cast, 0.3), bone([-0.02, 0.05, 0], [ASIDE, 0.02, 0], 0.07, 0.065, cast, 12),
    ...spring([-0.05, 0.14, -0.04], [-0.26, 0.38, -0.04], 0.068, 0.02, 7, galvanized), bone([-0.05, 0.14, -0.04], [-0.28, 0.41, -0.04], 0.03, 0.03, black, 8),
    disc(0.085, 0.06, [-0.3, 0.44, -0.04], roller, 'x'), disc(0.03, 0.08, [-0.3, 0.44, -0.04], black, 'x', 10), bone([ASIDE, 0.02, 0], [ASIDE - 0.17, 0.02, 0], 0.035, 0.03, black, 10), disc(0.1, 0.065, [ASIDE - 0.19, 0.02, 0], roller, 'x'), disc(0.035, 0.08, [ASIDE - 0.19, 0.02, 0], black, 'x', 10),
    soft(0.09, 0.12, 0.12, 0.07, 0.2, 0.05, black), bone([0.02, 0.1, 0.05], [0.07, 0.17, 0.05], 0.022, 0.022, black, 8),
  ]
  : [soft(0.13, 0.14, 0.42, 0, 0.01, 0, galvanized, 0.35), soft(0.15, 0.09, 0.16, -0.05, 0.02, 0, cast), bone([0, 0.01, 0], [ASIDE, 0, 0], 0.055, 0.055, galvanized, 12), ...[-0.13, 0.13].map(z => disc(0.028, 0.2, [0, 0.03, z], cast, 'y', 6))];

/** Where the bar and the cover turn: above the back of the seats. */
export const HINGE: Vec3 = [0, -2.02, -0.34];
const halfOf = (type: 'chair' | 'fast'): number => (REAL_LIFTS[type].seats * REAL_LIFTS[type].wide) / 2 + 0.07;

/** A chair without its bar. The older one hangs on a steel loop with padded seats; the fast one is black, with a seat shaped for each person. */
export function chair(type: 'chair' | 'fast', hangs = true): Geometry {
  const { seats, wide, drop } = REAL_LIFTS[type];
  const color = ACCENT[type];
  const half = halfOf(type);
  const fine = type === 'fast';
  const steel = fine ? black : galvanized;
  const r = fine ? 0.042 : 0.034;
  const parts: Geometry[] = [
    ...(hangs ? grip(fine) : []), pipe([[hangs ? ASIDE : 0, 0.02, 0], [hangs ? ASIDE : 0, -0.62, -0.04], [0, -0.98, -0.3], [0, -1.3, -0.34]], fine ? 0.062 : 0.05, steel, 0.28, 12),
    // One bent pipe: up the left side, over the heads, and down the right side.
    pipe([[-half, -drop - 0.1, 0.2], [-half, -drop - 0.1, -0.32], [-half, -2.05, -0.38], [-half, -1.47, -0.36], [half, -1.47, -0.36], [half, -2.05, -0.38], [half, -drop - 0.1, -0.32], [half, -drop - 0.1, 0.2]], r, steel, 0.2, 10),
  ];
  if (fine) {
    // A yoke on two springs, so that the ride is soft.
    parts.push(plate([[-0.92, -1.36], [-0.92, -1.28], [-0.2, -1.17], [0.2, -1.17], [0.92, -1.28], [0.92, -1.36], [0.2, -1.33], [-0.2, -1.33]], 0.11, black, { soft: 0.014 }).translate(0, 0, -0.35), disc(0.06, 0.15, [0, -1.25, -0.35], chrome, 'z'));
    for (const s of sides) parts.push(...spring([s * 0.84, -1.27, -0.35], [s * 0.84, -1.13, -0.35], 0.05, 0.013, 4, color), disc(0.058, 0.03, [s * 0.84, -1.115, -0.35], cast, 'y'), bone([s * 0.84, -1.47, -0.35], [s * 0.84, -1.1, -0.35], 0.018, 0.018, chrome, 8), soft(0.2, 0.13, 0.13, s * 0.84, -1.45, -0.355, black, 0.2));
  } else parts.push(soft(0.26, 0.12, 0.12, 0, -1.42, -0.35, galvanized), ...sides.map(s => bone([0, -1.24, -0.34], [s * 0.5, -1.46, -0.36], 0.024, 0.024, galvanized, 8)));
  for (const s of sides) {
    if (fine) parts.push(
      // The side of the seat, from the headrest to the knees, and the round hinge of bar and cover.
      sidePlate([[-0.46, -2.12], [-0.3, -2.1], [-0.16, -2.5], [0.2, -2.62], [0.33, -2.74], [0.35, -2.9], [0.24, -3.0], [-0.2, -3.0], [-0.38, -2.86]], 0.06, vinyl, { soft: 0.02 }).translate(s * (half - 0.03), 0, 0),
      disc(0.13, 0.1, [s * half, HINGE[1], HINGE[2]], black, 'x', 24), disc(0.085, 0.115, [s * half, HINGE[1], HINGE[2]], galvanized, 'x', 20), disc(0.03, 0.13, [s * half, HINGE[1], HINGE[2]], cast, 'x', 6),
    );
    else parts.push(pipe([[s * half, -drop + 0.27, -0.37], [s * half, -drop + 0.27, 0.14], [s * half, -drop - 0.09, 0.2]], 0.022, galvanized, 0.1), soft(0.065, 0.045, 0.36, s * half, -drop + 0.3, -0.08, rubber), disc(0.06, 0.07, [s * half, HINGE[1], HINGE[2]], cast, 'x'));
  }
  for (const [y, z] of [[-drop - 0.12, -0.24], [-drop - 0.12, 0.16]]) parts.push(bone([-half, y, z], [half, y, z], 0.024, 0.024, steel, 8));
  const lean = -0.17;
  const back = (...p: Geometry[]): Geometry[] => p.map(g => g.rotateX(lean));
  for (let i = 0; i < seats; i++) {
    const x = (i - (seats - 1) / 2) * wide;
    const w = wide / 2 - 0.012;
    const on = (...p: Geometry[]) => parts.push(...p.map(g => g.translate(x, -drop + 0.02, -0.27)));
    if (fine) {
      // Broad at the shoulders and narrow at the head, with a stripe that runs down the middle and over the seat.
      const shell: Flat[] = [[-w, 0], [w, 0], [w, 0.5], [w * 0.9, 0.6], [w * 0.5, 0.68], [w * 0.46, 0.85], [w * 0.34, 0.92], [-w * 0.34, 0.92], [-w * 0.46, 0.85], [-w * 0.5, 0.68], [-w * 0.9, 0.6], [-w, 0.5]];
      const stripe: Flat[] = [[-0.1, 0.02], [0.1, 0.02], [0.05, 0.3], [0.05, 0.44], [0.13, 0.72], [0.12, 0.86], [-0.12, 0.86], [-0.13, 0.72], [-0.05, 0.44], [-0.05, 0.3]];
      on(...back(plate(shell, 0.11, vinyl, { soft: 0.035 }), plate(stripe, 0.03, color).translate(0, 0, 0.053), ...sides.map(s => soft(0.1, 0.44, 0.07, s * (w - 0.055), 0.27, 0.05, vinyl, 0.45))));
      on(soft(w * 2, 0.11, 0.5, 0, -0.075, 0.26, vinyl, 0.4), soft(w * 2, 0.16, 0.14, 0, -0.03, 0.03, vinyl, 0.45), soft(0.2, 0.02, 0.3, 0, -0.018, 0.2, color), bone([-w + 0.02, -0.075, 0.49], [w - 0.02, -0.075, 0.49], 0.062, 0.062, vinyl, 12), ...sides.map(s => soft(0.07, 0.03, 0.4, s * (w - 0.05), -0.012, 0.24, vinyl, 0.45)));
    } else {
      on(soft(w * 2, 0.07, 0.48, 0, -0.055, 0.25, vinyl, 0.4), soft(w * 2 - 0.05, 0.02, 0.42, 0, -0.018, 0.25, vinyl, 0.45));
      on(...back(soft(w * 2, 0.5, 0.06, 0, 0.34, 0, color, 0.35), soft(w * 2 - 0.08, 0.42, 0.03, 0, 0.34, 0.035, vinyl, 0.45)));
    }
  }
  if (fine) parts.push(painted(new THREE.BoxGeometry(half * 2 - 0.16, 0.62, 0.025).translate(0, 0.33, -0.075).rotateX(lean).translate(0, -drop + 0.02, -0.27), anthracite), painted(new THREE.BoxGeometry(half * 2 - 0.16, 0.07, 0.03).translate(0, 0.14, -0.077).rotateX(lean).translate(0, -drop + 0.02, -0.27), color), soft(half * 2 - 0.1, 0.05, 0.52, 0, -drop - 0.13, 0, black));
  else parts.push(...back(bone([-half, 0, 0], [half, 0, 0], 0.022, 0.022, galvanized, 8)).map(g => g.translate(0, -drop + 0.24, -0.38)));
  return crafted(...parts);
}

/** The safety bar with a footrest for each person, closed, turning around 0. */
export function bar(type: 'chair' | 'fast'): Geometry {
  const { seats, wide, drop } = REAL_LIFTS[type];
  const fine = type === 'fast';
  const steel = fine ? black : galvanized;
  const half = halfOf(type) - 0.075;
  const low = -drop - HINGE[1];
  const parts: Geometry[] = [
    pipe([[-half, 0, 0], [-half, low + 0.52, 0.5], [-half, low + 0.3, 0.7], [half, low + 0.3, 0.7], [half, low + 0.52, 0.5], [half, 0, 0]], 0.024, steel, 0.14, 10),
    bone([-half + 0.12, low + 0.3, 0.7], [half - 0.12, low + 0.3, 0.7], 0.036, 0.036, rubber, 12),
  ];
  for (let i = 0; i < seats; i++) {
    const x = (i - (seats - 1) / 2) * wide;
    parts.push(pipe([[x, low + 0.3, 0.7], [x, low - 0.3, 0.74], [x, low - 0.47, 0.6]], 0.017, steel, 0.12, 8), soft(0.34, 0.03, 0.07, x, low - 0.475, 0.59, rubber, 0.4));
  }
  return crafted(...parts);
}

/** The line of the wind cover from behind the heads to the knees as [y, z] around the hinge, for a spot this far to the side, -1 to 1. */
const visor = (aside: number, n = 18): Flat[] => Array.from({ length: n + 1 }, (_, i) => {
  const a = ((118 - (i / n) * 172) / 180) * Math.PI;
  const close = 1 - 0.16 * Math.abs(aside) ** 4;
  return [-0.1 + Math.sin(a) * (a > 0 ? 0.57 : 0.78) * close, 0.2 + Math.cos(a) * 0.84 * close];
});
/** The cover of a fast chair, closed, in one clear piece that bends around its sides, and the frame along its edge. */
export function cover(): { glass: Geometry; rim: Geometry } {
  const half = halfOf('fast') - 0.02;
  const [across, along] = [20, 18];
  const spots: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= across; i++) {
    const aside = (i / across) * 2 - 1;
    for (const [y, z] of visor(aside, along)) spots.push(aside * half, y, z);
    if (i) for (let k = 0; k < along; k++) {
      const [a, b] = [(i - 1) * (along + 1) + k, i * (along + 1) + k];
      index.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const shape = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(spots, 3)).setIndex(index);
  shape.computeVertexNormals();
  const edge = (aside: number, k: number): Vec3 => {
    const [y, z] = visor(aside, along)[k];
    return [aside * half, y, z];
  };
  const row = (k: number) => Array.from({ length: 11 }, (_, i) => edge(i / 5 - 1, k));
  return {
    glass: crafted(painted(shape, clear)),
    rim: crafted(pipe(row(along), 0.014, black, 0.05, 6), pipe(row(0), 0.014, black, 0.05, 6), ...sides.map(s => pipe(visor(s, along).map(([y, z]): Vec3 => [s * half, y, z]), 0.012, black, 0.05, 6)), ...sides.map(s => bone([s * half, 0, 0], edge(s, 9), 0.018, 0.014, black, 8))),
  };
}

/** Half the length of a cabin, and the heights of its floor and roof below the cable. */
const CABIN = { z: 1.06, floor: -3.25, roof: -1.0, low: -2.98, high: -1.3 };
/** The right edge of its barrel shape, from below to the top. */
const BARREL = curve([[0.62, -3.36], [0.74, -3.33], [0.82, -3.2], [0.93, -2.85], [1.0, -2.45], [1.01, -2.1], [0.95, -1.7], [0.84, -1.34], [0.75, -1.12], [0.66, -1.02], [0.5, -0.99]], 40);
const wideAt = (y: number): number => {
  const i = Math.max(1, BARREL.findIndex(p => p[1] >= y));
  const [a, b] = [BARREL[i - 1], BARREL[i]];
  return a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1] || 1);
};
/** Spots up the side of a cabin, `out` meters outside of it. */
const flank = (s: number, from: number, to: number, out = 0, n = isPlain() ? 3 : 14): Flat[] => Array.from({ length: n + 1 }, (_, i) => {
  const y = from + ((to - from) * i) / n;
  return [s * (wideAt(y) + out), y];
});
/** The whole outline, smaller by `by`, between two heights. */
const barrel = (by: number, from = -9, to = 9): Flat[] => {
  const middle = -2.18;
  const right = BARREL.filter((_, i) => !isPlain() || i % 5 === 0).map(([x, y]): Flat => [x - by, middle + (y - middle) * (1 - by / 1.18)]).filter(p => p[1] > from && p[1] < to);
  const ends = (x: (y: number) => number): Flat[] => [...(from > -9 ? [[x(from), from] as Flat] : []), ...right, ...(to < 9 ? [[x(to), to] as Flat] : [])];
  const half = ends(y => wideAt(y) - by);
  return [...half, ...half.map(([x, y]): Flat => [-x, y]).reverse()];
};
const sheetOf = (outline: Flat[], z: number, hex: number): Geometry => painted(new THREE.ShapeGeometry(new THREE.Shape(outline.map(p => new THREE.Vector2(...p)))).translate(0, 0, z), hex);

/** A cabin for six without its glass and its doors, which are on the right. Two barrel-shaped frames carry everything. */
export function cabin(hangs = true): Geometry {
  const color = ACCENT.gondola;
  const { z, floor, low, high } = CABIN;
  const parts: Geometry[] = [
    ...(hangs ? grip(true) : []), pipe([[hangs ? ASIDE : 0, 0.02, 0], [hangs ? ASIDE : 0, -0.52, 0], [0, -0.78, 0], [0, -0.95, 0]], 0.062, black, 0.26, 12), soft(0.2, 0.08, 1.1, 0, -0.93, 0, black, 0.3), ...sides.map(s => disc(0.07, 0.07, [0, -0.975, s * 0.46], rubber, 'y')),
    // Roof and floor between the frames.
    ...[1, -1].map(s => skin(flank(s, high, -1.0, -0.015), -z, z, anthracite)), plate(barrel(0.02, -1.13), z * 2, anthracite, { soft: 0 }), plate(barrel(0.05, -1.2, -1.12), z * 2 - 0.1, felt, { soft: 0 }),
    plate(barrel(0.02, -9, -3.25), z * 2, anthracite, { soft: 0 }), box(1.5, 0.02, z * 2 - 0.1, 0, floor + 0.01, 0, rubber), skin(flank(1, floor, low, -0.015), -z, z, anthracite),
    // The step below the door.
    soft(0.2, 0.06, 1.15, -0.88, floor - 0.03, 0, black, 0.4), ...[-0.9, 0.9].map(x => bone([x * 0.8, -3.38, -z - 0.05], [x * 0.8, -3.38, z + 0.05], 0.022, 0.022, chrome, 8)),
  ];
  for (const s of sides) {
    parts.push(
      plate(barrel(0), 0.13, color, { holes: [barrel(0.085).reverse()], soft: 0.022 }).translate(0, 0, s * z), plate(barrel(0.08), 0.05, black, { holes: [barrel(0.115).reverse()], soft: 0.008 }).translate(0, 0, s * (z + 0.03)),
      // Dark bands above and below the large window.
      plate(barrel(0.09, -9, low - 0.02), 0.03, anthracite, { soft: 0 }).translate(0, 0, s * (z + 0.02)), plate(barrel(0.09, high + 0.03), 0.03, anthracite, { soft: 0 }).translate(0, 0, s * (z + 0.02)),
      // Two windows that tilt open.
      ...[-1.62, -1.47].map(y => bone([-wideAt(y) + 0.1, y, s * (z + 0.03)], [wideAt(y) - 0.1, y, s * (z + 0.03)], 0.008, 0.008, black, 5)),
      // Bumpers where the cabin is widest.
      ...sides.map(x => sidePlate([[-0.1, -2.42], [0.1, -2.42], [0.13, -2.3], [0.13, -2.0], [0.08, -1.84], [-0.08, -1.84], [-0.13, -2.0], [-0.13, -2.3]], 0.08, rubber, { soft: 0.025 }).translate(x * 1.03, 0, s * z)),
      // The posts of the door, and of the window across from it.
      pipe(flank(-1, floor, high, -0.03, isPlain() ? 2 : 7).map(([x, y]): Vec3 => [x, y, s * 0.52]), 0.028, black, 0.1, 6), pipe(flank(1, floor, high, -0.03, isPlain() ? 2 : 7).map(([x, y]): Vec3 => [x, y, s * 0.36]), 0.022, black, 0.1, 6),
      skin(flank(-1, floor, low, -0.015), s > 0 ? 0.52 : -z, s > 0 ? z : -0.52, anthracite),
    );
    // Two benches that face each other, with a cushion and a backrest for each person, on rails.
    parts.push(bone([-0.86, floor + 0.36, s * 0.84], [0.86, floor + 0.36, s * 0.84], 0.026, 0.026, chrome, 8), bone([-0.88, floor + 0.86, s * 1.0], [0.88, floor + 0.86, s * 1.0], 0.02, 0.02, chrome, 8), ...[-0.62, 0.62].map(x => bone([x, floor, s * 0.86], [x, floor + 0.38, s * 0.86], 0.02, 0.02, chrome, 8)));
    for (let i = -1; i <= 1; i++) parts.push(soft(0.56, 0.08, 0.46, i * 0.59, floor + 0.43, s * 0.77, vinyl, 0.45), soft(0.5, 0.02, 0.05, i * 0.59, floor + 0.475, s * 0.6, color, 0.4), soft(0.54, 0.3, 0.07, i * 0.59, floor + 0.88, s * 0.985, vinyl, 0.45), soft(0.03, 0.26, 0.03, i * 0.59 + 0.2, floor + 0.88, s * 0.945, color, 0.4));
  }
  // A lamp in the ceiling.
  parts.push(soft(0.9, 0.02, 0.06, 0, -1.2, 0, GLASS));
  return crafted(...parts);
}
/** One half of its door, with a box for skis below the window. The middle of the doorway is at 0. */
export const door = (s: number): Geometry => {
  const { floor, low, high } = CABIN;
  const at = (z: number) => pipe(flank(-1, floor + 0.02, high - 0.02, 0.03, isPlain() ? 2 : 7).map(([x, y]): Vec3 => [x, y, s * z]), 0.021, black, 0.1, 6);
  const [z1, z2] = [Math.min(s * 0.02, s * 0.5), Math.max(s * 0.02, s * 0.5)];
  const y = floor + 0.28;
  const x = -wideAt(y) - 0.03;
  return crafted(
    at(0.025), at(0.49), skin(flank(-1, floor + 0.02, low, 0.03), z1, z2, anthracite), skin(flank(-1, high - 0.05, high, 0.03, 2), z1, z2, black), soft(0.03, 0.4, 0.045, -wideAt(-2.2) - 0.06, -2.2, s * 0.05, rubber, 0.45),
    // The box with a slot for each ski.
    sidePlate([[s * 0.25 - 0.21, y - 0.16], [s * 0.25 + 0.21, y - 0.16], [s * 0.25 + 0.22, y + 0.15], [s * 0.25 - 0.22, y + 0.15]], 0.16, black, { soft: 0.02 }).translate(x - 0.09, 0, 0), ...[0.12, 0.25, 0.38].map(k => soft(0.1, 0.02, 0.08, x - 0.1, y + 0.15, s * k, rubber)),
  );
};
/** The skis of its guests, which stand in those boxes. */
export const rack = (s: number): Geometry => {
  const y = CABIN.floor + 0.28;
  const x = -wideAt(y) - 0.13;
  return crafted(...[0.13, 0.26, 0.38].flatMap((k, i) => {
    const hex = s > 0 ? [blue, yellow, white][i] : [0x1e7d3c, red, 0x22262e][i];
    const ski = (off: number) => [soft(0.016, 1.5, 0.082, 0, 0.66, 0, hex), painted(new THREE.BoxGeometry(0.014, 0.16, 0.07).translate(0, 0.07, 0).rotateZ(0.22).translate(0, 1.38, 0), hex), soft(0.05, 0.05, 0.05, -0.03, 0.5, 0, black)].map(g => g.rotateZ(-0.02).translate(x + off, y - 0.02, s * k));
    return [...ski(0), ...ski(-0.035)];
  }));
};
/** Its windows, and that of one half of the door. */
export const panes = (both = false): Geometry => {
  const { z, low, high } = CABIN;
  return crafted(...sides.map(s => sheetOf(barrel(0.1, low - 0.02, high + 0.03), z + 0.02, clear).rotateY(s > 0 ? 0 : Math.PI)), skin(flank(1, low, high, -0.01), -z, z, clear, both), ...sides.map(s => skin(flank(-1, low, high, -0.01), s > 0 ? 0.52 : -z, s > 0 ? z : -0.52, clear, both)));
};
export const doorPane = (s: number, both = false): Geometry => crafted(skin(flank(-1, CABIN.low, CABIN.high, 0.03), Math.min(s * 0.02, s * 0.5), Math.max(s * 0.02, s * 0.5), clear, both));

/** A row of wheels for the cable at `x`, on beams that can tip, in a soft arc. `up` is for a row that presses the cable down from above. */
function wheels(x: number, s: number, count: number, radius: number, middle = 0, up = false): Geometry[] {
  const step = radius * 2.12;
  const f = up ? -1 : 1;
  const y = (i: number) => f * (-radius - 0.03 - (i - (count - 1) / 2) ** 2 * 0.007);
  const z = (i: number) => middle + (i - (count - 1) / 2) * step;
  const inside = x - s * 0.17;
  const parts: Geometry[] = [soft(0.1, 0.17, step * count * 0.62, inside - s * 0.1, f * (-radius - 0.2), middle, galvanized, 0.15)];
  for (let i = 0; i < count; i++) parts.push(...sheave(radius, 0.11, [x, y(i), z(i)], rubber, galvanized));
  for (let i = 0; i < count - 1; i += 2) {
    const m = (i + 0.5);
    parts.push(
      sidePlate([[z(i) - 0.08, y(i) + 0.05], [z(i) - 0.06, y(i) - 0.07], [z(m), y(m) - f * 0.17 - 0.05], [z(i + 1) + 0.06, y(i + 1) - 0.07], [z(i + 1) + 0.08, y(i + 1) + 0.05], [z(m), y(m) - f * 0.06 + 0.02]], 0.035, galvanized, { soft: 0.006 }).translate(inside + s * 0.05, 0, 0),
      disc(0.05, 0.2, [inside, y(m) - f * 0.13, z(m)], cast, 'x', 12),
    );
  }
  // Something to catch the cable if it ever jumps off.
  for (const k of sides) parts.push(soft(0.05, 0.3, 0.1, x + s * 0.1, f * (-radius - 0.02), middle + k * (step * count) / 2, galvanized));
  return parts;
}

/** A tower that carries the cable at 0, far enough down to reach into the snow. */
export function tower(type: LiftType): Geometry {
  const { half, tower: high } = REAL_LIFTS[type];
  const slim = type === 'button';
  const [low, thin] = slim ? [0.2, 0.15] : type === 'chair' ? [0.42, 0.3] : [0.52, 0.36];
  const thick = (y: number) => low + ((thin - low) * (y + high)) / high;
  const parts: Geometry[] = [
    painted(new THREE.CylinderGeometry(thin, low * 1.02, high + 0.6, 28).translate(0, -high / 2, 0), galvanized), painted(new THREE.CylinderGeometry(low * 1.9, low * 2, 3.3, 24).translate(0, -high - 1.55, 0), concrete),
    disc(low * 1.55, 0.06, [0, -high + 0.13, 0], galvanized, 'y', 28), ...Array.from({ length: 12 }, (_, i) => disc(0.028, 0.12, [Math.cos(i * 0.5236) * low * 1.35, -high + 0.19, Math.sin(i * 0.5236) * low * 1.35], cast, 'y', 6)),
  ];
  // Bolted together from a few pieces.
  if (!slim && !isPlain()) for (const y of [-high * 0.62, -high * 0.27]) parts.push(...[-0.035, 0.035].map(o => disc(thick(y) + 0.085, 0.05, [0, y + o, 0], galvanized, 'y', 28)), ...Array.from({ length: 14 }, (_, i) => disc(0.022, 0.18, [Math.cos(i * 0.4488) * (thick(y) + 0.05), y, Math.sin(i * 0.4488) * (thick(y) + 0.05)], cast, 'y', 6)));
  const radius = slim ? 0.13 : 0.21;
  const count = slim ? 2 : 8;
  const arm = half - (slim ? 0.12 : 0.3);
  const under = slim ? -0.34 : -0.52;
  // The cross arm is a welded box that gets thinner toward its ends.
  parts.push(plate([[-arm, under + 0.02], [-arm, under - 0.1], [-0.5, under - (slim ? 0.14 : 0.34)], [0.5, under - (slim ? 0.14 : 0.34)], [arm, under - 0.1], [arm, under + 0.02], [0.5, under + 0.1], [-0.5, under + 0.1]], slim ? 0.14 : 0.42, galvanized), disc(thin * 1.3, 0.08, [0, under - (slim ? 0.18 : 0.38), 0], galvanized, 'y', 28));
  for (const s of sides) {
    parts.push(...wheels(s * half, s, count, radius));
    if (isPlain()) {
      if (!slim) parts.push(box(0.66, 0.06, 4.3, s * (half - 0.81), -0.6, 0, galvanized));
      continue;
    }
    if (slim) continue;
    const x = s * half;
    parts.push(soft(0.16, 0.34, 0.5, x - s * 0.34, under + 0.06, 0, galvanized, 0.12));
    // A walkway of steel grating on the inside, with a railing.
    const [a, b] = [x - s * 0.5, x - s * 1.12];
    const long = 2.15;
    const floor = -0.62;
    for (const e of [a, b]) parts.push(box(0.03, 0.09, long * 2, e, floor, 0, galvanized));
    for (let z = -long + 0.06; z < long; z += 0.14) parts.push(box(0.6, 0.035, 0.035, (a + b) / 2, floor + 0.02, z, galvanized));
    parts.push(...[-1.2, 1.2].map(z => bone([x - s * 0.3, -0.42, z], [b, floor - 0.02, z], 0.035, 0.035, galvanized, 6)), ...[-1, 1].map(k => bone([s * thin * 0.7, under - 0.32, k * 0.1], [b, floor - 0.05, k * 1.3], 0.035, 0.035, galvanized, 6)));
    for (const y of [0.52, 1.02]) parts.push(pipe([[a, floor + y, -long], [b, floor + y, -long], [b, floor + y, long], [a, floor + y, long]], 0.02, galvanized, 0.08, 6));
    for (const z of [-long, -0.75, 0.75, long]) parts.push(bone([b, floor, z], [b, floor + 1.02, z], 0.02, 0.02, galvanized, 6));
  }
  if (slim) return crafted(...parts);
  // Two gallows for lifting the cable off its wheels, joined above.
  for (const z of [-0.5, 0.5]) parts.push(pipe([[-1.05, under, z], [-1.05, 1.75, z * 0.8], [1.05, 1.75, z * 0.8], [1.05, under, z]], 0.055, galvanized, 0.12, 8), box(half * 2 + 0.5, 0.13, 0.07, 0, 1.84, z * 0.8, galvanized));
  for (const x of [-half, -1.05, 1.05, half]) parts.push(box(0.07, 0.1, 0.9, x, 1.84, 0, galvanized));
  // A ladder with a rail, a mattress around the foot, and the cable for the telephone.
  const z = (y: number) => -thick(y) - 0.2;
  for (const x of [-0.21, 0.21]) parts.push(bone([x, -high + 2.3, z(-high)], [x, 0.3, z(0)], 0.024, 0.024, galvanized, 6));
  parts.push(bone([0, -high + 2.3, z(-high) - 0.02], [0, 0.3, z(0) - 0.02], 0.014, 0.014, chrome, 5));
  if (!isPlain()) for (let y = -high + 2.4; y < 0.3; y += 0.3) parts.push(bone([-0.21, y, z(y)], [0.21, y, z(y)], 0.014, 0.014, galvanized, 5));
  for (let y = -high + 2.9; y < 0; y += 2.4) for (const x of [-0.21, 0.21]) parts.push(bone([x, y, z(y)], [x * 0.8, y, z(y) + 0.24], 0.018, 0.018, galvanized, 5));
  const mat = low + 0.17;
  parts.push(painted(new THREE.CylinderGeometry(mat - 0.02, mat, 2.1, 28).translate(0, -high + 1.15, 0), blue), ...[0.32, 1.15, 1.98].map(y => disc(mat + 0.012, 0.07, [0, -high + y, 0], yellow, 'y', 28)), disc(mat - 0.01, 0.05, [0, -high + 2.2, 0], blue, 'y', 28));
  return crafted(...parts);
}

/** The big wheel, lying around 0. */
export function wheel(type: LiftType): Geometry {
  const { half } = REAL_LIFTS[type];
  const slim = type === 'button';
  const paint = type === 'gondola' || type === 'fast' ? red : yellow;
  const n = slim ? 5 : 8;
  const rim = (r: number, w: number, y1: number, y2: number, hex: number) => painted(new THREE.LatheGeometry([[r, y1], [r + w, y1], [r + w, y2], [r, y2], [r, y1]].map(p => new THREE.Vector2(...(p as Flat))), 72), hex);
  return crafted(
    rim(half - 0.11, 0.06, -0.06, 0.06, rubber), rim(half - 0.13, 0.15, -0.11, -0.06, paint), rim(half - 0.13, 0.15, 0.06, 0.11, paint), rim(half - 0.3, 0.2, -0.1, 0.1, paint),
    disc(0.42, 0.34, [0, 0, 0], paint, 'y', 28), disc(0.24, 0.6, [0, 0, 0], cast, 'y', 20), ...Array.from({ length: 10 }, (_, i) => disc(0.03, 0.4, [Math.cos(i * 0.628) * 0.33, 0, Math.sin(i * 0.628) * 0.33], chrome, 'y', 6)),
    // Spokes of steel beams with an upper and a lower edge.
    ...Array.from({ length: n }, (_, i) => (i / n) * Math.PI * 2).flatMap(a => [box(half - 0.68, 0.14, 0.03, (half - 0.68) / 2 + 0.38, 0, 0, paint), ...sides.map(s => box(half - 0.68, 0.025, 0.14, (half - 0.68) / 2 + 0.38, s * 0.075, 0, paint))].map(g => g.rotateY(a))),
  );
}

/** One half of a hood from its lower edge to the top, as [x, y]: nearly straight below, then rounder and rounder. */
const hood = (wide: number, low: number, high: number): Flat[] => curve([[wide - 0.3, low], [wide - 0.02, low + 0.22], [wide, low + 0.5], [wide - 0.06, low + (high - low) * 0.45], [wide - 0.32, low + (high - low) * 0.75], [wide - 0.95, high - 0.12], [wide - 1.7, high]], 26);
/** A hood over the machines, from `from` to `to`, with windows between its ribs and in both ends. */
function shell(wide: number, low: number, high: number, from: number, to: number, paint: number, accent: number, { thick = false, slot = 0 } = {}): { solid: Geometry[]; glass: Geometry[] } {
  const line = hood(wide, low, high);
  const [sill, top] = [low + 0.5, low + (high - low) * 0.9];
  const part = (a: number, b: number, s: number, out = 0): Flat[] => line.filter(p => p[1] >= a - 0.001 && p[1] <= b + 0.001).map(([x, y]): Flat => [s * (x + out), y]);
  const both: Flat[] = [...line, ...line.map(([x, y]): Flat => [-x, y]).reverse()];
  const solid: Geometry[] = [skin([...line].filter(p => p[1] >= top - 0.06).concat([...line].map(([x, y]): Flat => [-x, y]).reverse().filter(p => p[1] >= top - 0.06)), from, to, paint)];
  const glass: Geometry[] = [];
  for (const s of sides) {
    solid.push(skin(part(low, sill + 0.06, s), from, to, paint), skin(part(sill - 0.16, sill - 0.02, s, 0.014), from + 0.2, to - 0.2, accent));
    glass.push(skin(part(sill, top, s, -0.02), from, to, smoke, thick));
    const n = Math.round((to - from) / (isPlain() ? 1.9 : 0.95));
    for (let i = 1; i < n; i++) solid.push(pipe(part(sill, top, s).map(([x, y]): Vec3 => [x, y, from + ((to - from) * i) / n]), 0.022, black, 0.08, 5));
  }
  // Both ends: a broad frame with soft corners around a large window in four parts.
  const middle = (low + high) / 2 + 0.08;
  const view = both.map(([x, y]): Flat => [x * (1 - 0.42 / wide), middle + (y - middle) * 0.62]);
  // Where the cable leaves, there is an opening for it and for the clamps, and the window begins above that.
  const open = [-1, 1].flatMap((s): Flat[] => [[s * slot - 0.62, low], [s * slot - 0.62, low + 0.72], [s * slot + 0.62, low + 0.72], [s * slot + 0.62, low]]);
  for (const [z, out] of [[from, -1], [to, 1]]) {
    const cut = slot > 0 && out > 0;
    const inside = cut ? view.map(([x, y]): Flat => [x, Math.max(y, low + 1)]) : view;
    solid.push(plate(cut ? [...both, ...open] : both, 0.26, paint, { holes: [[...inside].reverse()], soft: 0.05 }).translate(0, 0, z + out * 0.05));
    glass.push(sheetOf(inside, 0, smoke).rotateY(out > 0 ? 0 : Math.PI).translate(0, 0, z + out * 0.02));
    for (const x of [-wide * 0.42, 0, wide * 0.42]) solid.push(box(0.05, (high - low) * 0.6, 0.08, x, middle - 0.01, z + out * 0.03, paint));
  }
  return { solid, glass };
}

/** A station around the wheel, and its glass. The cable is at 0, and the way up the lift is +z. */
export function station(type: LiftType): { solid: Geometry; glass: Geometry } {
  const { half, high } = REAL_LIFTS[type];
  const color = ACCENT[type];
  const foot = (w: number, d: number, z: number) => [soft(w, 4.9, d, 0, -high - 1.75, z, concrete, 0.08), ...[-1, 1].flatMap(a => [-1, 1].map(b => disc(0.035, 0.16, [a * (w / 2 - 0.13), -high + 0.76, z + b * (d / 2 - 0.13)], cast, 'y', 6)))];
  if (type === 'button') {
    return {
      solid: crafted(
        ...sides.map(s => pipe([[0, -0.55, s * 0.1], [0, -0.9, s * 0.25], [0, -high - 1, s * 2.0]], 0.11, galvanized, 0.2, 12)), pipe([[0, -0.3, 0], [0, -high - 1, 0]], 0.17, galvanized, 0.1, 16), bone([0, -2.3, -0.95], [0, -2.3, 0.95], 0.06, 0.06, galvanized, 8),
        soft(0.95, 0.62, 1.5, 0, 0.62, 0, color, 0.18), soft(0.99, 0.06, 1.54, 0, 0.44, 0, black), soft(0.9, 0.1, 1.44, 0, 0.97, 0, SNOW, 0.45), disc(0.2, 0.5, [0, 0.3, 0], cast, 'y'), ...[-0.3, -0.1, 0.1, 0.3].flatMap(z => sides.map(s => box(0.02, 0.28, 0.08, s * 0.48, 0.66, z, black))), disc(0.17, 0.5, [0, 0.66, 0.9], galvanized, 'z'),
      ),
      glass: crafted(box(0.02, 0.02, 0.02, 0, 0.6, 0, smoke)),
    };
  }
  if (type === 'chair') {
    // The wheel turns in the open, below a small house with the motor, on two slanted legs of steel.
    const { solid, glass } = shell(1.75, 0.5, 2.45, -1.9, 3.1, color, white);
    const parts = [
      ...solid, soft(1.3, 0.34, 8.6, 0, 0.4, 2.6, galvanized, 0.12), box(3, 0.06, 4.9, 0, 0.53, 0.6, panel), soft(2, 0.14, 4.6, 0, 2.5, 0.6, SNOW, 0.45), disc(0.4, 0.5, [0, 0.25, 0], cast, 'y'),
      soft(0.9, 0.9, 1.4, 0, 1.1, 0, cast), disc(0.34, 1.3, [0, 1.35, 1.6], yellow, 'z'), ...Array.from({ length: 5 }, (_, i) => disc(0.37, 0.04, [0, 1.35, 1.15 + i * 0.2], yellow, 'z')),
      ...foot(1.3, 1.3, 0), ...foot(1.1, 1.1, 6.2), sidePlate([[-0.5, -high + 0.7], [0.5, -high + 0.7], [0.34, -0.35], [-0.34, -0.35]], 0.62, color, { soft: 0.03 }), sidePlate([[5.85, -high + 0.7], [6.55, -high + 0.7], [6.4, 0.3], [5.95, 0.3]], 0.4, galvanized, { soft: 0.02 }),
      bone([0, -1.1, 0.3], [0, 0.3, 2.3], 0.11, 0.11, galvanized, 10), bone([0, -1.2, 6.1], [0, 0.3, 4.3], 0.1, 0.1, galvanized, 10), plate([[-half + 0.25, 0.5], [-half + 0.25, 0.36], [-0.4, 0.2], [0.4, 0.2], [half - 0.25, 0.36], [half - 0.25, 0.5]], 0.3, galvanized).translate(0, 0, 6.4),
      // The red button that stops everything.
      soft(0.24, 0.36, 0.14, 0.45, -high + 1.55, 0, yellow), disc(0.055, 0.06, [0.6, -high + 1.58, 0], red, 'x'),
    ];
    for (const s of sides) parts.push(...wheels(s * half, s, 6, 0.21, 6.4, true), soft(0.05, 0.05, 1.6, s * 1.2, 0.47, 0.6, GLASS));
    return { solid: crafted(...parts), glass: crafted(...glass) };
  }
  // A long hood over the whole way around, where chairs and cabins let go of the cable.
  const [wide, from, to] = [half + 1.15, -half - 1.45, 12.4];
  const middle = (to + from) / 2;
  const { solid, glass } = shell(wide, -0.1, 2.75, from, to, anthracite, color, { slot: half });
  // Below it everything is clad, except for the gap in which the arms of the chairs go around.
  const around = (r: number, end: number, n = 20): Flat[] => [[r, end], [-r, end], ...Array.from({ length: n + 1 }, (_, i): Flat => [-r * Math.cos((i / n) * Math.PI), -r * Math.sin((i / n) * Math.PI)])];
  const lying = (outline: Flat[], thick: number, y: number, hex: number, options?: Parameters<typeof plate>[3]) => plate(outline.map(([x, z]): Flat => [x, -z]), thick, hex, options).rotateX(-Math.PI / 2).translate(0, y, 0);
  const parts: Geometry[] = [
    ...solid, soft(wide * 2 - 3.2, 0.16, to - from - 0.6, 0, 2.8, middle, SNOW, 0.45),
    lying(around(half - 0.42, to - 0.5), 0.12, -0.3, panel, { soft: 0.03 }), lying(around(half - 0.9, to - 1.2), 0.1, -0.38, white, { soft: 0.03 }), lying([[-wide + 0.3, from + 0.1], [-wide + 0.3, to - 0.1], [wide - 0.3, to - 0.1], [wide - 0.3, from + 0.1]], 0.06, 0.62, black, { soft: 0 }),
    lying([[-wide + 0.28, from + 0.1], [-wide + 0.28, to - 0.1], [-half - 0.62, to - 0.1], [-half - 0.62, -0.4], ...around(half + 0.62, 0).slice(2), [half + 0.62, to - 0.1], [wide - 0.28, to - 0.1], [wide - 0.28, from + 0.1]], 0.07, -0.08, panel, { soft: 0.02 }),
    // Columns of steel on concrete, and the machines above.
    ...foot(1.5, 1.7, 0), ...foot(1.3, 1.5, 9), sidePlate([[-0.72, -high + 0.7], [0.72, -high + 0.7], [1.0, -0.35], [-0.6, -0.35]], 0.86, anthracite, { soft: 0.04 }), sidePlate([[8.45, -high + 0.7], [9.55, -high + 0.7], [9.4, -0.35], [8.3, -0.35]], 0.7, anthracite, { soft: 0.04 }),
    soft(1.3, 0.8, 2.2, 0, 1.15, 0.4, cast, 0.15), disc(0.42, 1.7, [0, 1.3, 2.5], blue, 'z', 24), ...Array.from({ length: 7 }, (_, i) => disc(0.45, 0.04, [0, 1.3, 1.9 + i * 0.2], blue, 'z', 24)), soft(0.9, 1.1, 2.6, 0, 1.2, 6.4, panel, 0.1), soft(0.94, 0.16, 2.64, 0, 1.3, 6.4, color, 0.1),
    soft(0.24, 0.36, 0.14, -0.5, -high + 1.6, 9, yellow), disc(0.055, 0.06, [-0.64, -high + 1.63, 9], red, 'x'), soft(0.05, 0.7, 0.55, 0.38, -high + 1.75, 9, black),
  ];
  for (const s of sides) {
    // A row of tires that slows them down and speeds them up again, and the rail for their rollers.
    for (let z = 0.3; z < to - 0.8; z += isPlain() ? 1 : 0.5) parts.push(...sheave(0.23, 0.13, [s * (half + 0.02), 0.95, z], rubber, galvanized, 'x', 16));
    parts.push(box(0.1, 0.16, to - 1, s * (half - 0.2), 0.95, to / 2 - 0.2, galvanized), box(0.09, 0.05, to, s * (half + 0.46), -0.09, to / 2, galvanized), ...[2.5, 6, 9.5].map(z => soft(0.16, 0.03, 1.7, s * (half + 0.86), -0.12, z, GLASS)));
    for (let z = from + 1.2; z < to; z += 1.9) parts.push(box(0.09, 1.5, 0.09, s * (wide - 0.42), 1.1, z, galvanized));
  }
  return { solid: crafted(...parts), glass: crafted(...glass) };
}

/** The cabin of the person who runs the lift, with windows all around. y = 0 is the snow. */
export function booth(type: LiftType): { solid: Geometry; glass: Geometry } {
  const color = type === 'fast' || type === 'gondola' ? anthracite : ACCENT[type];
  const [w, d, h, sill] = [1.15, 1.35, 2.55, 1.15];
  const wall = (x: number, z: number, wide: number, deep: number) => soft(wide, sill, deep, x, sill / 2 + 0.2, z, color, 0.1);
  const parts: Geometry[] = [
    box(w * 2 + 0.3, 2.3, d * 2 + 0.3, 0, -0.95, 0, concrete), wall(0, d, w * 2, 0.09), wall(0, -d, w * 2, 0.09), wall(w, 0, 0.09, d * 2), wall(-w, 0, 0.09, d * 2), box(w * 2, 0.05, d * 2, 0, 0.23, 0, felt),
    soft(w * 2 + 0.55, 0.16, d * 2 + 0.55, 0, h + 0.12, 0, color, 0.3), soft(w * 2 + 0.45, 0.16, d * 2 + 0.45, 0, h + 0.27, 0, SNOW, 0.45), soft(w * 2 + 0.58, 0.05, d * 2 + 0.58, 0, h + 0.1, 0, ACCENT[type]),
    // A desk with its screen, and a lamp.
    box(w * 2 - 0.2, 0.06, 0.55, 0, 1.15, d - 0.35, panel), soft(0.55, 0.36, 0.04, 0.3, 1.42, d - 0.3, black), box(0.5, 0.3, 0.045, 0.3, 1.43, d - 0.305, 0x3f7fb5), soft(0.9, 0.03, 0.12, 0, h + 0.03, 0, GLASS),
    // The door with a handle, and a step.
    soft(0.07, 2.05, 0.85, -w - 0.03, 1.25, -0.6, color, 0.1), soft(0.05, 0.03, 0.14, -w - 0.09, 1.25, -0.3, chrome), box(0.5, 0.1, 1, -w - 0.4, 0.16, -0.6, galvanized),
  ];
  for (const a of sides) for (const b of sides) parts.push(soft(0.11, h, 0.11, a * w, h / 2 + 0.1, b * d, color, 0.15));
  parts.push(box(0.05, h - sill, 0.05, w, (h + sill) / 2 + 0.1, 0, color), ...sides.map(b => box(0.05, h - sill, 0.05, 0, (h + sill) / 2 + 0.1, b * d, color)));
  const top = (h + sill) / 2 + 0.15;
  return { solid: crafted(...parts), glass: crafted(...sides.flatMap(s => [box(w * 2, h - sill, 0.015, 0, top, s * d, smoke), box(0.015, h - sill, d * 2, s * w, top, 0, smoke)])) };
}

/** What lies and stands on the snow where people get on: a carpet with marked lanes, ropes that lead in from the right, and signs. y = 0 is the snow. */
export function entrance(type: LiftType): Geometry {
  const { half, seats, wide: gap } = REAL_LIFTS[type];
  const cabins = type === 'gondola';
  const x = -half + (cabins ? -1.6 : 0);
  const color = ACCENT[type];
  const wide = cabins ? 1.9 : type === 'button' ? 1.1 : seats * gap + 0.5;
  const [from, to] = [-3.2, 4.4];
  const [long, middle] = [to - from, (to + from) / 2];
  const TOP = 0.05;
  const parts: Geometry[] = [
    box(wide, 0.6, long, x, TOP - 0.3, middle, panel), ...sides.map(s => box(0.5, 0.6, long, x + s * (wide / 2 + 0.25), TOP - 0.305, middle, rubber)), ...sides.map(s => box(0.05, 0.62, long, x + s * (wide / 2 + 0.01), TOP - 0.3, middle, galvanized)),
    // The place to wait, a red field where one sits down, and a line at each end.
    box(wide - 0.16, 0.6, 2.1, x, TOP - 0.296, 3.1, red), box(wide, 0.6, 0.12, x, TOP - 0.292, from + 0.5, red), box(wide, 0.6, 0.12, x, TOP - 0.29, 4.1, white),
  ];
  const lanes = cabins || type === 'button' ? 1 : seats;
  for (let i = 0; i <= lanes; i++) for (let z = from + 0.7; z < 2; z += 0.34) parts.push(box(0.07, 0.6, 0.17, x + (i - lanes / 2) * (cabins ? 1.5 : type === 'button' ? 0.8 : gap), TOP - 0.294, z, red));
  const post = (px: number, pz: number, h = 1.12) => [bone([px, -0.6, pz], [px, h, pz], 0.035, 0.035, black, 10), disc(0.05, 0.05, [px, h, pz], color, 'y', 12), disc(0.16, 0.05, [px, 0.03, pz], rubber, 'y', 20)];
  // A band that hangs down a bit.
  const band = (a: Flat, b: Flat) => Array.from({ length: 6 }, (_, i) => {
    const p = (f: number): Vec3 => [a[0] + (b[0] - a[0]) * f, 1.02 - Math.sin(f * Math.PI) * 0.09, a[1] + (b[1] - a[1]) * f];
    const [q, r] = [p(i / 6), p((i + 1) / 6)];
    return painted(new THREE.BoxGeometry(0.012, 0.055, Math.hypot(r[0] - q[0], r[2] - q[2])).rotateX(Math.atan2(q[1] - r[1], Math.hypot(r[0] - q[0], r[2] - q[2]))).rotateY(Math.atan2(r[0] - q[0], r[2] - q[2])).translate((q[0] + r[0]) / 2, (q[1] + r[1]) / 2, (q[2] + r[2]) / 2), color);
  });
  // The band on the left keeps them out of the way of chairs that come around the wheel.
  const edge = -half + wide / 2;
  const left: Flat[] = [[edge + 0.5, -4.4], [edge + 0.9, -7.2], [edge + 0.2, -10]];
  const right: Flat[] = [[x - wide / 2 - 2.2, 6.4], [x - wide / 2 - 4.4, 5.6]];
  for (const line of [left, right]) line.forEach((p, i) => parts.push(...post(...p), ...(i ? band(line[i - 1], p) : [])));
  // A round blue sign with a white arrow toward the lift, for whoever comes from behind, and one from the right.
  for (const [sx, sz, turn] of [[x - wide / 2 - 1.9, -1.2, Math.PI], [x - wide / 2 - 2.6, 4.6, Math.PI * 1.5]]) {
    const arrow: Flat[] = [[-0.28, 0], [-0.02, 0.24], [-0.02, 0.09], [0.26, 0.09], [0.26, -0.09], [-0.02, -0.09], [-0.02, -0.24]];
    parts.push(...[disc(0.45, 0.035, [0, 0, 0], white, 'z', 36), disc(0.415, 0.045, [0, 0, 0], blue, 'z', 36), plate([...arrow].reverse(), 0.055, white, { soft: 0 })].map(p => p.rotateY(turn).translate(sx, 2.1, sz)), bone([sx, -0.6, sz], [sx, 2.5, sz], 0.032, 0.032, galvanized, 10));
  }
  return crafted(...parts);
}

/** What is far away, from much fewer pieces: a carrier with its bar or doors closed, a tower and a station. */
export const farCarrier = (type: 'chair' | 'fast' | 'gondola'): Geometry => coarse(() => {
  const more = type === 'gondola' ? [door(-1), door(1)] : [bar(type).translate(...(HINGE.map(v => v * SCALE) as Vec3))];
  return merged(type === 'gondola' ? cabin() : chair(type), ...more);
});
export const farTower = (type: LiftType): Geometry => coarse(() => tower(type));
export const farStation = (type: LiftType): Geometry => coarse(() => station(type).solid);

/** What is seen on the map: the same shapes, but without a clamp and a bar, since everything there is drawn larger, and with dark glass. Still in real meters. */
export const mapCarrier = (type: 'chair' | 'fast' | 'gondola', glass: number): Geometry => coarse(() => {
  const closed = HINGE.map(v => v * SCALE) as Vec3;
  if (type !== 'gondola') return merged(chair(type, false), ...(type === 'fast' ? [painted(cover().glass.rotateX(-2.6).scale(1, 0.9, 0.45).translate(...closed), glass)] : []));
  return merged(cabin(false), door(-1), door(1), rack(-1), rack(1), ...[panes(true), doorPane(-1, true), doorPane(1, true)].map(p => painted(p, glass)));
});
/** The hood of a station with its windows, around 0 and 1 m in each direction. */
export const mapHood = (paint: number, accent: number, glass: number, ribs: number): Geometry => {
  const { solid, glass: windows } = shell(3.6, 0, 2.2, -ribs, ribs, paint, accent, { thick: true });
  // Snow stays on whatever faces the sky, but not on windows.
  for (const { attributes: { normal } } of windows) for (let i = 0; i < normal.count; i++) {
    const flat = Math.hypot(normal.getX(i), normal.getZ(i)) || 1;
    normal.setXYZ(i, normal.getX(i) / flat, 0, normal.getZ(i) / flat);
  }
  return crafted(...solid, ...windows.map(w => painted(w, glass))).scale(1 / 7.2 / SCALE, 1 / 2.2 / SCALE, 1 / (ribs * 2 + 0.36) / SCALE);
};
