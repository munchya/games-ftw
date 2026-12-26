import type { Point, Route, Zone } from '../sim/types';

export const COLS = 20;
export const ROWS = 12;

/** From where the trails merge to just past the cake's edge. */
export const SHARED: Point[] = [
  { x: 10, y: 6 },
  { x: 13, y: 6 },
  { x: 13, y: 2 },
  { x: 17, y: 2 },
  { x: 17, y: 9 },
  { x: 20, y: 9 },
];

/** Corners of the syrup trails; they start and end just off the grid. */
export const ROUTES: Record<Route, Point[]> = {
  top: [{ x: -1, y: 1 }, { x: 6, y: 1 }, { x: 6, y: 4 }, { x: 10, y: 4 }, ...SHARED],
  bottom: [
    { x: -1, y: 10 },
    { x: 3, y: 10 },
    { x: 3, y: 7 },
    { x: 7, y: 7 },
    { x: 7, y: 9 },
    { x: 10, y: 9 },
    ...SHARED,
  ],
};

/** Where the cake sits on the counter. */
export const CAKE: Point = { x: 21.3, y: 9 };

/** Zones as rectangles of whole tiles, both corners included. */
export const ZONES: { zone: Zone; from: Point; to: Point }[] = [
  { zone: 'board', from: { x: 11, y: 4 }, to: { x: 12, y: 5 } },
  { zone: 'stove', from: { x: 14, y: 3 }, to: { x: 16, y: 5 } },
  { zone: 'water', from: { x: 4, y: 8 }, to: { x: 6, y: 9 } },
];

export const BOARD_RANGE = 1.2;
export const STOVE_DAMAGE = 1.25;
