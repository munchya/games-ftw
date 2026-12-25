import { Box3, type Camera, Plane, Raycaster, Vector2, Vector3 } from 'three';
import { COLS, ROWS } from '../data/map';
import type { Point } from '../sim/types';

const CLICK_PIXELS = 5;
const TOWER_HALF_WIDTH = 0.4;
const TOWER_HEIGHT = 1;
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

/** Like tileAt, but a click on any part of a tower picks that tower's tile. */
export function pickTile(ndcX: number, ndcY: number, camera: Camera, towers: readonly Point[]): Point | null {
  raycaster.setFromCamera(new Vector2(ndcX, ndcY), camera);
  let nearest: Point | null = null;
  let nearestDistance = Infinity;
  for (const { x, y } of towers) {
    const box = new Box3(
      new Vector3(x - TOWER_HALF_WIDTH, 0, y - TOWER_HALF_WIDTH),
      new Vector3(x + TOWER_HALF_WIDTH, TOWER_HEIGHT, y + TOWER_HALF_WIDTH),
    );
    const hit = raycaster.ray.intersectBox(box, new Vector3());
    const distance = hit ? hit.distanceTo(raycaster.ray.origin) : Infinity;
    if (distance < nearestDistance) {
      nearest = { x, y };
      nearestDistance = distance;
    }
  }
  return nearest ?? tileAt(ndcX, ndcY, camera);
}

/** Tells clicks from camera drags, including drags that end where they began. */
export class ClickTracker {
  private start: Point | null = null;

  down(at: Point): void {
    this.start = at;
  }

  move(at: Point): void {
    if (this.start && Math.hypot(at.x - this.start.x, at.y - this.start.y) > CLICK_PIXELS) this.start = null;
  }

  /** Whether the press that just ended was a click. */
  up(at: Point): boolean {
    this.move(at);
    const clicked = this.start !== null;
    this.start = null;
    return clicked;
  }
}
