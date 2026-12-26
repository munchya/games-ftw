import { expect, test } from 'vitest';
import { KOPAONIK } from '../src/data/mountains';
import { Terrain } from '../src/sim/terrain';
import { kopaonik, ramp } from './helpers';

test('is exact at height points and flat across each drawn triangle', () => {
  const t = new Terrain(Float32Array.of(0, 10, 20, 100), 2, 10);
  expect([t.height(0, 0), t.height(10, 0), t.height(0, 10), t.height(10, 10)]).toEqual([0, 10, 20, 100]);
  expect(t.height(5, 5)).toBe(15);
  expect(t.height(2.5, 2.5)).toBe(7.5);
  expect(t.height(7.5, 7.5)).toBe(57.5);
});

test('outside the map it keeps the height of the edge', () => {
  const t = ramp(0.2);
  expect(t.height(-500, 2000)).toBe(t.height(0, 2000));
  expect(t.height(100, 9000)).toBe(t.height(100, 5000));
  expect(t.inside({ x: -1, z: 0 })).toBe(false);
});

test('measures steepness', () => {
  expect(ramp(0.3).grade(2000, 2000)).toBeCloseTo(0.3, 3);
});

test('Kopaonik has its real heights and a gentle spot for the village', () => {
  const t = kopaonik();
  expect(Math.min(...t.heights)).toBeGreaterThan(970);
  expect(Math.max(...t.heights)).toBeGreaterThan(1950);
  expect(Math.max(...t.heights)).toBeLessThan(2017);
  const { x, z } = KOPAONIK.village;
  expect(t.grade(x, z)).toBeLessThan(0.16);
});
