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
  for (let i = 0; i < (WEEK * (NIGHT.every + 1) + NIGHT.closing) / STEP && !night.active; i++) if (!night.step(STEP)) resort.step();
  return night;
}

test('first the lifts stop, then everyone gets home, and only then the groomers go out', () => {
  const resort = open();
  const night = new Night(resort);
  while (!night.closing) if (!night.step(STEP)) resort.step();
  const before = resort.guests.length;
  expect(before).toBeGreaterThan(20);
  const [lift] = resort.lifts;
  const { carried } = lift;
  const [slope] = resort.slopes;
  let skied = false;
  let steps = 0;
  while (night.closing) {
    expect(night.groomers).toHaveLength(0);
    skied ||= slope.skiers > 0;
    steps++;
    if (!night.step(STEP)) resort.step();
  }
  expect(skied).toBe(true);
  // Nobody new got on, everyone is down, and nobody had to be fetched.
  expect(lift.carried).toBe(carried);
  expect(resort.guests).toHaveLength(0);
  expect(steps * STEP).toBeLessThan(NIGHT.lastCall + NIGHT.closing - 1);
  const { clock } = lift;
  expect(night.groomers.length).toBeGreaterThan(0);
  while (night.step(STEP));
  expect(lift.clock).toBe(clock);
  // In the morning they come out again.
  for (let i = 0; i < 45 / STEP; i++) resort.step();
  expect(resort.guests.length).toBeGreaterThan(before * 0.6);
});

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

test('nobody races at night, and the evening waits until a race is over', () => {
  const resort = open();
  const night = new Night(resort);
  expect(night.day).toBe(true);
  night.held = true;
  // Far longer than until the first night.
  for (let i = 0; i < (WEEK * (NIGHT.every + 1)) / STEP; i++) {
    if (!night.step(STEP)) resort.step();
    if (!night.day || night.groomers.length > 0) throw new Error('It got dark during a race');
  }
  // Time and money stand still, but guests go on skiing.
  const { weeks, elapsed, money } = resort.business;
  const { time } = resort;
  expect(weeks).toBe(NIGHT.every - 1);
  expect(night.step(STEP)).toBe(true);
  expect(resort.time).toBeGreaterThan(time);
  expect(resort.business).toMatchObject({ weeks, elapsed, money });
  expect(resort.guests.length).toBeGreaterThan(0);
  night.held = false;
  while (!night.closing) if (!night.step(STEP)) resort.step();
  expect(night.day).toBe(false);
  while (!night.active) if (!night.step(STEP)) resort.step();
  expect(night.day).toBe(false);
  while (night.active) night.step(STEP);
  expect(night.day).toBe(true);
});
