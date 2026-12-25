import { type Camera, Plane, Raycaster, Vector2, Vector3 } from 'three';
import { COLS, ROWS } from '../data/map';
import type { Point } from '../sim/types';

const CLICK_PIXELS = 5;
const counterTop = new Plane(new Vector3(0, 1, 0), 0);
const raycaster = new Raycaster();

/** The tile under a pointer given in normalized device coordinates (-1 to 1). */
export function tileAt(ndcX: number, ndcY: number, camera: Camera): Point | null {
  raycaster.setFromCamera(new Vector2(ndcX, ndcY), camera);
  const hit = raycaster.ray.intersectPlane(counterTop, new Vector3());
  if (!hit) return null;
  // Adding 0 turns -0 into 0.
  const x = Math.round(hit.x) + 0;
  const y = Math.round(hit.z) + 0;
  return x >= 0 && x < COLS && y >= 0 && y < ROWS ? { x, y } : null;
}

/** Tells a click from a camera drag. */
export function isClick(down: Point, up: Point): boolean {
  return Math.hypot(up.x - down.x, up.y - down.y) <= CLICK_PIXELS;
}
