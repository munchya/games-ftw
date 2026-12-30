import * as THREE from 'three';
import type { LiftType } from '../data/lifts';
import { ball, bone, box, coarse, GLASS, merged, painted, soft } from './world';

type Geometry = THREE.BufferGeometry;

export const COLORS: Record<LiftType, number> = { button: 0x6b7a90, chair: 0x1f8a70, fast: 0xe07a1f, gondola: 0xc8323c };
const STEEL = 0x9aa5b5;
const IRON = 0x3a4354;
const RUBBER = 0x20242e;
const SNOW = 0xf6f9fd;
const PANE = 0x35507a;

/** Units from the middle to each cable. */
export const REACH = 0.09;
/** Units from the cable down to where people sit, and between two seats. */
export const SEAT = 0.092;
export const SEATS: Partial<Record<LiftType, { count: number; gap: number }>> = { chair: { count: 3, gap: 0.038 }, fast: { count: 4, gap: 0.038 } };

const wheel = (radius: number, thick: number, x: number, y: number, z: number, hex: number, sides = 14): Geometry =>
  painted(new THREE.CylinderGeometry(radius, radius, thick, sides).rotateZ(Math.PI / 2).translate(x, y, z), hex);

/** What holds on to the cable. */
const grip = (): Geometry[] => [soft(0.013, 0.013, 0.03, 0, 0.002, 0, IRON), wheel(0.005, 0.017, 0, 0.002, -0.009, STEEL), wheel(0.005, 0.017, 0, 0.002, 0.009, STEEL)];

/** A chair, facing +z: hanger, seats with cushions, safety bar and footrests. */
function chair(type: 'chair' | 'fast', bubble: boolean): Geometry {
  const { count, gap } = SEATS[type]!;
  const color = COLORS[type];
  const half = (count * gap) / 2 + 0.003;
  const parts: Geometry[] = [
    ...grip(),
    // The arm reaches behind the seats, so nobody bumps their head.
    bone([0, 0, 0], [0, -0.018, -0.024], 0.0045, 0.0045, STEEL), bone([0, -0.018, -0.024], [0, -0.052, -0.026], 0.0045, 0.0045, STEEL),
    bone([-half, -0.052, -0.026], [half, -0.052, -0.026], 0.004, 0.004, STEEL),
  ];
  for (const x of [-half, half]) {
    parts.push(
      bone([x, -0.052, -0.026], [x, -SEAT - 0.006, -0.02], 0.003, 0.003, STEEL), bone([x, -SEAT - 0.006, -0.02], [x, -SEAT - 0.006, 0.02], 0.003, 0.003, STEEL),
      // Armrest and the side of the safety bar.
      bone([x, -0.074, -0.022], [x, -0.074, 0.012], 0.003, 0.003, RUBBER), bone([x, -0.062, -0.022], [x, -0.07, 0.03], 0.002, 0.002, STEEL), bone([x, -0.07, 0.03], [x, -0.128, 0.032], 0.002, 0.002, STEEL),
    );
  }
  parts.push(bone([-half, -0.07, 0.03], [half, -0.07, 0.03], 0.003, 0.003, RUBBER), bone([-half, -0.128, 0.032], [half, -0.128, 0.032], 0.0025, 0.0025, STEEL));
  for (let i = 0; i < count; i++) {
    const x = (i - (count - 1) / 2) * gap;
    parts.push(
      soft(gap - 0.003, 0.008, 0.04, x, -SEAT - 0.004, 0, color), soft(gap - 0.009, 0.004, 0.032, x, -SEAT + 0.001, 0.001, RUBBER),
      painted(soft(gap - 0.003, 0.036, 0.007, 0, 0, 0, color).rotateX(-0.15).translate(x, -0.07, -0.0235), color), painted(soft(gap - 0.01, 0.026, 0.004, 0, 0, 0, RUBBER).rotateX(-0.15).translate(x, -0.071, -0.0195), RUBBER),
    );
  }
  if (bubble) {
    // The wind cover, folded back above the seats.
    const cover = new THREE.CylinderGeometry(0.036, 0.036, half * 2 + 0.004, 10, 1, true, 0, Math.PI * 0.62).rotateZ(Math.PI / 2).rotateX(-0.75).translate(0, -0.056, -0.012);
    const inside = cover.clone().scale(1, 1, 1);
    const { index } = inside;
    if (index) for (let i = 0; i < index.count; i += 3) index.setXYZ(i, index.getX(i), index.getX(i + 2), index.getX(i + 1));
    inside.computeVertexNormals();
    parts.push(painted(cover, 0x6fa7cf), painted(inside, 0x4b7ea6));
    for (const x of [-half, half]) parts.push(bone([x, -0.056, -0.012], [x, -0.03, -0.034], 0.002, 0.002, color));
  }
  return merged(...parts);
}

/** A cabin's shell: round corners from above, and sides that curve inward at the top and bottom. */
function round(w: number, h: number, d: number, y: number, hex: number): Geometry {
  const shell = new THREE.CylinderGeometry(1, 1, h, 48, 6);
  const { position } = shell.attributes;
  for (let i = 0; i < position.count; i++) {
    const [x, up, z] = [position.getX(i), position.getY(i) / h, position.getZ(i)];
    // Between a circle and a box.
    const square = (Math.abs(x) ** 5 + Math.abs(z) ** 5) ** (1 / 5) || 1;
    const waist = 1 - Math.abs(up * 2) ** 3 * 0.045;
    position.setX(i, (x / square) * (w / 2) * waist);
    position.setZ(i, (z / square) * (d / 2) * waist);
  }
  const smooth = shell.toNonIndexed();
  shell.computeVertexNormals();
  smooth.setAttribute('normal', shell.toNonIndexed().getAttribute('normal'));
  return painted(smooth.translate(0, y, 0), hex);
}

/** A cabin with rounded corners, windows all around, doors and skis on the outside. */
function cabin(): Geometry {
  const color = COLORS.gondola;
  const parts: Geometry[] = [
    ...grip(), bone([0, 0, 0], [0, -0.034, 0], 0.005, 0.005, STEEL), box(0.02, 0.006, 0.07, 0, -0.034, 0, IRON),
    soft(0.126, 0.012, 0.146, 0, -0.041, 0, 0xf1f4f8), round(0.142, 0.05, 0.164, -0.064, PANE), round(0.146, 0.062, 0.168, -0.112, color),
    soft(0.12, 0.012, 0.14, 0, -0.146, 0, IRON), box(0.148, 0.005, 0.17, 0, -0.088, 0, 0xf1f4f8),
  ];
  for (const x of [-1, 1]) for (const z of [-1, 1]) parts.push(bone([x * 0.064, -0.09, z * 0.075], [x * 0.06, -0.044, z * 0.07], 0.004, 0.004, color));
  for (const x of [-0.0725, 0.0725]) {
    // The doors, and a rack with skis beside them.
    parts.push(box(0.002, 0.088, 0.002, x, -0.092, 0, IRON), box(0.003, 0.076, 0.002, x, -0.092, 0.036, 0xf1f4f8), box(0.003, 0.076, 0.002, x, -0.092, -0.036, 0xf1f4f8), box(0.012, 0.012, 0.05, x * 1.07, -0.128, -0.052, IRON));
    [0xf2c200, 0x2f7de1, 0xe8edf4].forEach((hex, i) => parts.push(box(0.003, 0.07, 0.006, x * 1.1, -0.094, -0.068 + i * 0.013, hex)));
  }
  return merged(...parts);
}

/** A springy pole with a round seat to stand in front of. */
const button = (): Geometry =>
  merged(
    ...grip(), soft(0.014, 0.026, 0.014, 0, -0.014, 0, COLORS.button), bone([0, -0.02, 0], [0, -0.1, -0.006], 0.0022, 0.0022, STEEL),
    painted(new THREE.CylinderGeometry(0.013, 0.013, 0.005, 12).rotateX(Math.PI / 2).translate(0, -0.103, -0.007), RUBBER), ball(0.004, 0, -0.103, -0.003, 0xe0402f, 6),
  );

const carriers = (): Record<LiftType, Geometry> => ({ button: button(), chair: chair('chair', false), fast: chair('fast', true), gondola: cabin() });
export const CARRIERS = carriers();
export const FAR_CARRIERS = coarse(carriers);
/** A tow bar from close by, in its real size: the rope comes down in front of people, and the plate pulls them from behind. */
export const TOW = merged(
  soft(0.0022, 0.012, 0.0022, 0, -0.006, 0, COLORS.button), bone([0, -0.012, 0], [0, -0.09, 0.0036], 0.00016, 0.00016, STEEL),
  bone([0, -0.09, 0.0036], [0, -0.1, -0.0014], 0.00022, 0.00022, STEEL),
  painted(new THREE.CylinderGeometry(0.0017, 0.0017, 0.0006, 14).rotateX(Math.PI / 2).translate(0, -0.1, -0.002), RUBBER),
);

/** A tower. y = 0 is the ground, and the cables run at 0.14. */
function tower(type: LiftType): Geometry {
  const slim = type === 'button';
  const color = COLORS[type];
  const [low, high] = slim ? [0.009, 0.007] : type === 'gondola' ? [0.02, 0.013] : [0.015, 0.01];
  const parts: Geometry[] = [
    painted(new THREE.CylinderGeometry(low * 1.9, low * 2.3, 0.1, 20).translate(0, -0.042, 0), 0xb4b3b0),
    // Round steel in three pieces, bolted together where they meet.
    painted(new THREE.CylinderGeometry(high, low, 0.15, 20).translate(0, 0.075, 0), STEEL), ...[0.012, 0.062, 0.108].flatMap((y, i) => {
      const r = low + (high - low) * (y / 0.15);
      return [painted(new THREE.CylinderGeometry(r * 1.18, r * 1.18, 0.0022, 20).translate(0, y, 0), i === 1 ? color : STEEL), ...Array.from({ length: 10 }, (_, k) => box(0.0009, 0.0042, 0.0009, Math.cos(k * 0.628) * r * 1.1, y, Math.sin(k * 0.628) * r * 1.1, IRON))];
    }),
    soft(REACH * 2 + 0.03, 0.012, 0.014, 0, 0.15, 0, STEEL), box(REACH * 2 + 0.01, 0.004, 0.01, 0, 0.1585, 0, SNOW),
    bone([-0.05, 0.146, 0], [0, 0.118, 0], 0.003, 0.003, STEEL), bone([0.05, 0.146, 0], [0, 0.118, 0], 0.003, 0.003, STEEL),
  ];
  for (const side of [-1, 1]) {
    const x = side * REACH;
    // A row of small wheels carries the cable.
    const wheels = slim ? 2 : 4;
    parts.push(box(0.004, 0.005, wheels * 0.015, x + side * 0.007, 0.137, 0, IRON), bone([x, 0.15, 0], [x + side * 0.007, 0.137, 0], 0.003, 0.003, IRON));
    for (let i = 0; i < wheels; i++) parts.push(wheel(0.0062, 0.005, x, 0.1335, (i - (wheels - 1) / 2) * 0.0145, i % 2 ? RUBBER : IRON));
    if (!slim) {
      // A walkway for the people who look after it.
      parts.push(box(0.022, 0.002, 0.066, x + side * 0.022, 0.148, 0, IRON), bone([x + side * 0.032, 0.166, -0.032], [x + side * 0.032, 0.166, 0.032], 0.0012, 0.0012, color, 5));
      for (const z of [-0.032, 0, 0.032]) parts.push(bone([x + side * 0.032, 0.148, z], [x + side * 0.032, 0.166, z], 0.0012, 0.0012, color, 5));
    }
  }
  if (!slim) {
    // A ladder inside a cage.
    for (const x of [-0.0028, 0.0028]) parts.push(box(0.0006, 0.125, 0.0006, x, 0.08, -low - 0.003, IRON));
    for (let y = 0.02; y < 0.142; y += 0.0034) parts.push(box(0.0056, 0.0005, 0.0005, 0, y, -low - 0.003, IRON));
    for (let y = 0.044; y < 0.142; y += 0.012) parts.push(painted(new THREE.TorusGeometry(0.0042, 0.00035, 4, 12, Math.PI).rotateX(Math.PI / 2).rotateY(Math.PI).scale(1, 1, 1.3).translate(0, y, -low - 0.003), IRON));
    for (const a of [0.5, 1.57, 2.64]) parts.push(box(0.0004, 0.1, 0.0004, Math.cos(a) * 0.0042, 0.092, -low - 0.003 - Math.sin(a) * 0.0055, IRON));
  }
  return merged(...parts);
}

/** The house at each end. Cars arrive under the roof, around a big wheel. */
function station(type: LiftType): Geometry {
  const color = COLORS[type];
  if (type === 'button') {
    return merged(
      box(0.16, 0.02, 0.2, 0, -0.004, 0, 0xb4b3b0), ...[[-0.05, -0.03], [0.05, -0.03], [0, 0.07]].flatMap(([x, z]) => [bone([x, 0, z], [0, 0.17, 0], 0.0062, 0.0045, STEEL, 14), painted(new THREE.CylinderGeometry(0.011, 0.012, 0.006, 16).translate(x, 0.008, z), IRON)]),
      bone([-0.035, 0.05, -0.021], [0.035, 0.05, -0.021], 0.0022, 0.0022, STEEL, 8), bone([-0.035, 0.05, -0.021], [0, 0.05, 0.049], 0.0022, 0.0022, STEEL, 8), bone([0.035, 0.05, -0.021], [0, 0.05, 0.049], 0.0022, 0.0022, STEEL, 8),
      soft(0.07, 0.04, 0.09, 0, 0.18, 0, color), box(0.066, 0.008, 0.086, 0, 0.203, 0, SNOW),
    );
  }
  const long = type === 'chair' ? 0.36 : 0.44;
  const parts: Geometry[] = [
    // The platform reaches into the hillside.
    box(0.3, 0.16, long, 0, -0.073, 0, 0xb4b3b0), box(0.29, 0.006, long - 0.01, 0, 0.009, 0, SNOW),
    // A long shell with rounded ends, windows along it, and snow on top.
    soft(0.27, 0.05, long, 0, 0.178, 0, color, 0.45), soft(0.276, 0.02, long * 0.82, 0, 0.18, 0, PANE), soft(0.24, 0.014, long * 0.92, 0, 0.206, 0, SNOW, 0.45), box(0.25, 0.008, long * 0.94, 0, 0.152, 0, 0xe9edf3),
    soft(0.05, 0.03, 0.07, 0.03, 0.216, -long * 0.18, 0xe9edf3),
  ];
  for (let z = -long * 0.38; z <= long * 0.39; z += 0.045) parts.push(box(0.279, 0.021, 0.004, 0, 0.18, z, color));
  for (const z of [-long * 0.3, long * 0.3]) {
    parts.push(
      soft(0.034, 0.16, 0.05, 0, 0.075, z, 0xb4b3b0), box(0.06, 0.01, 0.075, 0, 0.012, z, 0xb4b3b0), soft(0.0348, 0.0045, 0.0508, 0, 0.034, z, 0xf2c200),
      // Steel arms that hold the roof.
      ...[-1, 1].flatMap(s => [-0.018, 0.018].map(o => bone([s * 0.014, 0.108, z + o], [s * 0.095, 0.149, z + o], 0.0032, 0.0026, STEEL, 10))),
      box(0.012, 0.022, 0.001, 0, 0.055, z - 0.0255, IRON),
    );
  }
  // Under the roof: beams, and a row of small tires that slow the cars down on both sides.
  for (let z = -long * 0.44; z <= long * 0.45; z += long * 0.11) parts.push(box(0.24, 0.005, 0.003, 0, 0.1465, z, STEEL), box(0.24, 0.0008, 0.0075, 0, 0.1438, z, STEEL));
  for (const x of [-1, 1]) {
    parts.push(box(0.004, 0.006, long * 0.86, x * 0.072, 0.1435, 0, STEEL), box(0.0014, 0.0022, long * 0.86, x * 0.105, 0.1455, 0, 0xf2c200));
    for (let z = -long * 0.4; z <= long * 0.41; z += 0.0125) parts.push(wheel(0.0052, 0.0032, x * 0.076, 0.1435, z, RUBBER, 12), wheel(0.0024, 0.0036, x * 0.076, 0.1435, z, STEEL, 8));
    // Lamps, and a gutter with the snow above it.
    for (const z of [-0.36, -0.12, 0.12, 0.36]) parts.push(soft(0.006, 0.003, 0.028, x * 0.118, 0.1465, z * long, GLASS));
    parts.push(bone([x * 0.1365, 0.158, -long * 0.46], [x * 0.1365, 0.158, long * 0.46], 0.002, 0.002, 0xe9edf3, 8));
    // A railing beside the platform.
    for (let k = 0; k <= 8; k++) parts.push(bone([x * 0.146, 0.01, (k / 8 - 0.5) * long * 0.56], [x * 0.146, 0.021, (k / 8 - 0.5) * long * 0.56], 0.0004, 0.0004, STEEL, 6));
    for (const y of [0.0155, 0.021]) parts.push(bone([x * 0.146, y, -long * 0.28], [x * 0.146, y, long * 0.28], 0.0004, 0.0004, STEEL, 6));
  }
  // The drive above the big wheel.
  parts.push(painted(new THREE.CylinderGeometry(0.03, 0.03, 0.006, 24).translate(0, 0.1495, 0), IRON), painted(new THREE.CylinderGeometry(0.009, 0.009, 0.012, 16).translate(0, 0.146, 0), STEEL));
  return merged(...parts);
}

/** Small things at a station and where they stand. They are separate because they are smaller for someone on skis. */
export const BESIDE: Record<LiftType, { hut: Vec3; gates?: Vec3 }> = {
  button: { hut: [0.17, 0.012, -0.03] }, chair: { hut: [0.205, 0.012, 0], gates: [-0.1, 0.012, -0.151] }, fast: { hut: [0.205, 0.012, 0], gates: [-0.1, 0.012, -0.185] },
  gondola: { hut: [0.205, 0.012, 0], gates: [-0.1, 0.012, -0.185] },
};
type Vec3 = [number, number, number];
/** Gates where people wait. */
export const GATES = merged(...[-0.035, 0, 0.035].flatMap(x => [box(0.004, 0.032, 0.03, x, 0.015, 0, RUBBER), box(0.026, 0.004, 0.004, x + 0.014, 0.022, 0, 0xe0402f)]));
/** The small house of the person who runs the lift, standing deep in the snow. */
const hut = (x: number, z: number): Geometry[] => [
  box(0.084, 0.3, 0.1, x, -0.12, z, 0x8f8b86), box(0.08, 0.075, 0.094, x, 0.064, z, 0x9c6b43),
  box(0.05, 0.03, 0.098, x, 0.074, z, GLASS), box(0.004, 0.032, 0.1, x, 0.074, z, 0xf3ead8), ...[-1, 1].flatMap(s => [box(0.003, 0.034, 0.1, x + s * 0.0255, 0.074, z, 0xf3ead8), box(0.054, 0.003, 0.1, x, 0.074 + s * 0.0155, z, 0xf3ead8)]), box(0.084, 0.03, 0.05, x, 0.074, z + 0.012, GLASS), box(0.085, 0.056, 0.026, x, 0.055, z - 0.028, 0x5c3a24),
  painted(new THREE.BoxGeometry(0.104, 0.008, 0.12).rotateZ(-0.13).translate(x, 0.11, z), 0x4b3a33), painted(new THREE.BoxGeometry(0.1, 0.011, 0.114).rotateZ(-0.13).translate(x + 0.001, 0.119, z), SNOW),
];

export const HUT = merged(...hut(0, 0)).translate(0, -0.012, 0);

/** Built once; every lift of a kind uses the same ones. */
export const TOWERS = Object.fromEntries((Object.keys(COLORS) as LiftType[]).map(t => [t, tower(t)])) as Record<LiftType, Geometry>;
export const STATIONS = Object.fromEntries((Object.keys(COLORS) as LiftType[]).map(t => [t, station(t)])) as Record<LiftType, Geometry>;

/** The big wheel the cable runs around. */
export const WHEEL: Geometry = merged(
  // Two rims with a groove for the cable between them, on spokes with a hub.
  ...[-0.0026, 0.0026].map(y => painted(new THREE.TorusGeometry(REACH - 0.003, 0.0016, 8, 64).rotateX(Math.PI / 2).translate(0, y, 0), 0xf2c200)),
  painted(new THREE.TorusGeometry(REACH - 0.0048, 0.0026, 8, 64).rotateX(Math.PI / 2), RUBBER),
  painted(new THREE.TorusGeometry(REACH - 0.0085, 0.002, 6, 64).rotateX(Math.PI / 2), 0xf2c200),
  painted(new THREE.CylinderGeometry(0.0125, 0.0125, 0.014, 24), IRON), painted(new THREE.CylinderGeometry(0.0075, 0.0075, 0.0165, 16), STEEL),
  ...Array.from({ length: 8 }, (_, i) => bone([Math.cos(i * 0.785) * 0.01, 0, Math.sin(i * 0.785) * 0.01], [Math.cos(i * 0.785) * (REACH - 0.009), 0, Math.sin(i * 0.785) * (REACH - 0.009)], 0.0026, 0.0018, 0xf2c200, 10)),
);
/** Everything that is shared, and must not be thrown away with a single lift. */
export const SHARED: Geometry[] = [HUT, GATES, ...Object.values(CARRIERS), ...Object.values(FAR_CARRIERS), TOW, ...Object.values(TOWERS), ...Object.values(STATIONS), WHEEL];
