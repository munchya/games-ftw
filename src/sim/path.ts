import { COLS, ROUTES, ROWS, SHARED, ZONES } from '../data/map';
import type { Point, Route, TowerKind, Zone } from './types';

export const ROUTE_NAMES: Route[] = ['top', 'bottom'];

const length = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
const measure = (points: Point[]) => points.slice(1).reduce((sum, p, i) => sum + length(points[i], p), 0);
const LENGTHS: Record<Route, number> = { top: measure(ROUTES.top), bottom: measure(ROUTES.bottom) };

export function pathLength(route: Route): number {
  return LENGTHS[route];
}

/** Length of the stretch both trails share, up to the cake. */
export const SHARED_LENGTH = measure(SHARED);

/** Point after walking `distance` tiles along a trail, held at both ends. */
export function positionAt(distance: number, route: Route): Point {
  const points = ROUTES[route];
  let left = Math.max(0, distance);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const segment = length(a, b);
    if (left <= segment) {
      const t = left / segment;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    left -= segment;
  }
  return { ...points[points.length - 1] };
}

const pathTiles = new Set<string>();
for (const route of ROUTE_NAMES) {
  for (let d = 0; d <= LENGTHS[route]; d++) {
    const p = positionAt(d, route);
    pathTiles.add(`${p.x},${p.y}`);
  }
}

export function isPathTile(x: number, y: number): boolean {
  return pathTiles.has(`${x},${y}`);
}

export function zoneAt(x: number, y: number): Zone | null {
  return ZONES.find(({ from, to }) => x >= from.x && x <= to.x && y >= from.y && y <= to.y)?.zone ?? null;
}

/** Whether some tower could stand here. */
export function isBuildable(x: number, y: number): boolean {
  return (
    Number.isInteger(x) &&
    Number.isInteger(y) &&
    x >= 0 &&
    x < COLS &&
    y >= 0 &&
    y < ROWS &&
    !isPathTile(x, y) &&
    zoneAt(x, y) !== 'water'
  );
}

/** Whether this kind of tower could stand here: ice melts on the stove. */
export function canBuild(kind: TowerKind, x: number, y: number): boolean {
  return isBuildable(x, y) && !(kind === 'frost' && zoneAt(x, y) === 'stove');
}
