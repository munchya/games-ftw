import { PerspectiveCamera, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { ClickTracker } from '../../shared/clicks';
import { pickTile, tileAt } from '../src/view/picking';

function camera(x: number, y: number, z: number, aspect = 1.6): PerspectiveCamera {
  const cam = new PerspectiveCamera(45, aspect, 0.1, 200);
  cam.position.set(x, y, z);
  cam.lookAt(9.5, 0, 5.5);
  cam.updateMatrixWorld();
  return cam;
}

const views: [string, PerspectiveCamera][] = [
  ['front', camera(9.5, 16, 20)],
  ['rotated', camera(-8, 12, -4)],
  ['close and narrow', camera(12, 9, 14, 0.7)],
];

test.each(views)('tileAt finds the tile under the pointer: %s', (_name, cam) => {
  for (const tile of [{ x: 0, y: 0 }, { x: 10, y: 6 }, { x: 19, y: 11 }]) {
    const ndc = new Vector3(tile.x + 0.3, 0, tile.y - 0.3).project(cam);
    expect(tileAt(ndc.x, ndc.y, cam)).toEqual(tile);
  }
});

test('tileAt misses the sky and anything off the grid', () => {
  const cam = camera(9.5, 3, 25);
  expect(tileAt(0, 0.99, cam)).toBeNull();
  const off = new Vector3(-3, 0, 0).project(cam);
  expect(tileAt(off.x, off.y, cam)).toBeNull();
});

test.each(views)('clicking the top of a tower picks that tower: %s', (_name, cam) => {
  const tower = { x: 7, y: 5 };
  for (const height of [0.2, 0.6, 0.9]) {
    const ndc = new Vector3(tower.x, height, tower.y).project(cam);
    expect(pickTile(ndc.x, ndc.y, cam, [{ x: 7, y: 4 }, tower])).toEqual(tower);
  }
});

test('clicking bare counter still picks the tile', () => {
  const cam = camera(9.5, 16, 20);
  const ndc = new Vector3(2, 0, 9).project(cam);
  expect(pickTile(ndc.x, ndc.y, cam, [{ x: 7, y: 5 }])).toEqual({ x: 2, y: 9 });
});

test('a small wobble is a click', () => {
  const clicks = new ClickTracker();
  clicks.down({ x: 10, y: 10 });
  clicks.move({ x: 12, y: 10 });
  expect(clicks.up({ x: 13, y: 10 })).toBe(true);
  expect(clicks.up({ x: 13, y: 10 })).toBe(false);
});

test('a drag is not a click, even if it comes back to where it began', () => {
  const clicks = new ClickTracker();
  clicks.down({ x: 10, y: 10 });
  expect(clicks.up({ x: 16, y: 10 })).toBe(false);
  clicks.down({ x: 10, y: 10 });
  clicks.move({ x: 160, y: 10 });
  clicks.move({ x: 10, y: 10 });
  expect(clicks.up({ x: 10, y: 10 })).toBe(false);
});
