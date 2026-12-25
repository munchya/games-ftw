import type { Point } from '../sim/types';

export const COLS = 20;
export const ROWS = 12;

/** Corners of the syrup trail; it starts and ends just off the grid. */
export const WAYPOINTS: Point[] = [
  { x: -1, y: 2 },
  { x: 4, y: 2 },
  { x: 4, y: 8 },
  { x: 9, y: 8 },
  { x: 9, y: 3 },
  { x: 14, y: 3 },
  { x: 14, y: 9 },
  { x: 20, y: 9 },
];
