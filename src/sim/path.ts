import { COLS, ROWS, WAYPOINTS } from '../data/map';
import type { Point } from './types';

const length = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);

export const PATH_LENGTH = WAYPOINTS.slice(1).reduce((sum, p, i) => sum + length(WAYPOINTS[i], p), 0);

/** Point after walking `distance` tiles along the path, held at both ends. */
export function positionAt(distance: number): Point {
  let left = Math.max(0, distance);
  for (let i = 1; i < WAYPOINTS.length; i++) {
    const a = WAYPOINTS[i - 1];
    const b = WAYPOINTS[i];
    const segment = length(a, b);
    if (left <= segment) {
      const t = left / segment;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    left -= segment;
  }
  return { ...WAYPOINTS[WAYPOINTS.length - 1] };
}

const pathTiles = new Set<string>();
for (let d = 0; d <= PATH_LENGTH; d++) {
  const p = positionAt(d);
  pathTiles.add(`${p.x},${p.y}`);
}

export function isPathTile(x: number, y: number): boolean {
  return pathTiles.has(`${x},${y}`);
}

export function isBuildable(x: number, y: number): boolean {
  return (
    Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < COLS && y >= 0 && y < ROWS && !isPathTile(x, y)
  );
}
