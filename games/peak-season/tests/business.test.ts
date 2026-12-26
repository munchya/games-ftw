import { expect, test } from 'vitest';
import { CAMPAIGN, LOAN_STEP, MODES, RESCUE, RUNNING, WEEK } from '../src/data/money';
import { Business, profit, type Running, type WeekEnd } from '../src/sim/business';

const lift: Running = { id: 1, staff: 10, power: 100, upkeep: 3000 };

function week(b: Business, things: Running[] = [], each?: () => void): WeekEnd {
  for (;;) {
    each?.();
    const end = b.run(1 / 60, things);
    if (end) return end;
  }
}

test('a week of running costs adds up, in total and for each thing', () => {
  const b = new Business('boss');
  expect(week(b, [lift])).toBe('fine');
  expect(b.last!.wages).toBeCloseTo(10 * RUNNING.wage, -1);
  expect(b.last!.electricity).toBeCloseTo(100 * RUNNING.perKilowatt, -1);
  expect(b.last!.office).toBeCloseTo(RUNNING.office, -1);
  expect(b.lastItems.get(1)!.cost).toBeCloseTo(10 * RUNNING.wage + 100 * RUNNING.perKilowatt + 3000, -1);
  expect(b.money).toBeCloseTo(MODES.boss.money + profit(b.last!), 0);
  expect(b.weeks).toBe(1);
  expect(b.now.wages).toBe(0);
});

test('income shows up in the books and on what earned it', () => {
  const b = new Business('boss');
  b.earn('food', 500, 7);
  b.earn('passes', 1000);
  week(b);
  expect(b.last).toMatchObject({ food: 500, passes: 1000 });
  expect(b.lastItems.get(7)!.earned).toBe(500);
});

test('buying needs the money, and building is kept out of the weekly profit', () => {
  const b = new Business('boss');
  expect(b.buy(MODES.boss.money + 1)).toBe(false);
  expect(b.money).toBe(MODES.boss.money);
  expect(b.buy(1_000_000)).toBe(true);
  expect(profit(b.now)).toBe(0);
  b.refund(500_000);
  expect(b.money).toBe(MODES.boss.money - 500_000);
});

test('loans have a limit, cost interest and can be paid back', () => {
  const b = new Business('boss');
  let times = 0;
  while (b.borrow()) times++;
  expect(times * LOAN_STEP).toBe(MODES.boss.credit);
  week(b);
  expect(b.last!.interest).toBeCloseTo(MODES.boss.credit * MODES.boss.interest, -1);
  while (b.loan > 0) expect(b.repay()).toBe(true);
  expect(b.repay()).toBe(false);
  expect(new Business('bluebird').borrow()).toBe(false);
});

test('Bluebird Day never closes: the bank fills the gap for free', () => {
  const b = new Business('bluebird');
  b.money = -3_400_000;
  expect(week(b)).toBe('helped');
  expect(b.money).toBeGreaterThan(0);
  expect(b.closed).toBe(false);
  week(b);
  expect(b.last!.interest).toBe(0);
});

test('Mountain Boss gets one rescue, then closes', () => {
  const b = new Business('boss');
  b.money = -100_000;
  expect(week(b)).toBe('rescued');
  expect(b.rescue).toBe(RESCUE.amount);
  b.money = -100_000;
  expect(week(b)).toBe('closed');
  expect(b.closed).toBe(true);
});

test('paying back the rescue loan does not earn a second one', () => {
  const b = new Business('boss');
  b.money = -100_000;
  week(b);
  b.money = 5_000_000;
  while (b.repay());
  expect(b.rescue).toBe(0);
  b.money = -100_000;
  expect(week(b)).toBe('closed');
});

test('advertising runs for its weeks and can not be stacked', () => {
  const b = new Business('boss');
  expect(b.advertise()).toBe(true);
  expect(b.advertise()).toBe(false);
  for (let i = 0; i < CAMPAIGN.weeks; i++) week(b);
  expect(b.campaign).toBe(0);
});

test('a week is as long as it says', () => {
  const b = new Business('boss');
  let steps = 1;
  while (!b.run(1 / 60, [])) steps++;
  expect(steps / 60).toBeCloseTo(WEEK, 1);
});
