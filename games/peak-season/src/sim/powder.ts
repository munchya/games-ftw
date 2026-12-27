import { TOUR } from '../data/hazards';
import type { Land } from './land';
import { closest, type Lift, type Network, type Slope } from './network';
import { planSlope } from './slope';
import { distance, type Point, type Terrain } from './terrain';

/** A way down the open mountain, where nothing was built. */
export interface PowderLine extends Slope {
  use: 'powder';
  /** Where it begins and ends; the same if a group walks up first. */
  from: number;
  to: number;
  /** How much of the untouched snow is gone, 0 to 1. */
  tracks: number;
  tour: boolean;
}

const CELL = 50;
const WIDTH = 40;
/** Steepest ground anyone skis on. */
const STEEPEST = 0.85;
/** Meters to a built slope that still feel like the open mountain. */
const APART = 55;
const LENGTH = { least: 450, most: 3200 };
const AROUND = [-2, -1, 0, 1, 2].flatMap(dz => [-2, -1, 0, 1, 2].map(dx => ({ dx, dz }))).filter(({ dx, dz }) => Math.max(Math.abs(dx), Math.abs(dz)) === 1 || Math.abs(dx * dz) === 2);

interface Built {
  terrain: Terrain;
  land: Land | null;
  network: Network;
  village: Point;
  lifts: readonly Lift[];
  slopes: readonly Slope[];
}

/** The smallest number first. */
class Heap {
  private readonly items: [number, number][] = [];

  push(cost: number, cell: number): void {
    const { items } = this;
    let i = items.push([cost, cell]) - 1;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (items[up][0] <= items[i][0]) break;
      [items[up], items[i]] = [items[i], items[up]];
      i = up;
    }
  }

  pop(): [number, number] | undefined {
    const { items } = this;
    const first = items[0];
    const last = items.pop();
    if (!last || items.length === 0) return first;
    items[0] = last;
    for (let i = 0; ; ) {
      const [a, b] = [i * 2 + 1, i * 2 + 2];
      let least = i;
      if (a < items.length && items[a][0] < items[least][0]) least = a;
      if (b < items.length && items[b][0] < items[least][0]) least = b;
      if (least === i) return first;
      [items[least], items[i]] = [items[i], items[least]];
      i = least;
    }
  }
}

/** Finds ways down from everywhere to some places: each cell knows the next one on its best way. */
class Ways {
  readonly side: number;
  private readonly height: Float32Array;
  /** How unpleasant each cell is; infinite where nobody can ski. */
  private readonly ground: Float32Array;
  private readonly worn: Uint8Array;

  constructor({ terrain, land, slopes, lifts }: Built) {
    const side = (this.side = Math.floor(terrain.size / CELL) + 1);
    this.height = new Float32Array(side * side);
    this.ground = new Float32Array(side * side).fill(1);
    this.worn = new Uint8Array(side * side);
    for (let i = 0; i < side * side; i++) {
      const p = this.point(i);
      this.height[i] = terrain.height(p.x, p.z);
      if (!land) continue;
      const kind = land.at(p);
      if (kind === 'water' || kind === 'rock' || kind === 'wild' || land.houseNear(p, 12)) this.ground[i] = Infinity;
      else if (kind === 'forest') this.ground[i] = 5;
      else if (kind === 'scree' || kind === 'marsh') this.ground[i] = 2;
      if (land.roadNear(p, 12)) this.ground[i] *= 2;
    }
    const near = (p: Point, room: number, mark: (i: number) => void) => {
      const reach = Math.ceil(room / CELL);
      const [col, row] = [Math.round(p.x / CELL), Math.round(p.z / CELL)];
      for (let z = Math.max(0, row - reach); z <= Math.min(side - 1, row + reach); z++) {
        for (let x = Math.max(0, col - reach); x <= Math.min(side - 1, col + reach); x++) if (distance({ x: x * CELL, z: z * CELL }, p) < room) mark(z * side + x);
      }
    };
    for (const { path } of slopes) for (const p of path) near(p, APART, i => (this.worn[i] = 1));
    for (const { bottom, top, length } of lifts) {
      for (let d = 0; d < length; d += 30) near({ x: bottom.x + ((top.x - bottom.x) * d) / length, z: bottom.z + ((top.z - bottom.z) * d) / length }, 30, i => (this.worn[i] = 1));
    }
    for (let i = 0; i < side * side; i++) if (this.worn[i]) this.ground[i] *= 4;
  }

  point = (i: number): Point => ({ x: (i % this.side) * CELL, z: Math.floor(i / this.side) * CELL });
  cell = ({ x, z }: Point): number => Math.min(this.side - 1, Math.round(z / CELL)) * this.side + Math.min(this.side - 1, Math.round(x / CELL));
  free = (i: number): boolean => this.ground[i] <= 5;
  high = (i: number): number => this.height[i];

  /** The way from a cell, to its end. */
  follow(next: Int32Array, from: number): number[] {
    const cells = [from];
    for (let i = from; next[i] >= 0; i = next[i]) cells.push(next[i]);
    return cells;
  }

  /** How much of a way runs beside what was built. */
  beside = (cells: number[]): number => cells.filter(i => this.worn[i]).length / cells.length;

  search(ends: number[], avoid: ReadonlySet<number> = new Set()): { next: Int32Array; cost: Float64Array; length: Float32Array } {
    const { side, height, ground } = this;
    // Exact numbers: rounded ones would make equal ways look better again and again.
    const cost = new Float64Array(side * side).fill(Infinity);
    const length = new Float32Array(side * side);
    const next = new Int32Array(side * side).fill(-1);
    const heap = new Heap();
    for (const end of ends) {
      cost[end] = 0;
      heap.push(0, end);
    }
    for (let item = heap.pop(); item; item = heap.pop()) {
      const [so, i] = item;
      if (so > cost[i]) continue;
      const [col, row] = [i % side, Math.floor(i / side)];
      for (const { dx, dz } of AROUND) {
        const [x, z] = [col + dx, row + dz];
        if (x < 0 || z < 0 || x >= side || z >= side) continue;
        const up = z * side + x;
        const run = Math.hypot(dx, dz) * CELL;
        const grade = (height[up] - height[i]) / run;
        if (grade < 0 || grade > STEEPEST || ground[up] === Infinity) continue;
        const total = so + run * ground[up] * (grade < 0.08 ? 4 : grade < 0.18 ? 1.7 : 1) * (avoid.has(up) ? 5 : 1);
        if (total >= cost[up]) continue;
        cost[up] = total;
        length[up] = length[i] + run;
        next[up] = i;
        heap.push(total, up);
      }
    }
    return { next, cost, length };
  }
}

/** Two lines from the top of each lift if there is good open ground, and up to two tours on foot from the village. */
export function powderLines(built: Built): PowderLine[] {
  const { terrain, network, village, lifts } = built;
  const ways = new Ways(built);
  const placeAt = (p: Point): number => network.places.findIndex(({ points }) => points.some(q => distance(p, q) < 1));
  const usable = lifts.filter(l => !network.problems.has(l.id));
  const lines: PowderLine[] = [];
  const add = (points: Point[], from: number, to: number, tour: boolean): void => {
    // Fewer points make rounder turns.
    const some = points.filter((_, i) => i % 3 === 0 || i === points.length - 1);
    if (some.length > 2 && distance(some[some.length - 1], some[some.length - 2]) < CELL * 1.5) some.splice(-2, 1);
    const plan = planSlope(terrain, some, WIDTH);
    if (plan.path.length < 3 || plan.drop < 60) return;
    lines.push({ ...plan, problem: null, id: -1 - lines.length, use: 'powder', from, to, tracks: 0, tour });
  };

  // They end where a lift starts, so everyone can go on from there.
  const ends = new Map<number, Point>();
  for (const { bottom } of usable) if (!ends.has(ways.cell(bottom))) ends.set(ways.cell(bottom), bottom);
  const used = new Set<number>();
  for (let round = 0; round < 2 && ends.size > 0; round++) {
    const { next, cost } = ways.search([...ends.keys()], used);
    for (const { top } of usable) {
      const from = placeAt(top);
      const middle = ways.cell(top);
      const starts = [middle, ...AROUND.map(({ dx, dz }) => middle + dx + dz * ways.side)].filter(i => i >= 0 && cost[i] < Infinity && ways.high(i) <= terrain.height(top.x, top.z) + 3);
      const start = starts.sort((a, b) => cost[a] - cost[b])[0];
      if (start === undefined) continue;
      const cells = ways.follow(next, start);
      const end = ends.get(cells[cells.length - 1])!;
      const to = placeAt(end);
      const length = cells.length * CELL;
      if (to === from || length < LENGTH.least || length > LENGTH.most || ways.beside(cells) > 0.5) continue;
      if (cells.filter(i => used.has(i)).length > cells.length * 0.6) continue;
      for (const i of cells) used.add(i);
      add([top, ...cells.slice(1, -1).map(ways.point), end], from, to, false);
    }
  }

  // Tours: from the village on foot to a high, open place, and back down.
  const home = ways.cell(village);
  const { next, length, cost } = ways.search([home]);
  // High up, and through open snow more than through forest.
  const worth = (i: number) => ways.high(i) - ways.high(home) - cost[i] / 120;
  const walked = new Set<number>();
  for (let round = 0; round < 2; round++) {
    let best = -1;
    let most = 60;
    for (let i = 0; i < length.length; i++) {
      if (cost[i] === Infinity || length[i] < TOUR.length[0] || length[i] > TOUR.length[1] || !ways.free(i)) continue;
      const cells = worth(i) > most ? ways.follow(next, i) : null;
      if (!cells || ways.beside(cells) > 0.4 || cells.filter(c => walked.has(c)).length > cells.length * 0.5) continue;
      [best, most] = [i, worth(i)];
    }
    if (best < 0) break;
    const cells = ways.follow(next, best);
    for (const i of cells) walked.add(i);
    add([...cells.slice(0, -1).map(ways.point), village], network.village, network.village, true);
  }
  return lines;
}

/** The way loose snow slides from a spot: always where it is steepest. */
export function slideFrom(terrain: Terrain, from: Point, most = 320): Point[] {
  const path = [from];
  for (let gone = 0; gone < most; gone += 12) {
    const { x, z } = path[path.length - 1];
    const [fx, fz] = [terrain.height(x - 15, z) - terrain.height(x + 15, z), terrain.height(x, z - 15) - terrain.height(x, z + 15)];
    const steep = Math.hypot(fx, fz);
    if (steep / 30 < 0.12) break;
    const p = { x: x + (fx / steep) * 12, z: z + (fz / steep) * 12 };
    if (!terrain.inside(p)) break;
    path.push(p);
  }
  return path;
}

/** The steepest part of a slope, a bit to its side. */
export function above(terrain: Terrain, slope: Slope): Point {
  let best = slope.path[0];
  let most = 0;
  for (const p of slope.path.slice(0, Math.ceil(slope.path.length * 0.7))) {
    const grade = terrain.grade(p.x, p.z);
    if (grade > most) [best, most] = [p, grade];
  }
  const [x, z] = [best.x + (terrain.height(best.x + 20, best.z) - terrain.height(best.x - 20, best.z)), best.z + (terrain.height(best.x, best.z + 20) - terrain.height(best.x, best.z - 20))];
  const run = Math.hypot(x - best.x, z - best.z) || 1;
  const reach = slope.width / 2 + 45;
  const p = { x: best.x + ((x - best.x) / run) * reach, z: best.z + ((z - best.z) / run) * reach };
  return closest(slope.path, p).away > slope.width / 2 && terrain.inside(p) ? p : best;
}
