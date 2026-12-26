import { expect, test } from 'vitest';
import { along, planSlope } from '../src/sim/slope';
import { made, ramp } from './helpers';

const down = [{ x: 2000, z: 2000 }, { x: 2000, z: 3000 }];

test.each([
  [0.1, 'green'],
  [0.2, 'blue'],
  [0.3, 'red'],
  [0.5, 'black'],
])('a steepness of %s is %s', (grade, color) => {
  const plan = planSlope(ramp(grade), down);
  expect(plan).toMatchObject({ color, problem: null });
  expect(plan.length).toBeCloseTo(1000, 0);
  expect(plan.drop).toBeCloseTo(1000 * grade, 0);
});

test('one steep part decides the color, and going around makes it easier', () => {
  const step = made((_x, z) => 1000 + (5000 - z) * 0.1 + (z < 2400 ? 40 : z < 2600 ? (2600 - z) * 0.2 : 0));
  expect(planSlope(step, down).color).toBe('red');
  expect(planSlope(ramp(0.3), [{ x: 1000, z: 2000 }, { x: 2500, z: 3000 }]).color).toBe('blue');
});

test('refuses slopes that can not work and says why', () => {
  expect(planSlope(ramp(0.2), [...down].reverse()).problem).toMatch(/downhill/);
  expect(planSlope(ramp(0.7), down).problem).toMatch(/steep/);
  expect(planSlope(ramp(0.2), [down[0]]).problem).toBeTruthy();
  expect(planSlope(ramp(0.2), []).problem).toBeTruthy();
  expect(planSlope(ramp(0.2), [down[0], down[0]]).problem).toBeTruthy();
  expect(planSlope(ramp(0.2), [down[0], { x: 2000, z: 5400 }]).problem).toMatch(/off the map/);
  expect(planSlope(ramp(0.2), [down[0], { x: 2000, z: 2100 }]).problem).toMatch(/short/);
  const bump = made((_x, z) => 1000 + (5000 - z) * 0.1 + 80 * Math.exp(-(((z - 2600) / 150) ** 2)));
  expect(planSlope(bump, down).problem).toMatch(/uphill/);
});

test('clicking the same spot twice changes nothing', () => {
  expect(planSlope(ramp(0.2), [down[0], down[0], down[1], down[1]])).toEqual(planSlope(ramp(0.2), down));
});

test('passes through every clicked point', () => {
  const middle = { x: 2300, z: 2500 };
  const { path, length } = planSlope(ramp(0.2), [down[0], middle, down[1]]);
  expect(Math.min(...path.map(p => Math.hypot(p.x - middle.x, p.z - middle.z)))).toBeLessThan(12);
  expect(along(path, 0)).toEqual(down[0]);
  expect(along(path, length).z).toBeCloseTo(3000, 3);
  expect(along(path, length + 50).z).toBeCloseTo(3000, 3);
});
