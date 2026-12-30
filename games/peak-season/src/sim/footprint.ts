import type { BuildingType } from '../data/buildings';
import { type Footprint, FOOTPRINTS } from '../data/footprints';
import type { House } from './land';
import type { Point } from './terrain';

/** The ground a building covers: a rectangle, turned. `w` and `d` go from its middle to its sides. */
export interface Box extends Point {
  turn: number;
  w: number;
  d: number;
}

export const footprintOf = (type: BuildingType, style = 0): Footprint => FOOTPRINTS[type][style % FOOTPRINTS[type].length];

/** A spot given from the middle of a building: `x` to its right, `z` to its front. */
export const from = ({ x, z }: Point, turn: number, right: number, front: number): Point => ({
  x: x + Math.cos(turn) * right + Math.sin(turn) * front,
  z: z - Math.sin(turn) * right + Math.cos(turn) * front,
});

export function boxAt([left, right, back, front]: Footprint, at: Point, turn: number): Box {
  return { ...from(at, turn, (right - left) / 2, (front - back) / 2), turn, w: (left + right) / 2, d: (back + front) / 2 };
}
export const boxOf = ({ type, style, at, turn }: { type: BuildingType; style?: number; at: Point; turn: number }): Box => boxAt(footprintOf(type, style), at, turn);
export const boxOfHouse = ({ x, z, w, d, turn }: House): Box => ({ x, z, turn: -turn, w: w / 2, d: d / 2 });

/** Meters from a spot to the wall of a building; 0 inside. */
export function awayFromBox({ x, z, turn, w, d }: Box, p: Point): number {
  const [c, s, dx, dz] = [Math.cos(turn), Math.sin(turn), p.x - x, p.z - z];
  return Math.hypot(Math.max(0, Math.abs(dx * c - dz * s) - w), Math.max(0, Math.abs(dx * s + dz * c) - d));
}

/** Whether two buildings stand on the same ground, or closer than `gap` meters. */
export function overlap(a: Box, b: Box, gap = 0): boolean {
  const [dx, dz] = [b.x - a.x, b.z - a.z];
  // Two rectangles are apart if a line along one of their sides can pass between them.
  return [a.turn, a.turn + Math.PI / 2, b.turn, b.turn + Math.PI / 2].every(turn => {
    const [ux, uz] = [Math.cos(turn), -Math.sin(turn)];
    const reach = (o: Box) => o.w * Math.abs(Math.cos(o.turn - turn)) + o.d * Math.abs(Math.sin(o.turn - turn));
    return Math.abs(dx * ux + dz * uz) < reach(a) + reach(b) + gap;
  });
}
