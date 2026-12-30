import { expect, test } from 'vitest';
import { Resort } from '../src/sim/resort';
import { TRAIL } from '../src/data/trail';
import { closesLoop, fitLift, snap, stationAt } from '../src/ui/snap';
import { hitGround } from '../src/view/picking';
import { ramp } from './helpers';

const resort = new Resort(ramp(0.2), { x: 2000, z: 3000 });
resort.addLift('chair', { x: 2000, z: 2900 }, { x: 2000, z: 1900 });
resort.addSlope([{ x: 2000, z: 1900 }, { x: 2600, z: 2500 }, { x: 2100, z: 2950 }]);

test('a click near a station lands exactly on it, even beside a slope', () => {
  expect(snap(resort, { x: 2030, z: 1880 })).toEqual({ at: { x: 2000, z: 1900 }, to: 'Lift 1' });
});

test('a lift can’t stand on another one, run along it or end under it, but it can cross', () => {
  const plan = (...[ax, az, bx, bz]: number[]) => resort.planLift('chair', { x: ax, z: az }, { x: bx, z: bz }).problem;
  expect(plan(2000, 2900, 2000, 1900)).toMatch(/station of Lift 1/);
  expect(plan(2020, 2890, 2015, 1910)).toMatch(/station of Lift 1/);
  expect(plan(2010, 2700, 2300, 2000)).toMatch(/Lift 1 is here/);
  expect(plan(2000, 3100, 2000, 2000)).toMatch(/Lift 1/);
  expect(plan(1970, 2850, 2030, 1960)).toMatch(/along Lift 1/);
  expect(plan(2055, 2900, 2055, 1900)).toBeNull();
  expect(plan(1700, 2700, 2300, 2100)).toBeNull();
});

test('a new station lands beside the old one, and guests can change between them', () => {
  const { at, to } = stationAt(resort, { x: 2005, z: 1905 });
  expect(to).toBe('Lift 1');
  expect(Math.hypot(at.x - 2000, at.z - 1900)).toBeCloseTo(54);
  // Even when both clicks hit the same stations, the second lift gets a line of its own.
  const twin = fitLift(resort, 'chair', { x: 2000, z: 2900 }, { x: 2000, z: 1900 });
  expect(twin.plan.problem).toBeNull();
  const both = new Resort(ramp(0.2), { x: 2000, z: 3000 });
  both.addLift('chair', { x: 2000, z: 2900 }, { x: 2000, z: 1900 });
  const next = fitLift(both, 'chair', { x: 2000, z: 1900 }, { x: 2000, z: 1200 });
  expect(both.addLift('chair', next.a.at, next.b.at).problem).toBeNull();
  both.addSlope([{ x: 2000, z: 1200 }, { x: 2600, z: 2000 }, { x: 2100, z: 2950 }]);
  expect(both.network.problems.get(both.lifts[1].id)).toBeUndefined();
});

test('where a lift would fit, the player reads what is really missing', () => {
  const poor = new Resort(ramp(0.2), { x: 2000, z: 3000 });
  poor.addLift('chair', { x: 2000, z: 2900 }, { x: 2000, z: 1900 });
  poor.business.money = 0;
  expect(fitLift(poor, 'chair', { x: 2000, z: 2900 }, { x: 2005, z: 1910 }).plan.problem).toBe('Not enough money');
});

test('a click near a slope lands on it', () => {
  const { at, to } = snap(resort, { x: 2630, z: 2510 });
  expect(to).toBe('Slope 1');
  expect(Math.hypot(at.x - 2600, at.z - 2500)).toBeLessThan(35);
});

test('inside the village circle it connects without moving, and open ground stays free', () => {
  expect(snap(resort, { x: 1850, z: 3000 })).toEqual({ at: { x: 1850, z: 3000 }, to: 'the village' });
  expect(snap(resort, { x: 500, z: 500 })).toEqual({ at: { x: 500, z: 500 }, to: null });
});

test('a line of sight finds the ground, or nothing', () => {
  const terrain = ramp(0.2);
  const hit = hitGround(terrain, { x: 2500, y: 4000, z: 2500 }, { x: 0, y: -1, z: 0 })!;
  expect(hit.x).toBe(2500);
  expect(hit.z).toBe(2500);
  const slanted = hitGround(terrain, { x: 2500, y: 3000, z: 4500 }, { x: 0, y: -Math.SQRT1_2, z: -Math.SQRT1_2 })!;
  expect(terrain.height(slanted.x, slanted.z)).toBeCloseTo(3000 - (4500 - slanted.z), 0);
  expect(hitGround(terrain, { x: 2500, y: 4000, z: 2500 }, { x: 0, y: 1, z: 0 })).toBeNull();
});

test('a click on the start closes a loop, once it is one', () => {
  const points = [{ x: 0, z: 0 }, { x: 500, z: 0 }, { x: 500, z: 500 }];
  expect(closesLoop(points, { x: 30, z: 40 })).toBe(true);
  expect(closesLoop(points.slice(0, 2), { x: 0, z: 0 })).toBe(false);
  expect(closesLoop(points, { x: 0, z: TRAIL.closes + 1 })).toBe(false);
  expect(closesLoop([], { x: 0, z: 0 })).toBe(false);
});
