import { expect, test } from 'vitest';
import { WEEK } from '../src/data/money';
import { Night, NIGHT } from '../src/sim/night';
import { Resort, STEP } from '../src/sim/resort';
import { ramp } from './helpers';

const village = { x: 2000, z: 3000 };
function open(): Resort {
  const resort = new Resort(ramp(0.2), village, 3);
  resort.addLift('chair', { x: 2000, z: 2900 }, { x: 2000, z: 2100 });
  resort.addSlope([{ x: 2000, z: 2100 }, { x: 2250, z: 2500 }, { x: 2030, z: 2900 }]);
  return resort;
}
/** Plays until the first night begins. */
function dusk(resort: Resort): Night {
  const night = new Night(resort);
  for (let i = 0; i < (WEEK * (NIGHT.every + 1)) / STEP && !night.active; i++) if (!night.step(STEP)) resort.step();
  return night;
}

test('a night comes every few weeks, and the resort waits for it to pass', () => {
  const resort = open();
  const night = dusk(resort);
  expect(resort.business.weeks).toBe(NIGHT.every);
  const { time } = resort;
  const { money } = resort.business;
  let steps = 0;
  let darkest = 0;
  while (night.step(STEP)) {
    steps++;
    darkest = Math.max(darkest, night.dark);
  }
  expect(steps * STEP).toBeCloseTo(NIGHT.seconds, 0);
  expect(darkest).toBe(1);
  expect(night.dark).toBe(0);
  expect([resort.time, resort.business.money]).toEqual([time, money]);
});

test('the groomer drives up the slope and leaves fresh snow behind', () => {
  const resort = open();
  const night = dusk(resort);
  const [slope] = resort.slopes;
  for (let i = 0; i < 6 / STEP; i++) night.step(STEP);
  const [groomer] = night.groomers;
  expect(groomer.at).toBeLessThan(slope.length);
  // Smooth behind it, still worn in front.
  expect(slope.wear.at(-1)).toBe(0);
  expect(slope.wear[Math.floor(groomer.at / 25) - 2]).toBeGreaterThan(0.2);
  while (night.step(STEP));
  expect(slope.worn).toBe(0);
});

test('garages bring more groomers, and removing a slope at night is fine', () => {
  const resort = open();
  let built = false;
  for (let k = 0; k < 40 && !built; k++) built = !resort.addBuilding('groomer', { x: 1700 + k * 20, z: 3150 }).problem;
  expect(built).toBe(true);
  const night = dusk(resort);
  for (let i = 0; i < 5 / STEP; i++) night.step(STEP);
  expect(night.groomers).toHaveLength(3);
  expect(new Set(night.groomers.map(g => g.side)).size).toBe(3);
  resort.remove(resort.slopes[0].id);
  expect(night.groomers).toHaveLength(0);
});
