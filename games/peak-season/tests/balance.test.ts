import { describe, expect, test } from 'vitest';
import { profit } from '../src/sim/business';
import type { MountainId } from '../src/data/mountains';
import { type Order, play, sensible } from './bot';
import { LOOPS } from './trails';

const WINTERS = 32;
const SENSIBLE = sensible('kopaonik');

describe.each([1, 2, 3])('two winters, seed %i', seed => {
  test('a sensible player grows in both modes, and more easily in Bluebird Day', () => {
    const boss = play({ mode: 'boss', orders: SENSIBLE, reserve: 300_000, pass: 1 }, WINTERS, seed);
    expect(boss.lifts.length + boss.slopes.length + boss.buildings.length).toBe(SENSIBLE.length);
    expect(boss.stars!).toBeGreaterThan(2.8);
    const weekly = profit(boss.business.last!);
    expect(weekly).toBeGreaterThan(300_000);
    expect(weekly).toBeLessThan(1_200_000);
    // As in real resorts, passes bring in more than half of the income.
    const { passes, rooms, food, rental, lessons } = boss.business.last!;
    expect(passes / (passes + rooms + food + rental + lessons)).toBeGreaterThan(0.42);
    expect(passes / (passes + rooms + food + rental + lessons)).toBeLessThan(0.73);

    const bluebird = play({ mode: 'bluebird', orders: SENSIBLE, reserve: 300_000, pass: 1 }, WINTERS, seed);
    expect(bluebird.business.money).toBeGreaterThan(boss.business.money * 1.3);
  });

  test('one lift and one slope survive, but earn far less', () => {
    const lazy = play({ mode: 'boss', orders: SENSIBLE.slice(0, 2), reserve: 0, pass: 1 }, WINTERS, seed);
    expect(profit(lazy.business.last!)).toBeGreaterThan(0);
    expect(profit(lazy.business.last!)).toBeLessThan(180_000);
  });

  test('borrowing everything for luxury and charging too much closes Mountain Boss, not Bluebird Day', () => {
    const orders: Order[] = [SENSIBLE[0], SENSIBLE[1], ['build', 'housing'], ['build', 'power'], ['build', 'luxuryHotel'], ['build', 'housing'], ['build', 'luxuryHotel'], ['build', 'housing'], ['build', 'luxuryHotel']];
    expect(play({ mode: 'boss', orders, reserve: 0, borrow: true, pass: 2, all: true }, 48, seed).business.closed).toBe(true);
    const relaxed = play({ mode: 'bluebird', orders, reserve: 0, pass: 2, all: true }, 48, seed);
    expect(relaxed.business.closed).toBe(false);
    expect(relaxed.business.money).toBeGreaterThan(-1_000_000);
  });

  test('a fair pass price beats a very cheap and a very expensive one', () => {
    const [cheap, fair, dear] = [0.35, 1, 1.9].map(pass =>
      play({ mode: 'boss', orders: SENSIBLE.slice(0, 8), reserve: 0, pass }, 16, seed).business.money,
    );
    expect(fair).toBeGreaterThan(cheap);
    expect(fair).toBeGreaterThan(dear);
  });
});

test.each<MountainId>(['stmoritz', 'arosa', 'niseko'])('a sensible player also does well on %s', mountain => {
  const orders = sensible(mountain);
  const boss = play({ mountain, mode: 'boss', orders, reserve: 300_000, pass: 1 }, WINTERS);
  expect(boss.lifts.length + boss.slopes.length + boss.buildings.length).toBe(orders.length);
  expect(boss.stars!).toBeGreaterThan(2.8);
  expect(profit(boss.business.last!)).toBeGreaterThan(300_000);
  expect(profit(boss.business.last!)).toBeLessThan(1_300_000);
});

describe.each(Object.keys(LOOPS) as MountainId[])('a cross-country trail on %s', mountain => {
  const trail: Order = ['trail', ...LOOPS[mountain]];
  test.each(['boss', 'bluebird'] as const)('pays for itself within a winter or so in %s, but is no resort of its own', mode => {
    // Without lifts everybody comes for the trail, so all they pay is what it brings.
    let [earned, back] = [0, 0];
    const alone = play({ mountain, mode, orders: [trail, ['build', 'rental'], ['build', 'restaurant']], reserve: 0, pass: 1 }, 24, 1, ({ business, trails: [{ price }] }) => {
      const { passes, rental, food, rooms } = business.last!;
      earned += passes + rental + food + rooms;
      if (!back && earned >= price) back = business.weeks;
    });
    expect(back).toBeGreaterThanOrEqual(6);
    expect(back).toBeLessThanOrEqual(20);
    expect(profit(alone.business.last!)).toBeLessThan(0);
    expect(alone.trails[0].runs.reduce((sum, laps) => sum + laps, 0)).toBeGreaterThan(4);
    // The usual start with a lift leaves far more, although it costs more.
    const lifts = play({ mountain, mode, orders: sensible(mountain).slice(0, 4), reserve: 0, pass: 1 }, 24);
    expect(lifts.business.money).toBeGreaterThan(alone.business.money);
    expect(profit(lifts.business.last!)).toBeGreaterThan(100_000);
  });
});

test('a trail has skiers in a big resort, too, where the car park is always full', () => {
  let [weeks, busy] = [0, 0];
  const orders: Order[] = [['trail', ...LOOPS.niseko], ...sensible('niseko')];
  play({ mountain: 'niseko', mode: 'bluebird', orders, reserve: 0, pass: 1 }, 24, 1, resort => {
    if (resort.stranded <= 0) return;
    weeks++;
    if (resort.trails[0].runs.some(laps => laps > 0)) busy++;
  });
  expect(weeks).toBeGreaterThan(8);
  expect(busy).toBeGreaterThan(weeks * 0.8);
});
