import { expect, test } from 'vitest';
import { CROWD } from '../src/data/guests';
import { ROLE_NAMES, ROLES } from '../src/data/crew';
import { WEEK, WEEKS_IN_WINTER } from '../src/data/money';
import { groomingRoom } from '../src/sim/grooming';
import { Resort, STEP } from '../src/sim/resort';
import { play, sensible } from './bot';
import { ramp, real } from './helpers';

const open = () => {
  const resort = new Resort(ramp(0.25), { x: 2000, z: 3900 }, 3);
  resort.business.money = 1e7;
  return resort;
};

test('every role has three people who are each good at something', () => {
  for (const role of ROLE_NAMES) {
    expect(ROLES[role].bosses).toHaveLength(3);
    for (const { skill, wage } of ROLES[role].bosses) {
      expect(Object.keys(skill).length).toBeGreaterThan(0);
      expect(wage).toBeGreaterThan(0);
    }
  }
});

test('somebody in charge helps, costs a wage, and is still there after loading', () => {
  const resort = open();
  const room = groomingRoom(resort);
  expect(resort.hire('school', 'kind')).toMatch(/school/);
  expect(resort.hire('groomer', 'nobody')).not.toBeNull();
  expect(resort.hire('groomer', 'night')).toBeNull();
  expect(groomingRoom(resort)).toBeCloseTo(room * 1.5);
  const watched = resort.watchedSlopes;
  resort.hire('patrol', 'eye');
  expect(resort.watchedSlopes).toBe(watched + 4);
  const wages = resort.business.now.wages;
  for (let i = 0; i < WEEK / STEP / 2; i++) resort.step();
  const paid = Math.abs(resort.business.now.wages - wages);
  expect(paid).toBeGreaterThan(17_000 * 0.4);
  const again = Resort.load(ramp(0.25), { x: 2000, z: 3900 }, 3, JSON.parse(JSON.stringify(resort.save())));
  expect(again.crew).toEqual({ groomer: 'night', patrol: 'eye' });
  resort.hire('groomer', null);
  expect(groomingRoom(resort)).toBeCloseTo(room);
});

test('at the end of a winter there is a review, and the next one starts at zero', () => {
  const resort = play({ mode: 'bluebird', orders: sensible('kopaonik'), reserve: 300_000 }, WEEKS_IN_WINTER);
  const { over } = resort;
  expect(over).not.toBeNull();
  expect(over!.winter).toBe(1);
  expect(over!.guests).toBeGreaterThan(500);
  expect(over!.slope!.runs).toBeGreaterThan(0);
  expect(over!.runs).toBeGreaterThanOrEqual(over!.slope!.runs);
  expect(over!.rating).toBeGreaterThanOrEqual(1);
  expect(over!.rating).toBeLessThanOrEqual(5);
  expect(over!.top!.week).toBeLessThanOrEqual(WEEKS_IN_WINTER);
  expect(resort.season.profit).toBe(0);
  expect(resort.winters).toHaveLength(1);
});

test('guests who were already here count too, also in saves from before winters were counted', () => {
  const resort = play({ mode: 'bluebird', orders: sensible('kopaonik'), reserve: 300_000 }, WEEKS_IN_WINTER - 1);
  const { terrain, mountain, land } = real('kopaonik');
  const load = (change: (saved: ReturnType<Resort['save']>) => void) => {
    const saved = JSON.parse(JSON.stringify(resort.save()));
    change(saved);
    return Resort.load(terrain, mountain.village, 1, saved, { mountain, land });
  };
  const there = resort.crowd * CROWD.each;
  expect(there).toBeGreaterThan(0);
  const old = load(saved => delete saved.season);
  const middle = load(saved => { delete saved.season!.here; delete saved.season!.weeks; });
  expect(middle.season.weeks).toBe(WEEKS_IN_WINTER - 1);
  const same = load(() => {});
  expect(same.season).toEqual(resort.season);
  for (let i = 0; i < WEEK / STEP + 60 && !old.over; i++) old.step();
  expect(old.over!.guests).toBeGreaterThanOrEqual(there);
  expect(old.over!.guests).toBeGreaterThanOrEqual(old.over!.most);
  expect(old.over!.weeks).toBe(1);
  const wrong = { ...old.over!, guests: 0, most: 972 };
  expect(load(saved => (saved.winters = [wrong])).winters[0].guests).toBe(972);
});
