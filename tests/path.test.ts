import { expect, test } from 'vitest';
import { isBuildable, isPathTile, PATH_LENGTH, positionAt } from '../src/sim/path';

test('path is 38 tiles long', () => {
  expect(PATH_LENGTH).toBe(38);
});

test('positionAt follows the waypoints and stops at the end', () => {
  expect(positionAt(0)).toEqual({ x: -1, y: 2 });
  expect(positionAt(7)).toEqual({ x: 4, y: 4 });
  expect(positionAt(99)).toEqual({ x: 20, y: 9 });
});

test('path tiles cannot be built on', () => {
  expect(isPathTile(4, 5)).toBe(true);
  expect(isBuildable(4, 5)).toBe(false);
});

test('only whole tiles on the grid can be built on', () => {
  expect(isBuildable(0, 0)).toBe(true);
  expect(isBuildable(20, 0)).toBe(false);
  expect(isBuildable(-1, 0)).toBe(false);
  expect(isBuildable(0.5, 0)).toBe(false);
});
