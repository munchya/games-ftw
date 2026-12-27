import { expect, test } from 'vitest';
import { COLS, MAP_IDS, MAPS, ROWS } from '../src/data/maps';
import { ROUTE_NAMES, trackOf } from '../src/sim/path';
import type { MapId } from '../src/sim/types';

/** The maps: # trail, H heat, W board, S sugar, F frost, ~ too wet. */
const DRAWN: Record<MapId, string[]> = {
  kitchen: [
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
  ],
  picnic: [
    '....................',
    '....................',
    '#####...#####.......',
    '....#...#...#WW.....',
    '....#...#...#WW...##',
    '....#####...#.....#.',
    '......SS..######HH#.',
    '......SS~~#....#HH#.',
    '..#####.~~#....#..#.',
    '..#...#...#....####.',
    '..#...#####.........',
    '..#.................',
  ],
  fridge: [
    '...#................',
    '...#................',
    '...#.......#####....',
    '...#####...#...#....',
    '.......#...#FFF#....',
    '.......#...#FFF#....',
    '...#####...#...#....',
    '...#~~.#WW.#...#....',
    '...#~~.#WW.#...#####',
    '####...#...#........',
    '.......#####........',
    '....................',
  ],
};

test.each(MAP_IDS)('%s matches its design tile by tile', id => {
  const track = trackOf(id);
  const letters = { stove: 'H', board: 'W', water: '~', sugar: 'S', frost: 'F' };
  const drawn = DRAWN[id].map((row, y) =>
    [...row].map((_, x) => (track.isPathTile(x, y) ? '#' : letters[track.zoneAt(x, y)?.zone as 'board'] ?? '.')).join(''),
  );
  expect(drawn).toEqual(DRAWN[id]);
});

test.each(MAP_IDS)('on %s both trails start off the grid, run straight and share the way to the cake', id => {
  const track = trackOf(id);
  const { shared, cake, zones } = MAPS[id];
  for (const route of ROUTE_NAMES) {
    const points = track.routes[route];
    const [start] = points;
    expect(start.x === -1 || start.y === -1 || start.y === ROWS).toBe(true);
    points.slice(1).forEach((p, i) => expect(p.x === points[i].x || p.y === points[i].y).toBe(true));
    expect(track.positionAt(999, route)).toEqual(shared.at(-1));
  }
  for (const left of [0, 5, track.sharedLength]) {
    expect(track.positionAt(track.pathLength('top') - left, 'top')).toEqual(track.positionAt(track.pathLength('bottom') - left, 'bottom'));
  }
  const before = track.sharedLength + 1;
  expect(track.positionAt(track.pathLength('top') - before, 'top')).not.toEqual(track.positionAt(track.pathLength('bottom') - before, 'bottom'));
  // The cake sits right behind the end of the trail, off the grid.
  expect(cake).toEqual({ x: COLS + 1.3, y: shared.at(-1)!.y });
  for (const { from, to } of zones) {
    for (let x = from.x; x <= to.x; x++) for (let y = from.y; y <= to.y; y++) expect(track.isPathTile(x, y)).toBe(false);
  }
});

const { canBuild, isBuildable } = {
  canBuild: trackOf('kitchen').canBuild.bind(trackOf('kitchen')),
  isBuildable: trackOf('kitchen').isBuildable.bind(trackOf('kitchen')),
};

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
