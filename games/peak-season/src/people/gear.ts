import * as THREE from 'three';
import type { Detail } from './bodies';
import { STUFF, type Stuff } from './cloth';

type P = readonly [x: number, y: number, z: number];
interface Piece {
  position: number[];
  index: number[];
  color: number;
  stuff: Stuff;
}
const DARK = 0x16181d;
const GRAY = 0x3a3e48;
const STEEL = 0xb4bcc9;
const WHITE = 0xffffff;
const RED = 0xc4242c;

/** A smooth sheet given by a function of two numbers from 0 to 1. A closed one meets itself again. */
function sheet(across: number, down: number, at: (u: number, v: number) => P, color: number, stuff: Stuff = 'plain', closed = false): Piece {
  const position: number[] = [];
  const index: number[] = [];
  const wide = closed ? across : across + 1;
  for (let j = 0; j <= down; j++) for (let i = 0; i < wide; i++) position.push(...at(i / across, j / down));
  for (let j = 0; j < down; j++) {
    for (let i = 0; i < across; i++) {
      const [a, b, c, d] = [j * wide + i, j * wide + ((i + 1) % wide), (j + 1) * wide + i, (j + 1) * wide + ((i + 1) % wide)];
      index.push(a, c, b, b, c, d);
    }
  }
  return { position, index, color, stuff };
}
/** Puts pieces together into one shape. */
function build(...pieces: (Piece | null | false)[]): THREE.BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const color: number[] = [];
  const stuffs: number[] = [];
  const index: number[] = [];
  for (const piece of pieces) {
    if (!piece) continue;
    const alone = new THREE.BufferGeometry();
    alone.setAttribute('position', new THREE.Float32BufferAttribute(piece.position, 3));
    alone.setIndex(piece.index);
    alone.computeVertexNormals();
    const n = alone.attributes.normal;
    const { r, g, b } = new THREE.Color(piece.color);
    const start = position.length / 3;
    for (let i = 0; i < n.count; i++) {
      // Corners where everything meets in one point have no direction of their own.
      if (n.getX(i) || n.getY(i) || n.getZ(i)) normal.push(n.getX(i), n.getY(i), n.getZ(i));
      else normal.push(0, 1, 0);
      color.push(r, g, b);
      stuffs.push(STUFF[piece.stuff]);
    }
    position.push(...piece.position);
    index.push(...piece.index.map(i => i + start));
  }
  const all = new THREE.BufferGeometry();
  all.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  all.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  all.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  all.setAttribute('stuff', new THREE.Float32BufferAttribute(stuffs, 1));
  all.setIndex(index);
  return all;
}
const by = <T>(detail: Detail, you: T, near: T, middle: T, map: T): T => ({ you, near, middle, map })[detail];
const mix = (a: number, b: number, f: number) => a + (b - a) * f;
/** A value from a list, with everything between its entries. */
function along(list: readonly (readonly number[])[], t: number): number[] {
  const at = Math.min(list.length - 1.0001, Math.max(0, t * (list.length - 1)));
  const i = Math.floor(at);
  return list[i].map((v, k) => mix(v, list[i + 1][k], at - i));
}

/** Rings around a foot and a shin: where they are in front (up, ahead) and behind, and half their width. */
type Ring = readonly [frontUp: number, frontAhead: number, backUp: number, backAhead: number, half: number];
/** The surface through the rings. `a` goes around from the front to the left, `out` is how far off the surface. */
const hull = (rings: readonly Ring[], square = 0.8) => (t: number, a: number, out = 0): P => {
  const [fy, fz, by_, bz, half] = along(rings, t);
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const [bent, wide] = [Math.sign(c) * Math.abs(c) ** square, Math.sign(s) * Math.abs(s) ** square];
  const [hy, hz] = [(fy - by_) / 2, (fz - bz) / 2];
  const long = Math.hypot(hy, hz) || 1;
  const f = 1 + out / long;
  return [wide * (half + out), (fy + by_) / 2 + hy * bent * f, (fz + bz) / 2 + hz * bent * f];
};
const all = (surface: ReturnType<typeof hull>, around: number, down: number, color: number, stuff: Stuff, from = 0, to = 1) => sheet(around, down, (u, v) => surface(mix(from, to, v), u * Math.PI * 2), color, stuff, true);
/** A strap over the surface, thick enough to see from the side. `reach` is how far it goes around to each side. */
const band = (surface: ReturnType<typeof hull>, t: number, wide: number, reach: number, out: number, color: number, across: number, stuff: Stuff = 'plain') =>
  sheet(across, 3, (u, v) => surface(t + wide * [-0.5, -0.42, 0.42, 0.5][Math.round(v * 3)], (u * 2 - 1) * reach, Math.round(v * 3) % 3 ? out : 0), color, stuff);
/** Something like a rounded bar along z: up, ahead, half its width, half its height. */
const bar = (list: readonly (readonly [up: number, ahead: number, half: number, high: number])[], around: number, color: number, stuff: Stuff = 'plain', square = 0.5) =>
  sheet(around, list.length - 1, (u, v) => {
    const [y, z, w, h] = list[Math.round(v * (list.length - 1))];
    const a = (u + 0.5 / around) * Math.PI * 2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    return [w * Math.sign(s) * Math.abs(s) ** square, y + h * Math.sign(c) * Math.abs(c) ** square, z];
  }, color, stuff, true);
const closed = (list: readonly (readonly [number, number, number, number])[]): [number, number, number, number][] => [[list[0][0], list[0][1], 0, 0], ...list.map(l => [...l] as [number, number, number, number]), [list[list.length - 1][0], list[list.length - 1][1], 0, 0]];
/** Something round along y: up, and its radius. */
const turned = (list: readonly (readonly [up: number, radius: number])[], around: number, color: number, stuff: Stuff = 'plain') =>
  sheet(around, list.length - 1, (u, v) => {
    const [y, r] = list[Math.round(v * (list.length - 1))];
    return [Math.cos(u * Math.PI * 2) * r, y, Math.sin(u * Math.PI * 2) * r];
  }, color, stuff, true);

// Around the foot, from the toe to the heel, and up under the cuff.
const LOWER: readonly Ring[] = [
  [0.075, 0.181, 0.066, 0.181, 0.004], [0.1, 0.176, 0.056, 0.18, 0.034], [0.116, 0.155, 0.054, 0.162, 0.046], [0.127, 0.12, 0.054, 0.122, 0.0515], [0.143, 0.085, 0.054, 0.07, 0.05], [0.168, 0.064, 0.054, 0.01, 0.0455],
  [0.196, 0.057, 0.054, -0.055, 0.0425], [0.214, 0.057, 0.058, -0.104, 0.04], [0.222, 0.058, 0.085, -0.122, 0.039], [0.228, 0.06, 0.135, -0.112, 0.041], [0.235, 0.062, 0.18, -0.096, 0.042],
];
const CUFF: readonly Ring[] = [
  [0.158, 0.076, 0.118, -0.115, 0.0445], [0.166, 0.08, 0.124, -0.121, 0.048], [0.205, 0.08, 0.172, -0.108, 0.0515], [0.25, 0.086, 0.225, -0.092, 0.0545], [0.295, 0.095, 0.28, -0.074, 0.0575], [0.332, 0.102, 0.34, -0.052, 0.0595], [0.336, 0.096, 0.345, -0.046, 0.055], [0.326, 0.09, 0.334, -0.042, 0.05],
];
const SOLE = [[0.05, -0.1275, 0.024, 0.007], [0.05, -0.12, 0.0335, 0.0085], [0.05, -0.075, 0.034, 0.0085], [0.053, -0.06, 0.032, 0.006], [0.053, 0.03, 0.034, 0.006], [0.05, 0.045, 0.036, 0.0085], [0.05, 0.135, 0.0355, 0.0085], [0.05, 0.176, 0.031, 0.0085], [0.05, 0.1875, 0.02, 0.007]] as const;
/** A stiff boot for skis: a shell, a cuff that overlaps it, a tongue, four buckles and a strap at the top. White gets the color people chose. */
export function boot(detail: Detail): THREE.BufferGeometry {
  const [lower, cuff] = [hull(LOWER), hull(CUFF)];
  const around = by(detail, 40, 10, 5, 3);
  const fine = detail === 'you' || detail === 'near';
  const strap = by(detail, 22, 4, 2, 0);
  /** The buckle sits on the outside, with its ladder toward the inside. */
  const buckle = (on: ReturnType<typeof hull>, t: number, wide: number, reach: number): Piece[] => [
    band(on, t, wide, reach, 0.0035, GRAY, by(detail, 16, 2, 2, 1)),
    ...(detail === 'you' ? [
      sheet(8, 5, (u, v) => on(t + wide * (v - 0.5) * 1.25, 0.25 + u * 0.75, 0.0065 * Math.sin(Math.min(1, u * 6, (1 - u) * 6) * Math.PI / 2) + 0.0025 * Math.cos((v - 0.5) * Math.PI)), STEEL, 'metal'),
      ...[0, 1, 2, 3].map(k => sheet(1, 3, (u, v) => on(t + wide * (u - 0.5) * 0.7, -0.2 - k * 0.17 - v * 0.09, 0.0045 + 0.002 * Math.sin(v * Math.PI)), STEEL, 'metal')),
    ] : fine ? [sheet(2, 1, (u, v) => on(t + wide * (v - 0.5) * 1.25, 0.3 + u * 0.65, 0.007), STEEL, 'metal')] : []),
  ];
  return build(
    all(lower, around, by(detail, 40, 6, 4, 3), WHITE, 'boot'),
    all(cuff, around, by(detail, 28, 5, 2, 1), 0xe2e2e2, 'boot', 0, by(detail, 1, 1, 0.72, 0.72)),
    detail !== 'map' && bar(closed(detail === 'you' ? [...SOLE] : detail === 'near' ? [SOLE[0], SOLE[1], SOLE[4], SOLE[7], SOLE[8]] : [SOLE[1], SOLE[7]]), by(detail, 16, 4, 4, 4), DARK, 'plain', 0.35),
    // The soft liner looks out at the top, and the tongue runs down the front.
    fine && sheet(around, detail === 'you' ? 3 : 1, (u, v) => cuff(0.93 + v * 0.03, u * Math.PI * 2, [-0.006, -0.002, -0.006, -0.02][Math.round(v * 3)] + (v < 0.7 ? 0 : -0.01)).map((x, k) => (k === 1 ? x + 0.014 * (1 - Math.abs(v - 0.33)) : x)) as unknown as P, GRAY, 'plain', true),
    fine && sheet(by(detail, 10, 2, 1, 1), by(detail, 16, 3, 1, 1), (u, v) => {
      const a = (u * 2 - 1) * (0.62 - 0.1 * v);
      const [x, y, z] = v < 0.35 ? lower(mix(0.36, 0.55, v / 0.35), a, 0.004) : cuff(mix(0.1, 0.74, (v - 0.35) / 0.65), a, 0.003);
      return [x, y + (v > 0.95 ? 0.012 : 0), z];
    }, 0x9a9a9a, 'boot'),
    ...(detail === 'map' ? [] : [...buckle(lower, 0.31, 0.055, 1.5), ...(detail === 'middle' ? [] : buckle(lower, 0.45, 0.05, 1.45)), ...buckle(cuff, 0.33, 0.11, 1.75), ...(detail === 'middle' ? [] : buckle(cuff, 0.51, 0.11, 1.75))]),
    strap > 0 && band(cuff, 0.67, 0.13, 2.6, 0.0045, DARK, strap),
    // The spine at the back keeps racers from leaning too far: a dark plate with a ridge, and the bolts it hangs on.
    fine && sheet(by(detail, 12, 4, 1, 1), by(detail, 14, 3, 1, 1), (u, v) => {
      const s = u * 2 - 1;
      return cuff(mix(0.1, 0.6, v), Math.PI + s * (0.62 - 0.2 * v), Math.abs(s) > 0.99 || v < 0.01 || v > 0.99 ? -0.001 : 0.004 + 0.004 * Math.max(0, 1 - Math.abs(s) * 3.2));
    }, GRAY),
    ...(detail === 'you' ? [-1, 1].map(s => sheet(12, 3, (u, v) => cuff(0.2 + Math.cos(u * Math.PI * 2) * 0.034 * (1 - v), Math.PI / 2 * s + Math.sin(u * Math.PI * 2) * 0.17 * (1 - v), 0.006 * Math.min(1, v * 3)), STEEL, 'metal')) : []),
  );
}

const SOFT: readonly Ring[] = [
  [0.075, 0.178, 0.05, 0.178, 0.004], [0.103, 0.17, 0.034, 0.176, 0.038], [0.12, 0.14, 0.03, 0.15, 0.0535], [0.137, 0.1, 0.03, 0.1, 0.0585], [0.165, 0.066, 0.03, 0.03, 0.054], [0.2, 0.054, 0.03, -0.05, 0.0505],
  [0.222, 0.056, 0.036, -0.108, 0.049], [0.235, 0.06, 0.085, -0.124, 0.05], [0.25, 0.067, 0.16, -0.112, 0.055], [0.27, 0.077, 0.23, -0.094, 0.0595], [0.295, 0.088, 0.295, -0.072, 0.0625], [0.306, 0.09, 0.312, -0.064, 0.061], [0.3, 0.08, 0.303, -0.054, 0.05],
];
/** A soft boot for snowboards, with laces and a thick rubber sole. */
export function boardBoot(detail: Detail): THREE.BufferGeometry {
  const body = hull(SOFT, 0.88);
  const around = by(detail, 40, 14, 7, 4);
  return build(
    all(body, around, by(detail, 48, 14, 6, 3), WHITE, 'boot', 0, detail === 'map' ? 0.87 : 1),
    detail !== 'map' && sheet(by(detail, 40, 12, 6, 4), 2, (u, v) => {
      const a = u * Math.PI * 2;
      const [x, z] = [Math.sin(a), Math.cos(a)];
      const wide = (0.051 + 0.007 * z) * [1, 1.03, 0.98][Math.round(v * 2)];
      return [x * wide, [0.052, 0.028, 0.0265][Math.round(v * 2)], 0.028 + z * 0.156 * [1, 1.02, 0.98][Math.round(v * 2)]];
    }, 0xd8d5cc, 'plain', true),
    (detail === 'you' || detail === 'near') && sheet(by(detail, 8, 2, 1, 1), by(detail, 20, 4, 1, 1), (u, v) => body(mix(0.3, 0.86, v), (u * 2 - 1) * 0.42, 0.003), GRAY),
    ...(detail === 'you' ? Array.from({ length: 9 }, (_, k) => sheet(8, 2, (u, v) => body(0.32 + k * 0.058 + (k % 2 ? 1 : -1) * (u - 0.5) * 0.022 + (v - 0.5) * 0.008, (u * 2 - 1) * 0.45, 0.004 + 0.002 * Math.sin(v * Math.PI)), WHITE)) : []),
  );
}

const WARM: readonly Ring[] = [
  [0.05, 0.172, 0.022, 0.172, 0.004], [0.072, 0.163, 0.012, 0.17, 0.032], [0.088, 0.135, 0.01, 0.145, 0.044], [0.102, 0.095, 0.01, 0.095, 0.048], [0.13, 0.062, 0.01, 0.03, 0.044], [0.16, 0.05, 0.01, -0.045, 0.041],
  [0.185, 0.05, 0.016, -0.092, 0.04], [0.2, 0.052, 0.06, -0.098, 0.041], [0.215, 0.056, 0.14, -0.086, 0.045], [0.228, 0.06, 0.215, -0.074, 0.05], [0.236, 0.056, 0.226, -0.068, 0.047], [0.225, 0.046, 0.215, -0.056, 0.036],
];
/** A warm boot for walking, with laces, a fur edge and a sole with a heel. */
export function winterBoot(detail: Detail): THREE.BufferGeometry {
  const body = hull(WARM, 0.88);
  const around = by(detail, 28, 12, 6, 4);
  const coarse = detail === 'map';
  return build(
    all(body, around, by(detail, 30, 12, 5, 3), WHITE, 'boot', 0, coarse ? 0.86 : 1),
    !coarse && sheet(by(detail, 28, 12, 6, 4), 2, (u, v) => {
      const [x, z] = [Math.sin(u * Math.PI * 2), Math.cos(u * Math.PI * 2)];
      const out = [1, 1.04, 1][Math.round(v * 2)];
      return [x * (0.043 + 0.005 * z) * out, [0.03, 0.012, 0][Math.round(v * 2)], 0.036 + z * 0.138 * out];
    }, DARK, 'plain', true),
    (detail === 'you' || detail === 'near') && sheet(2, 4, (u, v) => body(mix(0.3, 0.76, v), (u * 2 - 1) * 0.36, 0.003), GRAY),
    (detail === 'you' || detail === 'near') && band(body, 0.8, 0.09, Math.PI * 0.99, 0.006, 0xcdbfa6, 12),
  );
}

type Section = readonly [z: number, half: number, up: number, thick: number];
/** Meters that the model of a ski is long. */
export const SKI = 1.75;
/** Half the widest part of a ski and of a board, which their pictures are stretched over. */
export const WIDEST = { ski: 0.061, board: 0.149 };
/** Round at the front, a narrow waist, arched and thick under the boot, and a flat tail that only just lifts. */
const SKI_SECTIONS: readonly Section[] = [
  [-0.81, 0.03, 0.022, 0.005], [-0.802, 0.045, 0.018, 0.006], [-0.77, 0.0525, 0.006, 0.007], [-0.6, 0.0485, 0, 0.0095], [-0.42, 0.0425, 0.001, 0.0135], [-0.2, 0.0365, 0.0025, 0.018], [0.05, 0.034, 0.003, 0.0195], [0.28, 0.037, 0.0025, 0.017], [0.48, 0.0445, 0.001, 0.0125],
  [0.66, 0.0555, 0, 0.009], [0.74, 0.0598, 0.004, 0.008], [0.79, 0.061, 0.014, 0.007], [0.84, 0.0585, 0.032, 0.007], [0.88, 0.051, 0.055, 0.006], [0.91, 0.039, 0.077, 0.006], [0.93, 0.0225, 0.093, 0.005], [0.938, 0.006, 0.1, 0.004],
];
const BOARD_SECTIONS: readonly Section[] = [
  [-0.79, 0.02, 0.085, 0.008], [-0.785, 0.06, 0.08, 0.008], [-0.765, 0.098, 0.062, 0.009], [-0.73, 0.127, 0.036, 0.009], [-0.68, 0.144, 0.013, 0.01], [-0.6, 0.149, 0, 0.011], [-0.4, 0.139, 0.001, 0.012], [-0.2, 0.129, 0.002, 0.013], [0, 0.126, 0.002, 0.013],
  [0.2, 0.129, 0.002, 0.013], [0.4, 0.139, 0.001, 0.012], [0.6, 0.149, 0, 0.011], [0.68, 0.144, 0.013, 0.01], [0.73, 0.127, 0.036, 0.009], [0.765, 0.098, 0.062, 0.009], [0.785, 0.06, 0.08, 0.008], [0.79, 0.02, 0.085, 0.008],
];
/** A ski or a board: the picture on top, rounded toward the white side wall, a steel edge and a dark base. */
function plank(sections: readonly Section[], detail: Detail, stuff: Stuff): THREE.BufferGeometry {
  const few = by(detail, sections, sections.filter((_, i) => ![1, 3, 5, 8, 10, 12].includes(i)), sections.filter((_, i) => i % 3 !== 1 || i === sections.length - 1), sections.filter((_, i) => i % 5 === 0 || i === sections.length - 1 || i === sections.length - 5));
  // Finer between the sections, so that its outline is round.
  const down = detail === 'you' ? (few.length - 1) * 4 : few.length - 1;
  const strip = (points: (s: number[]) => [number, number][], color: number, what: Stuff, mirrored = 1) => {
    const count = points([0, 1, 0, 1]).length - 1;
    return sheet(count, down, (u, v) => {
      const s = along(few, v);
      const [x, y] = points(s)[Math.round(u * count)];
      return [x * mirrored, s[2] + y, s[0]];
    }, color, what);
  };
  const coarse = detail === 'middle' || detail === 'map';
  const top = strip(([, half, , thick]) => (coarse ? [[half, thick * 0.4], [half * 0.9, thick], [-half * 0.9, thick], [-half, thick * 0.4]] : [[half * 0.985, thick * 0.62], [half * 0.95, thick * 0.92], [half * 0.88, thick], [-half * 0.88, thick], [-half * 0.95, thick * 0.92], [-half * 0.985, thick * 0.62]]), WHITE, stuff);
  const base = strip(([, half]) => [[half, 0], [-half, 0]], DARK, 'plain');
  if (coarse) return build(top, detail === 'middle' && base);
  return build(top, base, ...[1, -1].flatMap(side => [
    strip(([, half, , thick]) => [[half * 0.985, thick * 0.62], [half, thick * 0.2]], 0xe8eaee, 'plain', side), strip(([, half, , thick]) => [[half, thick * 0.2], [half, 0]], STEEL, 'metal', side),
  ]));
}
export const ski = (detail: Detail) => plank(SKI_SECTIONS, detail, 'ski');
export const board = (detail: Detail) => plank(BOARD_SECTIONS, detail, 'board');

/** What holds a boot on a ski: a plate, the toe with its two wings, the heel with its lever, and brakes. */
export function binding(detail: Detail): THREE.BufferGeometry {
  const around = by(detail, 20, 6, 4, 4);
  const plate = bar(closed(detail === 'you' ? [[0.03, -0.27, 0.027, 0.007], [0.03, -0.26, 0.031, 0.009], [0.03, 0.3, 0.031, 0.009], [0.03, 0.31, 0.027, 0.007]] : [[0.03, -0.265, 0.031, 0.009], [0.03, 0.305, 0.031, 0.009]]), by(detail, 12, 4, 4, 4), GRAY, 'plain', 0.4);
  const toe = [[0.05, 0.3, 0.012, 0.008], [0.058, 0.285, 0.026, 0.018], [0.066, 0.245, 0.03, 0.028], [0.068, 0.215, 0.032, 0.03], [0.066, 0.197, 0.026, 0.024]] as const;
  const heel = [[0.066, -0.133, 0.024, 0.022], [0.072, -0.15, 0.031, 0.034], [0.074, -0.19, 0.032, 0.036], [0.068, -0.225, 0.028, 0.03], [0.052, -0.255, 0.018, 0.012]] as const;
  if (detail === 'map') return build(bar([[0.06, 0.2, 0.03, 0.03], [0.05, 0.29, 0.026, 0.015]], 4, DARK));
  if (detail === 'middle') return build(plate, bar([toe[1], toe[4]], 4, DARK), bar([heel[0], heel[3]], 4, DARK));
  const lever = [[0.108, -0.155, 0.012, 0.004], [0.116, -0.19, 0.017, 0.006], [0.122, -0.24, 0.019, 0.006], [0.12, -0.28, 0.016, 0.005]] as const;
  return build(
    plate, bar(closed(detail === 'you' ? toe : [toe[0], toe[2], toe[4]]), around, DARK, 'plain', 0.65), bar(closed(detail === 'you' ? heel : [heel[0], heel[2], heel[4]]), around, DARK, 'plain', 0.65), bar(closed(detail === 'you' ? lever : [lever[0], lever[3]]), by(detail, 10, 4, 4, 4), RED, 'plain', 0.6),
    // A colored window on the toe that shows the setting, and the wings around the front of the sole.
    detail === 'you' && bar(closed([[0.093, 0.225, 0.014, 0.004], [0.088, 0.26, 0.014, 0.004]]), 10, RED),
    ...(detail === 'you' ? [-1, 1] : []).flatMap(x => {
      const wing = bar(closed([[0.066, 0.225, 0.007, 0.014], [0.066, 0.2, 0.009, 0.015], [0.066, 0.172, 0.006, 0.012]]), 10, GRAY, 'plain', 0.6);
      for (let i = 0; i < wing.position.length; i += 3) wing.position[i] += x * (0.032 + Math.max(0, 0.2 - wing.position[i + 2]) * 0.2);
      const brake = bar(closed([[0.04, -0.09, 0.0025, 0.0025], [0.046, -0.16, 0.0025, 0.0025], [0.062, -0.235, 0.0025, 0.0025], [0.07, -0.265, 0.006, 0.008], [0.072, -0.285, 0.005, 0.006]]), 8, STEEL, 'metal', 1);
      for (let i = 0; i < brake.position.length; i += 3) brake.position[i] += x * 0.0475;
      return [wing, brake];
    }),
  );
}

/** What holds a soft boot on a board: a base, a high back and two straps. */
export function boardBinding(detail: Detail): THREE.BufferGeometry {
  const body = hull(SOFT, 0.88);
  const base = bar(closed([[0.02, -0.125, 0.052, 0.008], [0.02, 0.0, 0.064, 0.009], [0.02, 0.13, 0.058, 0.007]]), by(detail, 16, 6, 4, 4), DARK, 'plain', 0.4);
  if (detail === 'map') return build(base);
  const [across, down] = by(detail, [22, 16], [6, 4], [3, 1], [2, 1]);
  /** Behind the calf, a little open at the bottom. */
  const back = (out: number) => sheet(across, down, (u, v) => {
    const a = Math.PI + (u * 2 - 1) * (1.35 - 0.55 * v ** 2);
    const [x, y, z] = body(mix(0.56, 0.84, v), a, out);
    return [x, mix(0.03, y + 0.02, v ** 0.7), z];
  }, out > 0.012 ? DARK : GRAY);
  const strap = (t: number, wide: number, color: number) => band(body, t, wide, 1.95, 0.012, color, by(detail, 24, 7, 4, 2));
  return build(
    base, back(0.016), detail === 'you' && back(0.009), strap(0.44, 0.1, DARK), strap(0.2, 0.075, DARK),
    ...(detail === 'you' ? [strap(0.44, 0.045, GRAY), ...[0.44, 0.2].map(t => sheet(8, 4, (u, v) => body(t + (v - 0.5) * 0.05, 1.25 + u * 0.4, 0.016 + 0.006 * Math.sin(u * Math.PI)), STEEL, 'metal'))] : []),
  );
}

/** A pole from the fist (0) down to -1.13: a shaped grip, a shaft that gets thinner, a basket and a steel tip. */
export function pole(detail: Detail, rings = 1): THREE.BufferGeometry {
  /** With more rings along it, so that it can be bent. */
  const shaft = (list: readonly (readonly [number, number])[]) => list.flatMap(([y, r], i) => (i === 0 ? [[y, r] as const] : Array.from({ length: rings }, (_, k) => [mix(list[i - 1][0], y, (k + 1) / rings), mix(list[i - 1][1], r, (k + 1) / rings)] as const)));
  const around = by(detail, 18, 5, 4, 3);
  if (detail === 'map' || detail === 'middle') return build(turned([[0.07, 0.014], [-0.1, 0.0125]], around, DARK), turned([[-0.1, 0.009], [-1.04, 0.005]], around, WHITE, 'pole'), detail === 'middle' && turned([[-1.045, 0.01], [-1.065, 0.032], [-1.13, 0.002]], 5, DARK));
  const fine = detail === 'you';
  const grip = [[0.079, 0], [0.076, 0.0125], [0.066, 0.0185], [0.054, 0.0182], [0.042, 0.0148], [0.03, 0.0138], [0.018, 0.0156], [0.006, 0.0145], [-0.006, 0.0135], [-0.018, 0.0152], [-0.03, 0.0142], [-0.042, 0.0135], [-0.054, 0.0152], [-0.072, 0.0142], [-0.088, 0.0155], [-0.1, 0.012], [-0.102, 0.0088]] as const;
  return build(
    turned(detail === 'you' ? grip : grip.filter((_, i) => [1, 3, 5, 14].includes(i)), around, DARK),
    turned(shaft(fine ? [[-0.1, 0.009], [-0.15, 0.009], [-0.402, 0.0084]] : [[-0.1, 0.009], [-0.402, 0.0084]]), around, WHITE, 'pole'), turned(shaft([[-0.402, 0.0084], [-0.52, 0.0078]]), around, DARK), turned(shaft([[-0.52, 0.0078], ...(fine ? [[-0.98, 0.005] as const] : []), [-1.045, 0.005]]), around, WHITE, 'pole'),
    // The basket is a ring held by a cone, with holes for the snow.
    fine && turned([[-1.035, 0.006], [-1.045, 0.011], [-1.062, 0.0125], [-1.066, 0.006]], around, DARK),
    turned(fine ? [[-1.05, 0.0115], [-1.056, 0.026], [-1.06, 0.0345], [-1.066, 0.0335], [-1.062, 0.024], [-1.058, 0.0115]] : [[-1.045, 0.006], [-1.066, 0.034]], by(detail, 28, 7, 4, 4), GRAY),
    turned([[-1.06, 0.0052], [-1.11, 0.0044], [-1.13, 0.001]], by(detail, 12, 4, 4, 3), STEEL, 'metal'),
  );
}

/** The same for a downhill race: bent around the body, so that it is out of the wind in a tuck. The grip and the tip are where they always are. */
export function bentPole(detail: Detail): THREE.BufferGeometry {
  const shape = pole(detail, 7);
  const { position } = shape.attributes;
  for (let i = 0; i < position.count; i++) {
    const t = Math.min(1, Math.max(0, (-0.1 - position.getY(i)) / 0.95));
    // One long bend, most of it just below the hand.
    const out = Math.sin(t ** 0.72 * Math.PI) ** 1.3;
    position.setX(i, position.getX(i) - out * 0.029);
    position.setZ(i, position.getZ(i) - out * 0.045);
  }
  return shape;
}

/** Meters that a cross-country ski is long. */
export const NORDIC = 1.95;
/** Hardly wider than a hand, arched high under the boot, with a tip that only just lifts. */
const NORDIC_SECTIONS: readonly Section[] = [
  [-0.86, 0.008, 0.012, 0.005], [-0.85, 0.016, 0.008, 0.006], [-0.82, 0.0205, 0.003, 0.008], [-0.6, 0.0215, 0.0005, 0.013], [-0.3, 0.022, 0.003, 0.022], [0, 0.022, 0.005, 0.027], [0.15, 0.022, 0.005, 0.027], [0.4, 0.022, 0.003, 0.02],
  [0.7, 0.0215, 0.0005, 0.013], [0.9, 0.021, 0.002, 0.009], [0.98, 0.0205, 0.014, 0.007], [1.04, 0.018, 0.034, 0.006], [1.075, 0.012, 0.05, 0.005], [1.09, 0.004, 0.056, 0.004],
];
export const nordicSki = (detail: Detail) => plank(NORDIC_SECTIONS, detail, 'nordicSki');

/** Raised onto the ski, and slimmer than a boot for walking. */
const LIGHT: readonly Ring[] = WARM.map(([a, b, c, d, half]) => [0.03 + a * 0.85, b, 0.03 + c * 0.85, d, half * 0.93]);
/** A low, light boot for cross-country skiing: a cover over the laces, a cuff around the ankle and a thin sole. */
export function nordicBoot(detail: Detail): THREE.BufferGeometry {
  const body = hull(LIGHT, 0.88);
  const around = by(detail, 32, 12, 6, 4);
  const fine = detail === 'you' || detail === 'near';
  return build(
    all(body, around, by(detail, 32, 12, 5, 3), WHITE, 'boot', 0, detail === 'map' ? 0.86 : 1),
    detail !== 'map' && sheet(by(detail, 28, 12, 6, 4), 2, (u, v) => {
      const [x, z] = [Math.sin(u * Math.PI * 2), Math.cos(u * Math.PI * 2)];
      const out = [1, 1.03, 1][Math.round(v * 2)];
      return [x * (0.04 + 0.005 * z) * out, [0.052, 0.038, 0.03][Math.round(v * 2)], 0.036 + z * 0.138 * out];
    }, DARK, 'plain', true),
    fine && sheet(by(detail, 8, 2, 1, 1), by(detail, 14, 4, 1, 1), (u, v) => body(mix(0.28, 0.8, v), (u * 2 - 1) * 0.42, 0.003), GRAY),
    fine && band(body, 0.79, 0.12, by(detail, 2.7, 2.7, 2, 2), 0.004, DARK, by(detail, 22, 6, 2, 2)),
    detail === 'you' && band(body, 0.62, 0.05, 1.7, 0.004, DARK, 16),
  );
}
/** It only holds the toe, so the heel can lift. Behind that is a flat rail to stand on. */
export function nordicBinding(detail: Detail): THREE.BufferGeometry {
  const rail = bar(closed([[0.032, -0.15, 0.016, 0.004], [0.032, 0.1, 0.018, 0.005], [0.032, 0.2, 0.016, 0.004]]), by(detail, 12, 4, 4, 4), DARK, 'plain', 0.4);
  if (detail === 'map') return build(rail);
  const clip = [[0.042, 0.13, 0.021, 0.008], [0.046, 0.16, 0.021, 0.012], [0.044, 0.19, 0.018, 0.01], [0.038, 0.215, 0.01, 0.005]] as const;
  return build(rail, bar(closed(detail === 'middle' ? [clip[0], clip[2]] : clip), by(detail, 14, 5, 4, 4), detail === 'you' ? RED : DARK, 'plain', 0.6));
}
/** A tall, very light pole from the fist (0) down to -1.42, with a basket that is hardly there. */
export function nordicPole(detail: Detail): THREE.BufferGeometry {
  const around = by(detail, 16, 5, 4, 3);
  const fine = detail === 'you';
  const grip = [[0.07, 0], [0.067, 0.011], [0.055, 0.0165], [0.02, 0.0145], [-0.03, 0.013], [-0.08, 0.0145], [-0.1, 0.009]] as const;
  if (detail === 'map' || detail === 'middle') return build(turned([[0.065, 0.013], [-0.1, 0.012]], around, DARK), turned([[-0.1, 0.0085], [-1.38, 0.0045]], around, WHITE, 'pole'), detail === 'middle' && turned([[-1.36, 0.006], [-1.385, 0.02], [-1.42, 0.002]], 5, DARK));
  return build(
    turned(fine ? grip : grip.filter((_, i) => i % 2 === 0), around, DARK),
    turned([[-0.1, 0.0088], [-0.55, 0.0082]], around, WHITE, 'pole'), turned([[-0.55, 0.0082], [-0.8, 0.0072]], around, DARK), turned([[-0.8, 0.0072], [-1.36, 0.0045]], around, WHITE, 'pole'),
    // The strap around the hand.
    fine && bar(closed([[0.052, -0.01, 0.017, 0.003], [0.035, 0.03, 0.026, 0.003], [-0.01, 0.045, 0.026, 0.003], [-0.045, 0.02, 0.016, 0.003]]), 8, DARK),
    turned([[-1.345, 0.0055], [-1.372, 0.021], [-1.38, 0.019], [-1.384, 0.0055]], by(detail, 20, 6, 4, 4), GRAY),
    turned([[-1.38, 0.0046], [-1.405, 0.004], [-1.42, 0.001]], by(detail, 10, 4, 4, 3), STEEL, 'metal'),
  );
}

/** How people get down the mountain or along a trail, or that they walk. */
export type Kit = 'skis' | 'race' | 'board' | 'nordic' | 'winter' | 'crew';
/** Something hard that moves with one bone. */
export interface Gear {
  shape: THREE.BufferGeometry;
  bone: string;
}
/** Two of them, each other's mirror image: buckles are always on the outside. */
const both = (make: () => THREE.BufferGeometry, bone: string): Gear[] => ['R', 'L'].map(s => {
  const shape = make();
  if (s === 'R') {
    const { position, normal } = shape.attributes;
    for (let i = 0; i < position.count; i++) {
      position.setX(i, -position.getX(i));
      normal.setX(i, -normal.getX(i));
    }
    const index = shape.index!;
    for (let i = 0; i < index.count; i += 3) {
      const [a, b] = [index.getX(i), index.getX(i + 1)];
      index.setX(i, b);
      index.setX(i + 1, a);
    }
  }
  return { shape, bone: bone + s };
});
/** What people have on their feet and in their hands. */
export function gearFor(kit: Kit, detail: Detail): Gear[] {
  if (kit === 'winter' || kit === 'crew') return both(() => winterBoot(detail), 'boot');
  if (kit === 'nordic') return [...both(() => nordicBoot(detail), 'boot'), ...both(() => nordicSki(detail), 'ski'), ...both(() => nordicBinding(detail), 'ski'), ...both(() => nordicPole(detail), 'pole')];
  if (kit === 'board') return [...both(() => boardBoot(detail), 'boot'), ...both(() => boardBinding(detail), 'boot'), { shape: board(detail), bone: 'board' }];
  return [...both(() => boot(detail), 'boot'), ...both(() => ski(detail), 'ski'), ...both(() => binding(detail), 'ski'), ...both(() => (kit === 'race' ? bentPole : pole)(detail), 'pole')];
}
