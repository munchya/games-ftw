import * as THREE from 'three';
import { LIFTS, type LiftType } from '../data/lifts';
import { CROWD } from '../data/guests';
import type { LiftPlan } from '../sim/lift';
import { LiftLine, REAL_LIFTS } from '../sim/liftline';
import type { Terrain } from '../sim/terrain';
import { COLORS, HUT, TOW } from './liftparts';
import { mark } from './solids';
import { bone, box, GLASS, merged, painted, SCALE, soft, stillToy, toy } from './world';

type Geometry = THREE.BufferGeometry;
type Vec3 = [number, number, number];
const [STEEL, DARK, RUBBER, WHITE, CONCRETE, SNOW, YELLOW, GREY] = [0xa4aebb, 0x3a4354, 0x1d2026, 0xeef1f5, 0xb4b3b0, 0xf6f9fd, 0xf2c200, 0x59616f];
/** Everything here is built in meters. +z is up the lift, and -x is its right side, where chairs go up. */
const real = (...parts: Geometry[]): Geometry => merged(...parts).scale(SCALE, SCALE, SCALE);
const disc = (radius: number, thick: number, at: Vec3, hex: number, axis: 'x' | 'y', sides = 20): Geometry => {
  const shape = new THREE.CylinderGeometry(radius, radius, thick, sides);
  if (axis === 'x') shape.rotateZ(Math.PI / 2);
  return painted(shape.translate(...at), hex);
};
const pipe = (points: Vec3[], r: number, hex: number, sides = 8): Geometry[] => points.slice(1).flatMap((p, i) => [bone(points[i], p, r, r, hex, sides), painted(new THREE.SphereGeometry(r, sides, 6).translate(...p), hex)]);
/** Where the bar and the cover turn: above the back of the seats. */
const HINGE: Vec3 = [0, -2.02, -0.34];

/** The clamp on the cable. Lifts that let go of it have a larger one, with rollers and a spring. */
const grip = (loose: boolean): Geometry[] => loose
  ? [soft(0.2, 0.26, 0.62, 0, 0.02, 0, DARK), disc(0.11, 0.08, [0.16, 0.14, 0.2], RUBBER, 'x'), disc(0.11, 0.08, [0.16, 0.14, -0.2], RUBBER, 'x'), disc(0.06, 0.5, [0, -0.1, 0], YELLOW, 'x', 12), soft(0.1, 0.1, 0.5, -0.12, 0.1, 0, STEEL)]
  : [soft(0.13, 0.2, 0.36, 0, -0.02, 0, DARK), disc(0.04, 0.22, [0, 0.03, 0.1], STEEL, 'x', 10), disc(0.04, 0.22, [0, 0.03, -0.1], STEEL, 'x', 10)];

/** A chair without its bar: one arm from the cable, a frame of bent pipes, and a seat with a back for each person. */
function chair(type: 'chair' | 'fast'): Geometry {
  const { seats, wide, drop } = REAL_LIFTS[type];
  const color = COLORS[type];
  const half = (seats * wide) / 2 + 0.07;
  const fine = type === 'fast';
  const parts: Geometry[] = [
    ...grip(fine), ...pipe([[0, -0.05, 0], [0, -0.35, -0.1], [0, -1.05, -0.36], [0, -1.5, -0.4]], 0.055, STEEL, 10), soft(0.16, 0.16, 0.16, 0, -1.5, -0.4, DARK),
    // The frame: over the heads, down both sides, and forward under the seats.
    ...pipe([[-half + 0.25, -1.5, -0.4], [half - 0.25, -1.5, -0.4]], 0.04, STEEL),
    ...[-1, 1].flatMap(s => [
      ...pipe([[s * (half - 0.25), -1.5, -0.4], [s * (half - 0.07), -1.57, -0.4], [s * half, -1.75, -0.4], [s * half, -drop - 0.02, -0.34], [s * half, -drop - 0.1, -0.24], [s * half, -drop - 0.08, 0.26]], 0.032, STEEL),
      // Armrests.
      ...pipe([[s * half, -drop + 0.25, -0.34], [s * half, -drop + 0.25, 0.12]], 0.022, STEEL), soft(0.06, 0.035, 0.34, s * half, -drop + 0.28, -0.04, RUBBER),
    ]),
    bone([-half, -drop - 0.1, -0.22], [half, -drop - 0.1, -0.22], 0.025, 0.025, STEEL, 8), bone([-half, -drop - 0.09, 0.2], [half, -drop - 0.09, 0.2], 0.025, 0.025, STEEL, 8),
  ];
  for (let i = 0; i < seats; i++) {
    const x = (i - (seats - 1) / 2) * wide;
    const back = (...p: Geometry[]) => p.map(g => g.rotateX(-0.16).translate(x, -drop + 0.02, -0.29));
    if (fine) parts.push(
      soft(wide - 0.04, 0.09, 0.52, x, -drop - 0.045, 0, RUBBER), soft(wide - 0.1, 0.03, 0.42, x, -drop + 0.005, 0.01, color),
      ...back(soft(wide - 0.04, 0.74, 0.08, 0, 0.42, 0, RUBBER), soft(wide - 0.12, 0.4, 0.03, 0, 0.3, 0.045, color), soft(wide - 0.22, 0.15, 0.05, 0, 0.68, 0.045, GREY)),
    );
    // Slats on the older ones.
    else parts.push(...[-0.2, -0.1, 0, 0.1, 0.2].map(z => soft(wide - 0.03, 0.035, 0.085, x, -drop - 0.02, z, color)), ...back(...[0.12, 0.23, 0.34, 0.45].map(y => soft(wide - 0.03, 0.085, 0.03, 0, y, 0, color))));
  }
  return real(...parts);
}
/** The safety bar with its footrests, closed, turning around 0. */
function bar(type: 'chair' | 'fast'): Geometry {
  const { seats, wide, drop } = REAL_LIFTS[type];
  const half = (seats * wide) / 2 - 0.02;
  const low = -drop - HINGE[1];
  const parts: Geometry[] = [
    ...[-1, 1].flatMap(s => pipe([[s * half, 0, 0], [s * half, low + 0.42, 0.62], [s * half, low + 0.3, 0.7]], 0.021, STEEL)),
    bone([-half, low + 0.3, 0.7], [half, low + 0.3, 0.7], 0.032, 0.032, RUBBER, 10),
  ];
  for (let i = 0; i < seats; i++) {
    const x = (i - (seats - 1) / 2) * wide;
    parts.push(...pipe([[x, low + 0.3, 0.7], [x, low - 0.3, 0.68], [x, low - 0.42, 0.62]], 0.016, STEEL, 6), bone([x - 0.2, low - 0.42, 0.62], [x + 0.2, low - 0.42, 0.62], 0.022, 0.022, RUBBER, 8));
  }
  return real(...parts);
}
/** The wind cover of a fast chair, open: a piece of a bubble, turning around 0. */
function bubble(): Geometry {
  const { seats, wide } = REAL_LIFTS.fast;
  const cover = new THREE.CylinderGeometry(1.02, 1.02, seats * wide + 0.2, 24, 1, true, 0, Math.PI * 0.5).rotateZ(Math.PI / 2).rotateX(-2.15);
  return real(painted(cover.translate(0, -0.28, 0.1), 0x8fc4e6));
}

/** Half the size of a cabin, the height of its floor and its roof below the cable. */
const CABIN = { x: 0.98, z: 1.1, floor: -3.25, roof: -1.02, sill: -2.42, top: -1.32 };
/** The outline of a cabin from above, with round corners, `out` meters larger. */
const outline = (out: number, n = 40): [number, number][] => Array.from({ length: n + 1 }, (_, i) => {
  const a = (i / n) * Math.PI * 2;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const square = (Math.abs(c) ** 5 + Math.abs(s) ** 5) ** (1 / 5);
  return [(c / square) * (CABIN.x + out), (s / square) * (CABIN.z + out)];
});
/** A wall around the cabin through these heights. `gap` leaves the door open. */
function wall(rings: [y: number, out: number][], hex: number, gap: boolean): Geometry {
  const spots: number[] = [];
  const index: number[] = [];
  const n = 40;
  for (const [y, out] of rings) for (const [x, z] of outline(out, n)) spots.push(x, y, z);
  const around = outline(0, n);
  for (let r = 1; r < rings.length; r++) for (let i = 0; i < n; i++) {
    const [x, z] = [(around[i][0] + around[i + 1][0]) / 2, (around[i][1] + around[i + 1][1]) / 2];
    if (gap && x < 0 && Math.abs(z) < 0.5) continue;
    const [a, b] = [(r - 1) * (n + 1) + i, r * (n + 1) + i];
    index.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const shape = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(spots, 3)).setIndex(index);
  shape.computeVertexNormals();
  return painted(shape, hex);
}
const lid = (y: number, out: number, hex: number, up: boolean): Geometry => {
  const shape = new THREE.Shape(outline(out).map(([x, z]) => new THREE.Vector2(x, up ? -z : z)));
  return painted(new THREE.ShapeGeometry(shape).rotateX(up ? -Math.PI / 2 : Math.PI / 2).translate(0, y, 0), hex);
};
/** A cabin for six without its glass and its door, which is on the right. */
function cabin(): Geometry {
  const color = COLORS.gondola;
  const { floor, roof, sill, top, x, z } = CABIN;
  const parts: Geometry[] = [
    ...grip(true), ...pipe([[0, -0.05, 0], [0.16, -0.3, 0], [0.16, -0.72, 0], [0, -0.96, 0]], 0.065, STEEL, 10), soft(0.5, 0.1, 0.9, 0, -0.99, 0, DARK),
    // Roof, the lower half, and the same from inside.
    wall([[top, 0], [top + 0.12, 0], [roof - 0.06, -0.08], [roof, -0.24]], WHITE, false), lid(roof, -0.24, WHITE, true), lid(top + 0.02, -0.02, GREY, false),
    wall([[floor - 0.06, -0.12], [floor + 0.06, -0.01], [floor + 0.4, 0.02], [sill, 0]], color, true), wall([[sill, -0.05], [floor + 0.05, -0.05]], GREY, true), wall([[sill - 0.05, 0.012], [sill, 0.012]], WHITE, true),
    lid(floor + 0.02, -0.03, DARK, true), lid(floor - 0.06, -0.12, DARK, false),
  ];
  // Posts between the windows, and on both sides of the door.
  for (const [px, pz] of [[x - 0.13, z - 0.13], [-x + 0.13, z - 0.13], [x - 0.13, -z + 0.13], [-x + 0.13, -z + 0.13], [x - 0.02, 0], [-x + 0.03, 0.52], [-x + 0.03, -0.52]]) parts.push(soft(0.07, top - sill + 0.06, 0.07, px, (top + sill) / 2, pz, DARK));
  for (const s of [-1, 1]) {
    // Two benches that face each other, and skis in the rack outside.
    parts.push(soft(1.7, 0.1, 0.44, 0, floor + 0.42, s * 0.78, RUBBER), soft(1.6, 0.34, 0.3, 0, floor + 0.2, s * 0.84, GREY), soft(1.7, 0.42, 0.07, 0, floor + 0.72, s * 0.99, RUBBER));
    parts.push(soft(0.09, 0.3, 0.42, -x - 0.03, floor + 0.35, s * 0.78, DARK), bone([-x - 0.07, sill + 0.35, s * 0.6], [-x - 0.07, sill + 0.35, s * 0.95], 0.015, 0.015, STEEL));
    [0x2f7de1, YELLOW, 0xe8edf4].forEach((hex, i) => parts.push(soft(0.03, 1.62, 0.085, -x - 0.1, floor + 1.06, s * (0.66 + i * 0.12), s > 0 ? hex : [0x35a853, 0x2f343f, 0xe0402f][i])));
  }
  return real(...parts);
}
/** One half of its door, with the middle of the doorway at 0. */
const door = (s: number): Geometry => {
  const { floor, sill, top, x } = CABIN;
  return real(soft(0.05, sill - floor - 0.02, 0.5, -x - 0.045, (sill + floor) / 2 + 0.02, s * 0.25, COLORS.gondola), ...[0.02, 0.48].map(z => soft(0.05, top - sill, 0.05, -x - 0.045, (top + sill) / 2, s * z, DARK)), soft(0.05, 0.06, 0.5, -x - 0.045, top, s * 0.25, DARK), soft(0.03, 0.5, 0.03, -x - 0.08, sill - 0.05, s * 0.07, STEEL));
};
const panes = (): Geometry => real(wall([[CABIN.sill, 0], [CABIN.top, 0]], 0x9cc3dc, true));
const doorPane = (): Geometry => real(painted(new THREE.BoxGeometry(0.01, CABIN.top - CABIN.sill, 0.96).translate(-CABIN.x - 0.04, (CABIN.top + CABIN.sill) / 2, 0), 0x9cc3dc));

/** A tower that carries the cable at 0, far enough down to reach into the snow. */
function tower(type: LiftType): Geometry {
  const { half, tower: high } = REAL_LIFTS[type];
  const slim = type === 'button';
  const [low, thin] = slim ? [0.2, 0.15] : type === 'chair' ? [0.42, 0.3] : [0.52, 0.36];
  const arm = half + (slim ? 0.25 : 0.7);
  const parts: Geometry[] = [
    painted(new THREE.CylinderGeometry(thin, low, high + 4, 20).translate(0, -high / 2 - 1.6, 0), STEEL), painted(new THREE.CylinderGeometry(low * 1.9, low * 2, 3.3, 20).translate(0, -high - 1.35, 0), CONCRETE),
    ...[0.3, 0.64].map(f => disc((low + (thin - low) * f) * 1.3, 0.07, [0, -high * (1 - f), 0], STEEL, 'y')),
    // The cross arm gets thinner toward its ends.
    ...[-1, 1].map(s => bone([0, 0.42, 0], [s * arm, 0.46, 0], slim ? 0.1 : 0.24, slim ? 0.07 : 0.13, STEEL, 12)), soft(0.7, slim ? 0.25 : 0.6, slim ? 0.3 : 0.7, 0, 0.35, 0, slim ? STEEL : COLORS[type]),
    // A plate with the number, at the height of a skier's eyes on a chair.
    soft(0.05, 0.5, 0.5, 0, -2.2, thin + 0.25, YELLOW), bone([0, -2.2, 0], [0, -2.2, thin + 0.25], 0.03, 0.03, DARK),
  ];
  const wheels = slim ? 2 : 8;
  const step = slim ? 0.3 : 0.44;
  for (const s of [-1, 1]) {
    const x = s * half;
    // The cable lies on a row of wheels, in pairs on small beams that can tip.
    parts.push(soft(0.09, 0.14, wheels * step, x + s * 0.2, -0.16, 0, DARK), soft(0.12, 0.5, 0.2, x + s * 0.2, 0.15, 0, DARK));
    for (let i = 0; i < wheels; i++) parts.push(disc(slim ? 0.12 : 0.2, 0.1, [x, slim ? -0.13 : -0.215, (i - (wheels - 1) / 2) * step], RUBBER, 'x', 16), disc(slim ? 0.07 : 0.13, 0.13, [x, slim ? -0.13 : -0.215, (i - (wheels - 1) / 2) * step], STEEL, 'x', 12));
    if (slim) continue;
    for (let i = 0; i < wheels; i += 2) parts.push(soft(0.06, 0.1, 0.56, x + s * 0.12, -0.2, (i - (wheels - 2) / 2) * step, YELLOW));
    // A walkway with a railing outside.
    parts.push(box(0.6, 0.04, 3.9, x + s * 0.62, -0.1, 0, GREY));
    for (const y of [0.45, 0.95]) parts.push(bone([x + s * 0.9, y, -1.95], [x + s * 0.9, y, 1.95], 0.022, 0.022, YELLOW, 6));
    for (const z of [-1.95, -0.65, 0.65, 1.95]) parts.push(bone([x + s * 0.9, -0.1, z], [x + s * 0.9, 0.95, z], 0.022, 0.022, YELLOW, 6));
    // The frame above it, for lifting the cable.
    parts.push(...pipe([[x - s * 0.5, 0.5, 0], [x - s * 0.5, 1.9, 0], [x + s * 0.35, 1.9, 0], [x + s * 0.35, 0.5, 0]], 0.06, STEEL));
  }
  if (!slim) {
    for (const x of [-0.2, 0.2]) parts.push(bone([x, -high + 1.5, -low - 0.22], [x, 0.4, -thin - 0.22], 0.025, 0.025, GREY, 6));
    for (let y = -high + 1.6; y < 0.35; y += 0.32) {
      const z = -low - 0.22 + ((y + high - 1.5) / (high - 1.1)) * (low - thin);
      parts.push(bone([-0.2, y, z], [0.2, y, z], 0.016, 0.016, GREY, 5));
    }
  }
  return real(...parts);
}

/** The big wheel, lying around 0. */
function wheel(type: LiftType): Geometry {
  const { half } = REAL_LIFTS[type];
  return real(
    ...[-0.09, 0.09].map(y => painted(new THREE.TorusGeometry(half - 0.02, 0.045, 8, 56).rotateX(Math.PI / 2).translate(0, y, 0), YELLOW)), painted(new THREE.TorusGeometry(half - 0.08, 0.07, 8, 56).rotateX(Math.PI / 2), RUBBER),
    painted(new THREE.TorusGeometry(half - 0.24, 0.07, 8, 56).rotateX(Math.PI / 2), YELLOW), disc(0.36, 0.5, [0, 0, 0], DARK, 'y', 24), disc(0.2, 0.62, [0, 0, 0], STEEL, 'y', 16),
    ...Array.from({ length: type === 'button' ? 5 : 8 }, (_, i, n = type === 'button' ? 5 : 8) => (i / n) * Math.PI * 2).map(a => bone([Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3], [Math.cos(a) * (half - 0.24), 0, Math.sin(a) * (half - 0.24)], 0.09, 0.06, YELLOW, 8)),
  );
}

/** A station around the wheel. The cable is at 0, and the way up the lift is +z. */
function station(type: LiftType): Geometry {
  const { half, high } = REAL_LIFTS[type];
  const color = COLORS[type];
  const pillar = (w: number, d: number, top: number, z: number, hex = CONCRETE) => soft(w, high + top + 4, d, 0, (top - high - 4) / 2, z, hex, 0.2);
  if (type === 'button') {
    return real(
      pillar(0.34, 0.34, -0.35, 0, STEEL), ...[-1, 1].map(s => bone([0, -0.9, s * 0.1], [0, -high - 1, s * 1.9], 0.09, 0.11, STEEL, 10)),
      soft(0.9, 0.75, 1.5, 0, 0.6, 0, color), soft(0.96, 0.1, 1.56, 0, 1.02, 0, SNOW), soft(0.5, 0.3, 0.5, 0, 0.3, 0, DARK),
    );
  }
  if (type === 'chair') {
    // The wheel turns in the open, below a small house with the motor.
    const parts = [
      pillar(0.85, 0.95, -0.45, 0), soft(1.2, 0.24, 1.3, 0, -high + 0.05, 0, CONCRETE), soft(0.9, 0.3, 1, 0, -high + 0.62, 0, YELLOW),
      soft(1.5, 0.4, 7.8, 0, 0.55, 2.9, STEEL), soft(2.5, 1.35, 4.6, 0, 1.4, 0.6, color, 0.22), soft(2.54, 0.34, 3.5, 0, 1.5, 0.6, 0x2b3c58), soft(2.3, 0.2, 4.4, 0, 2.14, 0.6, SNOW, 0.45), soft(0.5, 0.6, 0.7, 0.5, 2.3, -0.6, WHITE),
      pillar(0.5, 0.5, 0.4, 6.3, STEEL), soft(1, 0.2, 1, 0, -high + 0.04, 6.3, CONCRETE),
      bone([0, -1.2, 6.3], [0, 0.4, 4.2], 0.11, 0.11, STEEL, 10), bone([0, -1.6, 0.2], [0, 0.4, 2.4], 0.12, 0.12, STEEL, 10),
    ];
    for (const s of [-1, 1]) {
      parts.push(bone([0, 0.6, 6.5], [s * (half + 0.3), 0.5, 6.5], 0.15, 0.1, STEEL, 10), soft(0.09, 0.14, 2.6, s * (half + 0.2), -0.12, 6.5, DARK));
      for (let i = 0; i < 6; i++) parts.push(disc(0.2, 0.1, [s * half, 0.215, 5.4 + i * 0.44], RUBBER, 'x', 16), disc(0.13, 0.13, [s * half, 0.215, 5.4 + i * 0.44], STEEL, 'x', 12));
      parts.push(soft(0.05, 0.3, 1.6, s * 1.27, 1.45, 0.6, GLASS));
    }
    return real(...parts);
  }
  // A long hood over the whole way around, where chairs and cabins let go of the cable.
  const [wide, from, to] = [half * 2 + 2.3, -half - 1.5, 12.4];
  const [long, middle] = [to - from, (to + from) / 2];
  const parts: Geometry[] = [
    soft(wide, 1.55, long, 0, 1.35, middle, WHITE, 0.46), soft(wide + 0.08, 0.34, long - 1.1, 0, 0.86, middle, color, 0.4), soft(wide + 0.06, 0.52, long - 2.6, 0, 1.45, middle, 0x24344f, 0.3), soft(wide - 0.7, 0.24, long - 0.6, 0, 2.14, middle, SNOW, 0.48),
    soft(wide - 0.5, 0.08, long - 0.7, 0, 0.56, middle, GREY), soft(1.1, 0.5, 1.9, 0.9, 2.4, middle - 3, WHITE),
    pillar(0.9, 1.25, -0.45, 0), pillar(0.9, 1.1, 0.5, 9), ...[0, 9].flatMap(z => [soft(1.3, 0.22, 1.7, 0, -high + 0.04, z, CONCRETE), soft(0.94, 0.26, 1.29, 0, -high + 0.6, z, YELLOW)]), pillar(0.5, 0.6, 0.5, 4.6, STEEL),
    soft(0.03, 0.9, 0.7, 0.46, -high + 1.7, 9, DARK),
  ];
  for (let z = from + 1.6; z < to - 1; z += 1.5) parts.push(soft(wide + 0.1, 0.54, 0.09, 0, 1.45, z, WHITE));
  for (const s of [-1, 1]) {
    // Steel arms from the pillars, a rail for the clamps, and a row of tires that push them along.
    for (const z of [0, 9]) parts.push(bone([s * 0.3, -0.75, z + 0.5], [s * (half + 0.3), 0.5, z + 1], 0.12, 0.09, STEEL, 10));
    parts.push(soft(0.12, 0.16, long - 4, s * (half + 0.3), 0.3, middle + 1, DARK), soft(0.07, 0.09, long - 4, s * (half - 0.32), 0.08, middle + 1, YELLOW));
    for (let z = 0.3; z < to - 1; z += 0.48) parts.push(disc(0.22, 0.13, [s * half, 0.4, z], RUBBER, 'x', 16), disc(0.11, 0.16, [s * half, 0.4, z], STEEL, 'x', 10));
    for (const z of [0.5, 4.5, 8.5]) parts.push(soft(0.12, 0.05, 1.5, s * (half + 0.85), 0.5, z, GLASS));
  }
  return real(...parts);
}

/** What lies and stands on the snow where people get on: a mat, a line to wait at, ropes that lead in from the right, and signs. y = 0 is the snow. */
function entrance(type: LiftType): Geometry {
  const { half } = REAL_LIFTS[type];
  const x = -half;
  const color = COLORS[type];
  const out = type === 'gondola' ? -1.5 : 0;
  const wide = type === 'gondola' ? 1.6 : type === 'button' ? 1.1 : REAL_LIFTS[type].seats * 0.68 + 0.5;
  const parts: Geometry[] = [
    box(wide, 0.05, 2.6, x + out, 0.02, 2.6, 0x3d4a5a), box(wide, 0.055, 0.14, x + out, 0.022, 3.4, WHITE), box(wide, 0.05, 0.3, x + out, 0.02, -2.6, 0xd8392b),
  ];
  const post = (px: number, pz: number, h = 1.15) => [bone([px, -0.6, pz], [px, h, pz], 0.045, 0.045, 0x2f5fae, 8), painted(new THREE.SphereGeometry(0.06, 8, 6).translate(px, h, pz), YELLOW)];
  const rope = (a: [number, number], b: [number, number]) => [0.55, 1].flatMap(y => [0, 1, 2, 3].map(i => {
    const p = (f: number): Vec3 => [a[0] + (b[0] - a[0]) * f, y - Math.sin(f * Math.PI) * 0.12, a[1] + (b[1] - a[1]) * f];
    return bone(p(i / 4), p((i + 1) / 4), 0.014, 0.014, color, 5);
  }));
  // The rope on the left keeps them out of the way of chairs that come around the wheel.
  const left: [number, number][] = [[x + wide / 2 + 0.5, -4.4], [x + wide / 2 + 0.9, -7.2], [x + wide / 2 + 0.2, -10]];
  const right: [number, number][] = [[x - wide / 2 - 2.2, 6.4], [x - wide / 2 - 4.4, 5.6]];
  for (const line of [left, right]) line.forEach((p, i) => parts.push(...post(...p), ...(i ? rope(line[i - 1], p) : [])));
  // A round blue sign with a white arrow toward the lift, for whoever comes from behind, and one from the right.
  for (const [sx, sz, turn, way] of [[x - wide / 2 - 1.9, -1.2, Math.PI, -1], [x - wide / 2 - 2.6, 4.6, Math.PI / 2 + Math.PI, -1]] as const) {
    const sign = [disc(0.47, 0.05, [0, 0, 0], WHITE, 'y', 28).rotateX(Math.PI / 2), disc(0.43, 0.06, [0, 0, 0], 0x1f62c9, 'y', 28).rotateX(Math.PI / 2), box(0.44, 0.1, 0.07, 0, 0, 0, WHITE), ...[-1, 1].map(s => box(0.26, 0.09, 0.07, 0, 0, 0, WHITE).rotateZ(s * 0.75).translate(way * 0.14, way * s * -0.085, 0))];
    parts.push(...sign.map(p => p.rotateY(turn).translate(sx, 2.15, sz)), bone([sx, -0.6, sz], [sx, 2.1, sz], 0.045, 0.045, STEEL, 8));
  }
  return real(...parts);
}

/** Built the first time somebody skis, and used by every lift of its kind. */
interface Parts {
  station: Geometry;
  tower: Geometry;
  wheel: Geometry;
  entrance: Geometry;
  carrier: Geometry;
  bar?: Geometry;
  cover?: Geometry;
  doors?: Geometry[];
  panes?: Geometry[];
}
const made = new Map<LiftType, Parts>();
const partsOf = (type: LiftType): Parts => {
  let parts = made.get(type);
  if (!parts) made.set(type, (parts = {
    station: station(type), tower: tower(type), wheel: wheel(type), entrance: entrance(type),
    ...(type === 'button' ? { carrier: TOW } : type === 'gondola' ? { carrier: cabin(), doors: [door(-1), door(1)], panes: [panes(), doorPane()] } : { carrier: chair(type), bar: bar(type), ...(type === 'fast' ? { cover: bubble() } : {}) }),
  }));
  return parts;
};
/** Shapes that must not be thrown away with a single lift. */
export const realShapes = (): Geometry[] => [...made.values()].flatMap(({ doors = [], panes: glass = [], bar: b, cover, ...others }) => [...Object.values(others) as Geometry[], ...doors, ...glass, ...(b ? [b] : []), ...(cover ? [cover] : [])]);
const clear = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.3, roughness: 0.12, metalness: 0.1, depthWrite: false, side: THREE.DoubleSide });

const smooth = (v: number): number => {
  const f = Math.min(1, Math.max(0, v));
  return f * f * (3 - 2 * f);
};
export interface Seat {
  at: THREE.Vector3;
  turn: number;
  size: number;
  sits: boolean;
  sway: number;
  full: boolean;
  /** How far they have sat down, 0 to 1. Less than 1 is somebody getting on or off. */
  sit?: number;
  /** In a cabin, without skis on their feet. */
  inside?: boolean;
}

/** A lift in its real size, next to someone on skis. */
export class RealLift {
  readonly group = new THREE.Group();
  readonly line: LiftLine;
  private readonly perSide: number;
  private readonly carriers: THREE.InstancedMesh;
  private readonly bars: THREE.InstancedMesh | null = null;
  private readonly cover: THREE.InstancedMesh | null = null;
  private readonly doors: THREE.InstancedMesh[] = [];
  private readonly glass: THREE.InstancedMesh[] = [];
  private readonly wheels: THREE.Mesh[] = [];

  constructor(private readonly terrain: Terrain, private readonly plan: LiftPlan, private readonly id: number) {
    const { type, length } = plan;
    const line = (this.line = new LiftLine(terrain, plan));
    const { size } = line;
    const parts = partsOf(type);
    const up = new THREE.Vector3(0, 1, 0);
    const still = (shape: Geometry, x: number, y: number, z: number, turn: THREE.Quaternion, material: THREE.Material = stillToy) => {
      const mesh = new THREE.Mesh(shape, material);
      mesh.position.set(x, y, z).multiplyScalar(SCALE);
      mesh.quaternion.copy(turn);
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
      return mesh;
    };
    const facing = (turn: number) => new THREE.Quaternion().setFromAxisAngle(up, turn);
    for (const t of line.towers) still(parts.tower, t.x, t.y, t.z, facing(line.angle));
    for (const [end, turn] of [[plan.bottom, line.angle], [plan.top, line.angle + Math.PI]] as const) {
      const ground = terrain.height(end.x, end.z);
      const d = 5;
      const normal = new THREE.Vector3(terrain.height(end.x - d, end.z) - terrain.height(end.x + d, end.z), 2 * d, terrain.height(end.x, end.z - d) - terrain.height(end.x, end.z + d)).normalize();
      // It follows the hill, as its chairs do.
      const tilt = new THREE.Quaternion().setFromUnitVectors(up, normal).multiply(facing(turn));
      still(parts.station, end.x, ground + size.high, end.z, tilt);
      const big = new THREE.Mesh(parts.wheel, toy);
      big.position.set(end.x, ground + size.high, end.z).multiplyScalar(SCALE);
      big.quaternion.copy(tilt);
      big.userData.tilt = tilt;
      this.wheels.push(big);
      this.group.add(mark(big, 'soft'));
      const side = line.at(-size.half - 4.6, turn === line.angle ? 3 : length - 3);
      const hut = still(HUT, side.x, terrain.height(side.x, side.z) + 0.3, side.z, facing(turn));
      hut.scale.setScalar(0.3);
      if (turn !== line.angle) continue;
      const on = still(parts.entrance, end.x, ground, end.z, tilt, toy);
      mark(on, 'soft');
    }
    // The cable, in one piece all the way around.
    for (const down of [false, true]) {
      const steps = [...Array.from({ length: 13 }, (_, i) => (i / 12) * line.quarter), ...this.knots(), ...Array.from({ length: 13 }, (_, i) => length - line.quarter + (i / 12) * line.quarter)];
      const points = steps.map(s => line.spot(s, down)).map(({ x, y, z }): Vec3 => [x * SCALE, y * SCALE, z * SCALE]);
      const rope = new THREE.Mesh(merged(...points.slice(1).map((p, i) => bone(points[i], p, 0.00028, 0.00028, 0x3b414d, 5))), toy);
      this.group.add(mark(rope, 'soft'));
    }
    this.perSide = Math.max(1, Math.floor(length / size.gap));
    const many = (shape: Geometry, material: THREE.Material = toy): THREE.InstancedMesh => {
      const mesh = new THREE.InstancedMesh(shape, material, this.perSide * 2);
      mesh.frustumCulled = false;
      mesh.castShadow = material === toy;
      // Nobody is knocked over by the chair they just got off.
      this.group.add(mark(mesh, 'soft'));
      return mesh;
    };
    this.carriers = many(parts.carrier);
    if (parts.bar) this.bars = many(parts.bar);
    if (parts.cover) this.cover = many(parts.cover, clear);
    this.doors = (parts.doors ?? []).map(d => many(d));
    this.glass = (parts.panes ?? []).map(p => many(p, clear));
  }

  /** Meters on the cable at which it has to be drawn exactly. */
  private knots(): number[] {
    const { line, plan: { length } } = this;
    const spots: number[] = [];
    for (let s = line.quarter + 1; s < length - line.quarter; s += s < 50 || s > length - 50 ? 3 : 12) spots.push(s);
    return spots;
  }

  get spacing(): number {
    return this.plan.length / this.perSide;
  }
  private phase(time: number): number {
    return (time * LIFTS[this.plan.type].speed * CROWD.timeScale) % this.spacing;
  }
  /** Meters, at an even pace, to the place of the next chair that somebody can get on. Less than 0 is still on its way around the wheel. */
  next(time: number): number {
    const { line, spacing } = this;
    let at = this.phase(time);
    while (line.pass(at) > line.load - 1.5) at -= spacing;
    return at;
  }
  /** Where a chair that is `even` meters up at an even pace really is, and how far it is from there to where people get on and off. */
  place(even: number): { done: number; toLoad: number; toEnd: number } {
    const done = this.line.pass(even);
    return { done, toLoad: this.line.load - done, toEnd: this.line.unload - done };
  }

  seat(even: number, down: boolean, time: number, taken: Map<string, number>, sway: (chair: number, side: number) => number): Seat {
    const { line, spacing } = this;
    const { type } = this.plan;
    const { size } = line;
    const phase = this.phase(time);
    const chair = Math.round((even - phase) / spacing);
    const done = line.pass(chair * spacing + phase);
    const key = `${this.id}|${chair}|${down}`;
    const before = taken.get(key) ?? 0;
    taken.set(key, before + 1);
    const full = before >= size.seats;
    const place = before % size.seats;
    const on = line.spot(done, down);
    const cabin = type === 'gondola';
    // Seats fill from the middle outward, and benches of a cabin one after the other.
    const row = cabin ? 3 : size.seats;
    const k = cabin ? place % 3 : place;
    const aside = (row % 2 ? Math.ceil(k / 2) : Math.floor(k / 2) + 0.5) * (k % 2 ? -1 : 1) * size.wide;
    const turn = on.turn;
    const spot = (x: number, y: number, z: number, lean = 0) => {
      const [x2, y2] = [x * Math.cos(lean) - y * Math.sin(lean), x * Math.sin(lean) + y * Math.cos(lean)];
      return new THREE.Vector3(on.x + Math.cos(turn) * x2 + Math.sin(turn) * z, on.y + y2, on.z - Math.sin(turn) * x2 + Math.cos(turn) * z).multiplyScalar(SCALE);
    };
    const lean = sway(chair, down ? 1 : 0) * on.free;
    const back = cabin && place >= 3;
    const seat: Seat = type === 'button'
      ? { at: spot(0, 0, 0.1), turn, size: 1, sits: false, sway: 0, full }
      : { at: cabin ? spot(aside, -size.drop + 0.48, back ? 0.74 : -0.74, lean) : spot(aside, -size.drop, -0.02, lean), turn: turn + (back ? Math.PI : 0), size: 1, sits: true, sway: back ? -lean : lean, full, sit: 1, inside: cabin };
    if (down || (done > line.load + 4 && done < line.unload - 4)) return seat;
    // Getting on and off: they stand in the snow until their chair is there, move along with it while they sit down, and glide on at the top.
    const long = cabin ? 2.6 : 1.5;
    const sit = Math.min(smooth((done - line.load) / long), smooth((line.unload - done) / long));
    const up = done < line.unload - 5 ? line.where(line.boarding).up + Math.max(0, done - line.load) : line.where(line.leaving).up + done - line.unload;
    const snow = line.at(type === 'button' ? size.half : cabin ? size.half + 1.5 + Math.floor(place / 3) * 0.8 : size.half - aside, up);
    const foot = new THREE.Vector3(snow.x * SCALE, seat.at.y, snow.z * SCALE);
    return { ...seat, at: seat.at.lerp(foot, 1 - sit), turn: line.angle + (back ? Math.PI * sit : 0), sway: seat.sway * sit, sit: seat.sits ? sit : 0, sits: sit > 0 && seat.sits };
  }

  update(time: number, sway: (chair: number, side: number) => number): void {
    const { line, perSide, spacing, terrain, plan: { type, length } } = this;
    const phase = this.phase(time);
    const turned = -(time * LIFTS[type].speed * CROWD.timeScale * line.size.slow) / line.size.half;
    for (const big of this.wheels) big.quaternion.copy(big.userData.tilt as THREE.Quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turned));
    const [matrix, extra, euler, turn, one] = [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Euler(0, 0, 0, 'YXZ'), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)];
    for (let i = 0; i < perSide * 2; i++) {
      const down = i >= perSide;
      const k = i % perSide;
      const done = line.pass(k * spacing + phase);
      const on = line.spot(done, down);
      const at = new THREE.Vector3(on.x, on.y, on.z).multiplyScalar(SCALE);
      one.set(1, 1, 1);
      // The plate of a tow lift hangs down to the hips of people on its way up, and is pulled up on its way back.
      if (type === 'button') one.y = down ? 0.9 : Math.max(0.2, (on.y - terrain.height(on.x, on.z) - 1.05) / 10);
      matrix.compose(at, turn.setFromEuler(euler.set(0, on.turn, type === 'button' ? 0 : sway(k, down ? 1 : 0) * on.free)), one);
      this.carriers.setMatrixAt(i, matrix);
      const [fromStart, toEnd] = [done - line.load, line.unload - done];
      if (this.bars || this.cover) {
        // Everybody closes the bar after a few meters, and opens it before the top.
        const open = down ? 1 : 1 - smooth((fromStart - 5) / 9) * smooth((toEnd - 12) / 12);
        const lift = (angle: number) => extra.makeTranslation(HINGE[0] * SCALE, HINGE[1] * SCALE, HINGE[2] * SCALE).multiply(new THREE.Matrix4().makeRotationX(angle)).premultiply(matrix);
        this.bars?.setMatrixAt(i, lift(-open * 1.75));
        this.cover?.setMatrixAt(i, lift(0));
      }
      if (this.doors.length > 0) {
        // Doors are open while the cabin passes the place to get on or off.
        const far = Math.min(Math.abs(done - line.quarter - 1.5), Math.abs(length - done - line.quarter - 1.5));
        const wide = 1 - smooth((far - 4.5) / 2.5);
        this.doors.forEach((mesh, n) => mesh.setMatrixAt(i, extra.makeTranslation(0, 0, (n ? 1 : -1) * wide * 0.48 * SCALE).premultiply(matrix)));
        this.glass.forEach((mesh, n) => mesh.setMatrixAt(i, n && wide > 0.02 ? extra.makeScale(0, 0, 0) : matrix));
      }
    }
    for (const mesh of [this.carriers, this.bars, this.cover, ...this.doors, ...this.glass]) if (mesh) mesh.instanceMatrix.needsUpdate = true;
  }
}
