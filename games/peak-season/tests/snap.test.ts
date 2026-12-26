import { expect, test } from 'vitest';
import { Resort } from '../src/sim/resort';
import { snap } from '../src/ui/snap';
import { hitGround } from '../src/view/picking';
import { ramp } from './helpers';

const resort = new Resort(ramp(0.2), { x: 2000, z: 3000 });
resort.addLift('chair', { x: 2000, z: 2900 }, { x: 2000, z: 1900 });
resort.addSlope([{ x: 2000, z: 1900 }, { x: 2600, z: 2500 }, { x: 2100, z: 2950 }]);

test('a click near a station lands exactly on it, even beside a slope', () => {
  expect(snap(resort, { x: 2030, z: 1880 })).toEqual({ at: { x: 2000, z: 1900 }, to: 'Lift 1' });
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
