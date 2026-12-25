import { expect, test } from 'vitest';
import { canBuild, isBuildable, isPathTile, pathLength, positionAt, zoneAt } from '../src/sim/path';

/** The approved map: # trail, H stove, W board, ~ puddle. */
const MAP = [
  '....................',
  '#######.............',
  '......#......#####..',
  '......#......#HHH#..',
  '......#####WW#HHH#..',
  '..........#WW#HHH#..',
  '..........####...#..',
  '...#####..#......#..',
  '...#~~~#..#......#..',
  '...#~~~####......###',
  '####................',
  '....................',
];

test('the map matches the design tile by tile', () => {
  const zones = { stove: 'H', board: 'W', water: '~' };
  const drawn = MAP.map((row, y) =>
    [...row].map((_, x) => (isPathTile(x, y) ? '#' : zones[zoneAt(x, y)!] ?? '.')).join(''),
  );
  expect(drawn).toEqual(MAP);
});

test('both trails end at the cake and share their last 21 tiles', () => {
  expect(positionAt(0, 'top')).toEqual({ x: -1, y: 1 });
  expect(positionAt(0, 'bottom')).toEqual({ x: -1, y: 10 });
  expect(positionAt(99, 'top')).toEqual({ x: 20, y: 9 });
  expect(positionAt(99, 'bottom')).toEqual({ x: 20, y: 9 });
  expect(pathLength('top')).toBe(37);
  expect(pathLength('bottom')).toBe(40);
  for (const left of [0, 5, 10.5, 21]) {
    expect(positionAt(37 - left, 'top')).toEqual(positionAt(40 - left, 'bottom'));
  }
  expect(positionAt(37 - 22, 'top')).not.toEqual(positionAt(40 - 22, 'bottom'));
});

test('only dry, whole, free tiles on the grid can be built on', () => {
  expect(isBuildable(0, 0)).toBe(true);
  expect(isBuildable(11, 4)).toBe(true);
  expect(isBuildable(15, 4)).toBe(true);
  expect(isBuildable(5, 8)).toBe(false);
  expect(isBuildable(6, 3)).toBe(false);
  expect(isBuildable(20, 0)).toBe(false);
  expect(isBuildable(-1, 0)).toBe(false);
  expect(isBuildable(0.5, 0)).toBe(false);
});

test('ice melts on the stove', () => {
  expect(canBuild('frost', 15, 4)).toBe(false);
  expect(canBuild('frost', 11, 4)).toBe(true);
  expect(canBuild('arrow', 15, 4)).toBe(true);
});
