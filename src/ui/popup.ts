import type { Point } from '../sim/types';

const GAP = 12;
/** Keeps the tail off the rounded corners. */
const TAIL_INSET = 20;

export interface Area {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Placement {
  x: number;
  y: number;
  side: 'above' | 'below';
  /** Tail position from the popup's left edge. */
  tail: number;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/**
 * Puts a speech bubble by a tile, inside `area`. `top` and `bottom` are the
 * points on screen it may point at from above and from below.
 */
export function placePopup(top: Point, bottom: Point, size: { width: number; height: number }, area: Area): Placement {
  const above = top.y - GAP - size.height;
  const below = bottom.y + GAP;
  const side = above >= area.top || below + size.height > area.bottom ? 'above' : 'below';
  const x = clamp(top.x - size.width / 2, area.left, area.right - size.width);
  return {
    x,
    y: clamp(side === 'above' ? above : below, area.top, area.bottom - size.height),
    side,
    tail: clamp(top.x - x, TAIL_INSET, size.width - TAIL_INSET),
  };
}
