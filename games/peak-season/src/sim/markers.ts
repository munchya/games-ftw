import { closest } from './network';
import type { SlopeState } from './resort';
import { along } from './slope';
import type { Point } from './terrain';

type Marked = Pick<SlopeState, 'id' | 'path' | 'length' | 'width' | 'use'>;

/** Meters outside the slope that everything beside it keeps while there is a race on it. */
export const RACE_ROOM = 2;
/** Meters from the wandering edge of the snow in to the poles. */
const INSIDE = 3;
/** How far the edge wanders at most, in meters. */
const WANDER = 5.1;

/** Meters to the side of the middle where the snow ends. The edges wander a little, as they do between real trees. */
export function edgeOf({ id, width, use }: Marked, at: number, side: number): number {
  return side * (width / 2 + 3 + (Math.sin(at / 83 + id * side) * 3.5 + Math.sin(at / 31 + id * 2 * side) * 1.6) * (use === 'sledge' ? 0.2 : 1));
}

/**
 * Whether something beside a slope would not stand in the middle of another one, or of the same one: in a tight bend the
 * inner side reaches over to the other part of the slope. `racing` is the slope with a race on it.
 */
export function standsClear(slope: Marked, slopes: readonly Marked[], p: Point, at: number, racing: number | null = null): boolean {
  return slopes.every(other => {
    const near = closest(other.path, p);
    const race = other.id === racing;
    if (other.id === slope.id && Math.abs(near.at - at) < 40) return near.away > other.width / 2 + (race ? RACE_ROOM - 1 : 3 - INSIDE - WANDER - 1);
    return near.away > other.width / 2 + (race ? RACE_ROOM : 1.5);
  });
}

/** Where the poles that mark a slope stand, `gap` meters apart. For a race they move back behind the edge. */
export function markersOf(slope: Marked, slopes: readonly Marked[], gap: number, racing: number | null = null): Point[] {
  const { path, length, width, id } = slope;
  const spots: Point[] = [];
  for (let at = 20; at < length - 20; at += gap) {
    const [p, a, b] = [along(path, at), along(path, at - 10), along(path, at + 10)];
    const run = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    for (const side of [-1, 1]) {
      const plain = Math.abs(edgeOf(slope, at, side)) - INSIDE;
      const off = side * (id === racing ? Math.max(plain, width / 2 + RACE_ROOM) : plain);
      const spot = { x: p.x + (-(b.z - a.z) / run) * off, z: p.z + ((b.x - a.x) / run) * off };
      if (standsClear(slope, slopes, spot, at, racing)) spots.push(spot);
    }
  }
  return spots;
}
