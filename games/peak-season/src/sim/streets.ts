import { type Land, pointsOf } from './land';
import type { Layout } from './layout';
import type { PathPoint } from './slope';
import { distance, type Point } from './terrain';

/** Meters between two points on a street. */
const GAP = 20;
/** Streets of different lines meet when points on them are this close, and loose ends reach a bit further. */
const [MEET, LOOSE] = [12, 26];
/** How far people walk to the nearest street. */
const REACH = 250;

/** The same way with points at even distances, as `along` needs them. */
export function evenly(path: PathPoint[]): PathPoint[] {
  const length = path[path.length - 1].at;
  const pieces = Math.max(1, Math.round(length / 8));
  let k = 0;
  return Array.from({ length: pieces + 1 }, (_, i) => {
    const at = (length * i) / pieces;
    while (k < path.length - 2 && path[k + 1].at < at) k++;
    const [a, b] = [path[k], path[k + 1]];
    const f = Math.min(1, (at - a.at) / (b.at - a.at));
    return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, at };
  });
}

/** The real streets, for finding a way from one place to another. */
export class Streets {
  private readonly points: Point[] = [];
  private readonly links: { to: number; far: number }[][] = [];
  /** For a destination: the next point on the way there from everywhere, or -1. */
  private readonly ways = new Map<number, Int32Array>();

  constructor({ map }: Land, more: Point[][] = []) {
    const cells = new Map<string, number[]>();
    const key = (p: Point, dx = 0, dz = 0) => `${Math.floor(p.x / LOOSE) + dx},${Math.floor(p.z / LOOSE) + dz}`;
    const link = (a: number, b: number) => {
      const far = distance(this.points[a], this.points[b]);
      this.links[a].push({ to: b, far });
      this.links[b].push({ to: a, far });
    };
    for (const line of [...[map.road, ...map.main, ...map.small].map(pointsOf), ...more]) {
      const own: number[] = [];
      line.forEach((b, k) => {
        const a = line[Math.max(0, k - 1)];
        const pieces = Math.max(1, Math.ceil(distance(a, b) / GAP));
        for (let i = 1; i <= pieces; i++) {
          own.push(this.points.push({ x: a.x + ((b.x - a.x) * i) / pieces, z: a.z + ((b.z - a.z) * i) / pieces }) - 1);
          this.links.push([]);
          if (own.length > 1) link(own[own.length - 2], own[own.length - 1]);
        }
      });
      own.forEach((i, k) => {
        const p = this.points[i];
        const room = k === 0 || k === own.length - 1 ? LOOSE : MEET;
        for (const dz of [-1, 0, 1]) for (const dx of [-1, 0, 1]) for (const other of cells.get(key(p, dx, dz)) ?? []) if (distance(p, this.points[other]) <= room) link(i, other);
      });
      for (const i of own) cells.set(key(this.points[i]), [...(cells.get(key(this.points[i])) ?? []), i]);
    }
  }

  private nearest(p: Point): number {
    let [best, away] = [-1, REACH];
    this.points.forEach((q, i) => {
      const d = distance(p, q);
      if (d < away) [best, away] = [i, d];
    });
    return best;
  }

  /** The shortest ways to one point, from everywhere up to `limit` meters away. */
  private waysTo(end: number, limit: number): Int32Array {
    let next = limit === Infinity ? this.ways.get(end) : undefined;
    if (next) return next;
    next = new Int32Array(this.points.length).fill(-1);
    const far = new Float64Array(this.points.length).fill(Infinity);
    far[end] = 0;
    // Buckets by distance: each point only moves to a nearer one.
    const buckets: number[][] = [[end]];
    for (let k = 0; k < buckets.length; k++) {
      const bucket = (buckets[k] ??= []);
      for (const i of bucket) {
        if (Math.floor(far[i] / GAP) !== k) continue;
        for (const { to, far: step } of this.links[i]) {
          const total = far[i] + step;
          if (total >= far[to] - 1e-6 || total > limit) continue;
          far[to] = total;
          next[to] = i;
          (buckets[Math.floor(total / GAP)] ??= []).push(to);
        }
      }
    }
    if (limit === Infinity) this.ways.set(end, next);
    return next;
  }

  /** A way along the streets, or null if there is none that makes sense. Short ways with a `limit` are not remembered. */
  route(from: Point, to: Point, limit = Infinity): PathPoint[] | null {
    const [start, end] = [this.nearest(from), this.nearest(to)];
    if (start < 0 || end < 0 || start === end) return null;
    const next = this.waysTo(end, limit);
    if (next[start] < 0) return null;
    const path: PathPoint[] = [{ ...this.points[start], at: 0 }];
    for (let i = next[start]; i >= 0; i = next[i]) {
      const last = path[path.length - 1];
      const far = distance(last, this.points[i]);
      if (far > 0.1) path.push({ ...this.points[i], at: last.at + far });
    }
    return path.length > 1 && path[path.length - 1].at < distance(from, to) * 4 ? evenly(path) : null;
  }
}

const known = new WeakMap<Land, Streets>();
/** The streets of a place, worked out once. */
export function streetsFor(land: Land): Streets {
  let streets = known.get(land);
  if (!streets) known.set(land, (streets = new Streets(land)));
  return streets;
}

const walked = new WeakMap<Layout, Streets>();
/** The same with the streets around the square, where only people on foot go. */
export function footpathsFor(land: Land, layout: Layout): Streets {
  let streets = walked.get(layout);
  if (!streets) walked.set(layout, (streets = new Streets(land, layout.streets.map(s => s.path))));
  return streets;
}
