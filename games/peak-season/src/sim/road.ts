import { type PathPoint, smoothPath } from './slope';
import type { Point, Terrain } from './terrain';

const GAP = 56;
/** Roads avoid anything much steeper than this. */
const EASY = 0.07;
const known = new WeakMap<Terrain, { village: Point; path: PathPoint[] }>();

/** The gentlest way from the village to the edge of the map. */
export function findRoad(terrain: Terrain, village: Point): PathPoint[] {
  const found = known.get(terrain);
  if (found && found.village.x === village.x && found.village.z === village.z) return found.path;
  const path = wayOut(terrain, village);
  known.set(terrain, { village, path });
  return path;
}

/** The gentlest way from a place to the edge of the map. `extra` makes places less attractive; 0 is normal ground, below 0 is better. */
export function wayOut(terrain: Terrain, village: Point, extra: (p: Point) => number = () => 0): PathPoint[] {
  const side = Math.floor(terrain.size / GAP) + 1;
  const height = (i: number) => terrain.height((i % side) * GAP, Math.floor(i / side) * GAP);
  const cost = new Float64Array(side * side).fill(Infinity);
  const from = new Int32Array(side * side).fill(-1);
  const start = Math.round(village.z / GAP) * side + Math.round(village.x / GAP);
  cost[start] = 0;
  // A sorted list of candidates: the cheapest is always at the front of the heap.
  const heap: [number, number][] = [[0, start]];
  const push = (entry: [number, number]) => {
    let i = heap.push(entry) - 1;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (heap[up][0] <= heap[i][0]) break;
      [heap[up], heap[i]] = [heap[i], heap[up]];
      i = up;
    }
  };
  const pop = (): [number, number] => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      for (let i = 0; ; ) {
        let low = i;
        for (const k of [2 * i + 1, 2 * i + 2]) if (k < heap.length && heap[k][0] < heap[low][0]) low = k;
        if (low === i) break;
        [heap[low], heap[i]] = [heap[i], heap[low]];
        i = low;
      }
    }
    return top;
  };
  let end = start;
  while (heap.length > 0) {
    const [so, i] = pop();
    if (so > cost[i]) continue;
    const [col, row] = [i % side, Math.floor(i / side)];
    if (col === 0 || row === 0 || col === side - 1 || row === side - 1) {
      end = i;
      break;
    }
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dz === 0) continue;
        const next = i + dz * side + dx;
        const run = Math.hypot(dx, dz) * GAP;
        const total = so + run * (1 + (Math.abs(height(next) - height(i)) / run / EASY) ** 2 + extra({ x: (next % side) * GAP, z: Math.floor(next / side) * GAP }));
        if (total >= cost[next]) continue;
        cost[next] = total;
        from[next] = i;
        push([total, next]);
      }
    }
  }
  const points: Point[] = [];
  for (let i = end; i >= 0; i = from[i]) points.push({ x: (i % side) * GAP, z: Math.floor(i / side) * GAP });
  points.reverse();
  points[0] = village;
  // Every third point is enough for a road with soft bends.
  return smoothPath(points.filter((_, i) => i === 0 || i === points.length - 1 || (i % 3 === 0 && i < points.length - 2)));
}
