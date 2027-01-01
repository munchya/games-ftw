import { expect, test } from 'vitest';
import { nearestRun, Roam } from '../src/sim/roam';
import { smoothPath } from '../src/sim/slope';
import { ramp } from './helpers';

const run = (id: number, x: number, closed = 0) => {
  const path = smoothPath([{ x, z: 1000 }, { x, z: 2000 }]);
  return { id, path, length: path[path.length - 1].at, width: 40, closed };
};
const slopes = [run(1, 1000), run(2, 1300), run(3, 1600, 2)];
const ski = (roam: Roam, x: number, z: number, seconds: number, speed = 10) => {
  let found = null;
  for (let t = 0; t < seconds; t += 0.1) found ??= roam.step(slopes, 1, { x, z, speed }, 0.1);
  return found?.id ?? null;
};

test('changes to another slope after a moment on it', () => {
  expect(ski(new Roam(), 1300, 1300, 0.5)).toBeNull();
  expect(ski(new Roam(), 1300, 1300, 1.5)).toBe(2);
});
test('stays with the old slope on it, between slopes, and while standing', () => {
  expect(ski(new Roam(), 1000, 1300, 3)).toBeNull();
  expect(ski(new Roam(), 1150, 1300, 3)).toBeNull();
  expect(ski(new Roam(), 1300, 1300, 3, 0.5)).toBeNull();
});
test('does not begin a slope at its very end, or a closed one', () => {
  expect(ski(new Roam(), 1300, 1950, 3)).toBeNull();
  expect(ski(new Roam(), 1600, 1300, 3)).toBeNull();
});
test('the way back to a slope leads downhill', () => {
  const found = nearestRun(slopes, { x: 1200, z: 1300 }, ramp(0.2))!;
  expect(found.slope.id).toBe(2);
  expect(found.at.z).toBeGreaterThan(1300);
  expect(found.away).toBeLessThan(130);
  expect(nearestRun([slopes[2]], { x: 1200, z: 1300 }, ramp(0.2))).toBeNull();
});
