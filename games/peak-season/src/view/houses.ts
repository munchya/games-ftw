import * as THREE from 'three';
import type { BuildingType } from '../data/buildings';
import { box, merged, painted } from './world';

type Geometry = THREE.BufferGeometry;

const WOOD = 0x8a5733;
const DARK_WOOD = 0x5c3a24;
const PLASTER = 0xf3ead8;
const STONE = 0x8f8b86;
const GLASS = 0xffd68a;
const NIGHT_GLASS = 0x5d7898;
const SNOW = 0xffffff;
const FLOOR = 0.085;

/** An upside-down V, `thick` deep, with its ridge along z. */
function chevron(width: number, height: number, depth: number, thick: number, y: number, hex: number): Geometry {
  const w = width / 2;
  const shape = new THREE.Shape(
    [[-w, 0], [0, height], [w, 0], [w, -thick], [0, height - thick], [-w, -thick]].map(([a, b]) => new THREE.Vector2(a, b)),
  );
  // Shapes have to run counterclockwise to face outward; three.js sorts that out itself.
  return painted(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }).translate(0, y, -depth / 2), hex);
}

function gable(width: number, height: number, depth: number, y: number, hex: number): Geometry {
  const shape = new THREE.Shape([new THREE.Vector2(-width / 2, 0), new THREE.Vector2(width / 2, 0), new THREE.Vector2(0, height)]);
  return painted(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }).translate(0, y, -depth / 2), hex);
}

interface House {
  /** Size across the front, and front to back. */
  w: number;
  d: number;
  floors: number;
  /** Floors in stone or plaster below the wooden ones. */
  plaster?: number;
  wall?: number;
  base?: number;
  roof?: number;
  balconies?: boolean;
  /** Turns the roof so its long side faces the front. */
  wide?: boolean;
}

/** An alpine house facing +z: deep snowy roof, rows of windows, wooden balconies. */
function chalet({ w, d, floors, plaster = 1, wall = WOOD, base = PLASTER, roof = 0x4b3a33, balconies = true, wide = false }: House): Geometry[] {
  const top = floors * FLOOR;
  const parts: Geometry[] = [
    // Goes well into the ground, so it also stands right on a hillside.
    box(w + 0.015, 0.24, d + 0.015, 0, -0.105, 0, STONE),
    box(w, plaster * FLOOR, d, 0, (plaster * FLOOR) / 2, 0, base),
  ];
  if (floors > plaster) parts.push(box(w, (floors - plaster) * FLOOR, d, 0, ((floors + plaster) * FLOOR) / 2, 0, wall));
  const [across, deep] = wide ? [d, w] : [w, d];
  const rise = across * 0.36;
  const roofParts = [
    gable(across, rise, deep, top, wall),
    chevron(across + 0.09, rise + 0.032, deep + 0.09, 0.016, top, roof),
    chevron(across + 0.075, rise + 0.03, deep + 0.075, 0.02, top + 0.021, SNOW),
  ];
  if (wide) for (const part of roofParts) part.rotateY(Math.PI / 2);
  parts.push(...roofParts);

  const columns = Math.max(2, Math.round(w / 0.085));
  for (let floor = 0; floor < floors; floor++) {
    const y = floor * FLOOR + FLOOR * 0.55;
    for (let i = 0; i < columns; i++) {
      const x = ((i + 0.5) / columns - 0.5) * (w - 0.03);
      const lit = (i * 7 + floor * 5) % 3 !== 0;
      if (floor === 0 && i === Math.floor(columns / 2)) {
        parts.push(box(0.042, 0.06, 0.008, x, 0.03, d / 2 + 0.002, DARK_WOOD));
        continue;
      }
      parts.push(box(0.04, 0.042, 0.006, x, y, d / 2 + 0.001, SNOW), box(0.031, 0.033, 0.009, x, y, d / 2 + 0.001, lit ? GLASS : NIGHT_GLASS));
      parts.push(box(0.031, 0.033, 0.009, x, y, -d / 2 - 0.001, lit ? NIGHT_GLASS : GLASS));
    }
    for (let i = 0; i < Math.max(1, Math.round(d / 0.12)); i++) {
      const z = ((i + 0.5) / Math.max(1, Math.round(d / 0.12)) - 0.5) * d;
      for (const side of [-1, 1]) parts.push(box(0.009, 0.033, 0.031, side * (w / 2 + 0.001), y, z, (i + floor) % 2 ? GLASS : NIGHT_GLASS));
    }
    if (balconies && floor > 0) {
      parts.push(
        box(w * 0.94, 0.008, 0.035, 0, floor * FLOOR + 0.004, d / 2 + 0.017, DARK_WOOD),
        box(w * 0.94, 0.02, 0.005, 0, floor * FLOOR + 0.019, d / 2 + 0.034, WOOD),
        box(w * 0.94, 0.006, 0.01, 0, floor * FLOOR + 0.032, d / 2 + 0.034, SNOW),
      );
    }
  }
  parts.push(box(0.03, 0.09, 0.03, w * 0.22, top + rise * 0.75, -d * 0.15, STONE), box(0.036, 0.01, 0.036, w * 0.22, top + rise * 0.75 + 0.05, -d * 0.15, SNOW));
  return parts;
}

const moved = (parts: Geometry[], x: number, z: number, turn = 0): Geometry[] => parts.map(p => p.rotateY(turn).translate(x, 0, z));

/** A wooden deck with tables and parasols. */
function terrace(w: number, d: number, z: number, parasol: number): Geometry[] {
  const parts = [box(w, 0.17, d, 0, -0.07, z, WOOD)];
  for (const x of [-w * 0.3, 0, w * 0.3]) {
    parts.push(
      box(0.05, 0.004, 0.05, x, 0.045, z, DARK_WOOD),
      box(0.006, 0.12, 0.006, x, 0.07, z, STONE),
      painted(new THREE.ConeGeometry(0.052, 0.03, 8).translate(x, 0.14, z), parasol),
    );
  }
  return parts;
}

const flag = (x: number, z: number, hex: number): Geometry[] => [box(0.008, 0.32, 0.008, x, 0.16, z, STONE), box(0.07, 0.045, 0.004, x + 0.037, 0.29, z, hex)];

const sign = (y: number, z: number, hex: number, w = 0.14): Geometry[] => [box(w, 0.035, 0.008, 0, y, z, hex)];

export const HOUSES: Record<BuildingType, () => Geometry> = {
  budgetHotel: () => merged(...chalet({ w: 0.46, d: 0.24, floors: 3, plaster: 2, wide: true, balconies: false, roof: 0x59483f }), ...sign(FLOOR * 1.02, 0.127, 0x2f7de1, 0.12)),
  familyHotel: () =>
    merged(
      ...moved(chalet({ w: 0.38, d: 0.22, floors: 4, plaster: 1, wide: true }), 0.05, -0.05),
      ...moved(chalet({ w: 0.24, d: 0.32, floors: 4, plaster: 1 }), -0.17, 0.03),
      ...flag(0.24, 0.16, 0xe0402f),
    ),
  luxuryHotel: () =>
    merged(
      ...moved(chalet({ w: 0.62, d: 0.22, floors: 4, plaster: 4, base: 0xf7e8c9, wide: true, roof: 0x31424f }), 0, -0.05),
      ...moved(chalet({ w: 0.24, d: 0.34, floors: 6, plaster: 6, base: 0xfaf0d9, roof: 0x31424f }), 0, 0),
      ...moved(chalet({ w: 0.17, d: 0.28, floors: 5, plaster: 5, base: 0xfaf0d9, roof: 0x31424f }), -0.28, 0),
      ...moved(chalet({ w: 0.17, d: 0.28, floors: 5, plaster: 5, base: 0xfaf0d9, roof: 0x31424f }), 0.28, 0),
      box(0.16, 0.01, 0.1, 0, 0.075, 0.21, 0xc9a227),
      ...flag(-0.13, 0.27, 0xc9a227),
      ...flag(0.13, 0.27, 0xc9a227),
    ),
  restaurant: () => merged(...moved(chalet({ w: 0.24, d: 0.2, floors: 2 }), 0, -0.05), ...terrace(0.28, 0.12, 0.12, 0xd9482b)),
  mountainRestaurant: () => merged(...moved(chalet({ w: 0.26, d: 0.18, floors: 1, plaster: 0, wall: DARK_WOOD }), 0, -0.05), ...terrace(0.3, 0.12, 0.11, 0xf2a71b), ...flag(0.16, -0.02, 0xe0402f)),
  rental: () =>
    merged(
      ...chalet({ w: 0.24, d: 0.17, floors: 1, plaster: 0, wall: 0xa86b3c }),
      ...sign(FLOOR + 0.012, 0.092, 0xe07a1f),
      ...[0x2f7de1, 0xe0402f, 0x35a853, 0xf2c200, 0x8d5fb0].map((hex, i) => painted(new THREE.BoxGeometry(0.01, 0.1, 0.004).rotateX(-0.2).translate(-0.095 + i * 0.017, 0.048, 0.103), hex)),
    ),
  school: () =>
    merged(
      ...moved(chalet({ w: 0.22, d: 0.16, floors: 1, wall: 0xc9803f, base: 0xf0c879 }), 0, -0.04),
      ...sign(FLOOR + 0.012, 0.052, 0xe0402f),
      ...flag(-0.14, 0.1, 0xe0402f),
      ...[-0.06, 0, 0.06, 0.12].map((x, i) => painted(new THREE.ConeGeometry(0.014, 0.04, 8).translate(x, 0.02, 0.12), i % 2 ? 0x2f7de1 : 0xf2a71b)),
    ),
  patrol: () => merged(...chalet({ w: 0.18, d: 0.15, floors: 1, plaster: 1, base: 0xd8392b }), box(0.045, 0.014, 0.008, 0, 0.115, 0.079, SNOW), box(0.014, 0.045, 0.009, 0, 0.115, 0.079, SNOW)),
  groomer: () =>
    merged(
      ...moved(chalet({ w: 0.28, d: 0.18, floors: 1, plaster: 1, base: 0xaeb6c2, balconies: false, wide: true }), 0, -0.05),
      ...[-0.07, 0.07].map(x => box(0.1, 0.07, 0.01, x, 0.036, 0.042, 0x5f6b7d)),
      // The snow groomer itself: tracks, cab and blade.
      box(0.022, 0.028, 0.11, -0.045, 0.014, 0.13, 0x20242e), box(0.022, 0.028, 0.11, 0.045, 0.014, 0.13, 0x20242e),
      box(0.07, 0.03, 0.09, 0, 0.038, 0.125, 0xd8392b), box(0.06, 0.035, 0.035, 0, 0.068, 0.145, 0x9cc4e4), box(0.13, 0.03, 0.008, 0, 0.018, 0.2, 0xf2a71b),
    ),
  housing: () => merged(...chalet({ w: 0.34, d: 0.18, floors: 3, plaster: 3, base: 0xd9c9ae, wide: true, balconies: false, roof: 0x6b4a3c })),
  power: () =>
    merged(
      box(0.24, 0.3, 0.17, -0.04, -0.03, 0, 0xc4cad3), box(0.25, 0.012, 0.18, -0.04, 0.126, 0, SNOW),
      ...[-0.1, -0.02].map(x => box(0.05, 0.05, 0.006, x, 0.04, 0.087, 0x5f6b7d)),
      painted(new THREE.CylinderGeometry(0.022, 0.028, 0.34, 12).translate(0.12, 0.13, -0.04), 0xb8574a), painted(new THREE.CylinderGeometry(0.023, 0.023, 0.03, 12).translate(0.12, 0.27, -0.04), SNOW),
      ...[0.1, 0.16].map(x => box(0.035, 0.05, 0.035, x, 0.025, 0.07, 0x49705c)),
    ),
};

/** Private houses that were there before the resort. */
export const cottage = (style: number): Geometry =>
  merged(...chalet([
    { w: 0.17, d: 0.2, floors: 2 },
    { w: 0.2, d: 0.17, floors: 2, wide: true, wall: 0x9c6b43 },
    { w: 0.15, d: 0.17, floors: 1, plaster: 0, wall: 0x744a2e },
  ][style % 3]));

export function church(): Geometry {
  const wall = 0xfaf5ea;
  const roof = [chevron(0.2, 0.13, 0.32, 0.016, 0.15, 0x54382c), chevron(0.185, 0.13, 0.31, 0.02, 0.17, SNOW), gable(0.15, 0.1, 0.28, 0.15, wall)];
  return merged(
    box(0.15, 0.36, 0.28, 0, -0.03, 0, wall),
    ...roof,
    ...[-0.08, 0, 0.08].flatMap(z => [-1, 1].map(side => box(0.006, 0.07, 0.025, side * 0.076, 0.085, z, GLASS))),
    box(0.1, 0.62, 0.1, 0, 0.1, 0.17, wall),
    box(0.115, 0.012, 0.115, 0, 0.41, 0.17, STONE),
    painted(new THREE.ConeGeometry(0.082, 0.26, 4).rotateY(Math.PI / 4).translate(0, 0.545, 0.17), 0x6d3a30),
    painted(new THREE.CylinderGeometry(0.03, 0.03, 0.106, 18).rotateX(Math.PI / 2).translate(0, 0.35, 0.17), 0x2b3350),
    box(0.005, 0.05, 0.005, 0, 0.69, 0.17, 0xc9a227),
    box(0.025, 0.005, 0.005, 0, 0.7, 0.17, 0xc9a227),
    box(0.036, 0.06, 0.006, 0, 0.03, 0.222, DARK_WOOD),
  );
}

export const lamp = (): Geometry => merged(box(0.006, 0.12, 0.006, 0, 0.06, 0, 0x2a2f3c), box(0.02, 0.02, 0.02, 0, 0.128, 0, GLASS), box(0.026, 0.005, 0.026, 0, 0.141, 0, 0x2a2f3c));

export const car = (): Geometry =>
  merged(
    box(0.034, 0.016, 0.075, 0, 0.016, 0, 0xffffff),
    box(0.03, 0.014, 0.04, 0, 0.03, -0.004, 0x9fb4c9),
    ...[-0.024, 0.024].map(z => box(0.037, 0.012, 0.014, 0, 0.007, z, 0x222222)),
  );
