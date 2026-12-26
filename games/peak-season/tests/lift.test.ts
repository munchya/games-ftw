import { expect, test } from 'vitest';
import { cableTowers, planLift } from '../src/sim/lift';
import { kopaonik, made, ramp } from './helpers';

const low = { x: 2000, z: 3000 };
const high = { x: 2000, z: 2000 };

test('the lower end becomes the bottom, whichever is clicked first', () => {
  for (const plan of [planLift(ramp(0.2), 'chair', low, high), planLift(ramp(0.2), 'chair', high, low)]) {
    expect(plan).toMatchObject({ bottom: low, top: high, length: 1000, problem: null });
    expect(plan.rise).toBeCloseTo(200, 1);
  }
});

test('refuses lifts that can not work and says why', () => {
  const plan = (grade: number, type: 'button' | 'chair', to: { x: number; z: number }) => planLift(ramp(grade), type, low, to).problem;
  expect(plan(0.2, 'chair', { x: 2000, z: 2900 })).toMatch(/short/);
  expect(plan(0.2, 'button', { x: 2000, z: 1500 })).toMatch(/long/);
  expect(plan(0.01, 'chair', high)).toMatch(/flat/);
  expect(plan(0.5, 'button', high)).toMatch(/steep/);
  expect(plan(0.5, 'chair', high)).toBeNull();
  expect(plan(0.2, 'chair', { x: 2000, z: -100 })).toMatch(/off the map/);
  expect(plan(0.2, 'chair', low)).toMatch(/short/);
});

test('the cable clears a hill in the way', () => {
  const hill = made((x, z) => 1000 + (5000 - z) * 0.2 + 60 * Math.exp(-(((z - 2500) / 150) ** 2)) + x * 0);
  for (const [terrain, a, b] of [
    [hill, low, high],
    [kopaonik(), { x: 2003, z: 3005 }, { x: 3200, z: 3200 }],
  ] as const) {
    const plan = planLift(terrain, 'chair', a, b);
    const towers = cableTowers(terrain, plan);
    expect(towers.length).toBeGreaterThan(3);
    for (let i = 1; i < towers.length; i++) {
      for (let f = 0; f <= 1; f += 0.1) {
        const [p, q] = [towers[i - 1], towers[i]];
        const at = (k: 'x' | 'y' | 'z') => p[k] + (q[k] - p[k]) * f;
        expect(at('y') - terrain.height(at('x'), at('z'))).toBeGreaterThan(5);
      }
    }
  }
});
