import { expect, test } from 'vitest';
import { placePopup } from '../src/ui/popup';

const area = { left: 10, top: 90, right: 990, bottom: 640 };
const size = { width: 300, height: 200 };
const place = (x: number, y: number) => placePopup({ x, y }, { x, y: y + 40 }, size, area);

test('sits centered above its tile, with the tail on the tile', () => {
  expect(place(500, 400)).toEqual({ x: 350, y: 188, side: 'above', tail: 150 });
});

test('goes below when there is no room above', () => {
  expect(place(500, 200)).toEqual({ x: 350, y: 252, side: 'below', tail: 150 });
});

test('stays on screen at the sides while the tail keeps pointing at the tile', () => {
  expect(place(60, 400)).toMatchObject({ x: 10, tail: 50 });
  expect(place(960, 400)).toMatchObject({ x: 690, tail: 270 });
});

test('the tail never leaves the rounded edge', () => {
  expect(place(0, 400).tail).toBe(20);
  expect(place(1000, 400).tail).toBe(280);
});

test('stays on screen even when it fits neither above nor below', () => {
  const { y } = placePopup({ x: 500, y: 250 }, { x: 500, y: 290 }, size, { ...area, bottom: 400 });
  expect(y).toBeGreaterThanOrEqual(90);
  expect(y + size.height).toBeLessThanOrEqual(400);
});
