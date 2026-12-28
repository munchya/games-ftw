import { describe, expect, test } from 'vitest';
import { WEEK, WEEKS_IN_WINTER } from '../src/data/money';
import { WAY_NAMES } from '../src/data/travel';
import { SKIES } from '../src/data/weather';
import { GOALS } from '../src/sim/goals';
import { Resort, type Saved, STEP } from '../src/sim/resort';
import { Weather } from '../src/sim/weather';
import { ramp } from './helpers';

const village = { x: 2000, z: 3000 };
const run = (resort: Resort, seconds: number) => {
  for (let i = 0; i < seconds / STEP; i++) resort.step();
};
function open(mode: 'bluebird' | 'boss' = 'bluebird', money = 30_000_000): Resort {
  const resort = new Resort(ramp(0.2), village, 3, mode);
  resort.business.money = money;
  expect(resort.addLift('chair', { x: 2000, z: 2900 }, { x: 2000, z: 2100 }).problem).toBeNull();
  expect(resort.addSlope([{ x: 2000, z: 2100 }, { x: 2250, z: 2500 }, { x: 2030, z: 2900 }]).problem).toBeNull();
  return resort;
}
const spots = [1500, 1560, 1620, 1680, 1740, 1800].map(x => ({ x, z: 3150 }));
function build(resort: Resort, type: Parameters<Resort['addBuilding']>[0]): number {
  for (let z = 3060; z < 3460; z += 40) for (let x = 1560; x < 2440; x += 40) if (!resort.addBuilding(type, { x, z }).problem) return resort.buildings.at(-1)!.id;
  throw new Error(`No room for ${type}`);
}

describe('snow and weather', () => {
  test('every kind of weather comes, snow stays sensible, and higher is snowier and colder', () => {
    for (const mode of ['bluebird', 'boss'] as const) {
      const weather = new Weather(mode, 5, 1500);
      const seen = new Set<string>();
      let sum = 0;
      const seconds = WEEK * WEEKS_IN_WINTER * 6;
      for (let i = 0; i < seconds; i++) {
        weather.step(1);
        seen.add(weather.sky);
        sum += weather.snow;
        expect(weather.snow).toBeGreaterThanOrEqual(4);
        expect(weather.snow).toBeLessThanOrEqual(240);
      }
      expect(seen.size).toBe(Object.keys(SKIES).length);
      expect(sum / seconds).toBeGreaterThan(40);
      expect(weather.depthAt(1900)).toBeGreaterThan(weather.depthAt(1500));
      expect(weather.degreesAt(1900)).toBeLessThan(weather.degreesAt(1500));
    }
  });

  test('skiing wears a slope down, a wide one more slowly, and grooming makes it smooth again', () => {
    const [normal, wide] = [open(), open()];
    expect(wide.setWidth(wide.slopes[0].id, 72)).toBeNull();
    for (const resort of [normal, wide]) {
      resort.weather.restore({ sky: 'sunny', left: 1e6, snow: 100, luck: 1 });
      run(resort, WEEK * 3 - 2);
    }
    expect(normal.slopes[0].worn).toBeGreaterThan(0.35);
    expect(wide.slopes[0].worn).toBeLessThan(normal.slopes[0].worn - 0.05);
    expect(normal.condition(normal.slopes[0])).toBeLessThan(0.65);
    normal.groomAll();
    expect(normal.slopes[0].worn).toBe(0);
  });

  test('snow cannons cover a slope when it is cold, and stop in a thaw', () => {
    const resort = open();
    const [slope] = resort.slopes;
    const power = resort.power.used;
    expect(resort.addCannons(slope.id)).toBeNull();
    expect(resort.power.used).toBeGreaterThan(power);
    expect(resort.addCannons(slope.id)).not.toBeNull();
    resort.weather.restore({ sky: 'cloudy', left: 1e6, snow: 10, luck: 1 });
    const bare = resort.cover(slope);
    run(resort, 60);
    expect(slope.made).toBeGreaterThan(20);
    expect(resort.cover(slope)).toBeGreaterThan(bare);
    const { made } = slope;
    resort.weather.restore({ sky: 'warm', left: 1e6, snow: 10, luck: 1 });
    run(resort, 20);
    expect(slope.made).toBeLessThan(made);
  });

  test('a thin winter brings complaints and fewer guests', () => {
    const [good, bad] = [open(), open()];
    good.weather.restore({ sky: 'cloudy', left: 1e6, snow: 120, luck: 1 });
    bad.weather.restore({ sky: 'cloudy', left: 1e6, snow: 6, luck: 1 });
    run(good, 150);
    run(bad, 150);
    expect(bad.worries.map(w => w.complaint.kind)).toContain('snow');
    expect(bad.demand).toBeLessThan(good.demand);
  });
});

describe('slope width', () => {
  test('wider costs money, narrower is free, and nothing goes past the limits or into a building', () => {
    const resort = open();
    const { id } = resort.slopes[0];
    const { money } = resort.business;
    expect(resort.setWidth(id, 54)).toBeNull();
    expect(resort.business.money).toBeLessThan(money);
    const after = resort.business.money;
    expect(resort.setWidth(id, 36)).toBeNull();
    expect(resort.business.money).toBe(after);
    expect(resort.setWidth(id, 30)).not.toBeNull();
    expect(resort.setWidth(id, 78)).not.toBeNull();
    resort.business.money = 10;
    expect(resort.setWidth(id, 72)).toBe('Not enough money');
    expect(resort.slopes[0].width).toBe(36);
  });
});

describe('getting there', () => {
  test('nobody comes past the limit, guests who find no way are counted, and more ways help', () => {
    const resort = open();
    Object.defineProperty(resort, 'demand', { get: () => 400 });
    run(resort, 120);
    expect(resort.guests.length).toBeLessThanOrEqual(resort.rooms.car);
    expect(resort.worries.map(w => w.complaint.kind)).toContain('travel');
    build(resort, 'parking');
    expect(resort.setContract('bus', 1)).toBeNull();
    expect(resort.setContract('bus', 3)).not.toBeNull();
    expect(resort.setContract('plane', 1)).toBeNull();
    run(resort, 120);
    for (const way of WAY_NAMES) expect(resort.came[way]).toBeLessThanOrEqual(resort.rooms[way]);
    expect(resort.came.bus).toBeGreaterThan(0);
    expect(resort.came.plane).toBeGreaterThan(0);
    expect(resort.business.now.transport + resort.business.last!.transport).toBeGreaterThan(0);
  });

  test('the railway takes three weeks, keeps clear of later buildings, and goes with its station', () => {
    const resort = open();
    build(resort, 'power');
    build(resort, 'housing');
    const id = build(resort, 'station');
    expect(resort.rail!.length).toBeGreaterThan(10);
    expect(resort.trainRuns).toBe(false);
    expect(resort.planBuilding('station', spots[0]).problem).not.toBeNull();
    const middle = resort.rail!.find(p => p.at > 150)!;
    expect(resort.planBuilding('rental', middle).problem).not.toBeNull();
    run(resort, WEEK * 3 + 1);
    expect(resort.trainRuns).toBe(true);
    expect(resort.rooms.train).toBeGreaterThan(0);
    expect(resort.remove(id)).toBe(true);
    expect(resort.rail).toBeNull();
    expect(resort.rooms.train).toBe(0);
  });
});

test('goals are reached once and pay their reward', () => {
  const resort = open('boss');
  run(resort, 1);
  expect(resort.goals.has('open')).toBe(true);
  expect(resort.news?.kind).toBe('goal');
  const { size } = resort.goals;
  const before = resort.business.money;
  run(resort, 1);
  expect(resort.goals.size).toBe(size);
  expect(Math.abs(resort.business.money - before)).toBeLessThan(20_000);
  expect(new Set(GOALS.map(g => g.id)).size).toBe(GOALS.length);
});

test('all of this survives saving, and older saves still open', () => {
  const resort = open();
  build(resort, 'power');
  build(resort, 'housing');
  build(resort, 'station');
  resort.setWidth(resort.slopes[0].id, 54);
  resort.addCannons(resort.slopes[0].id);
  resort.setContract('bus', 1);
  run(resort, 90);
  const saved = JSON.parse(JSON.stringify(resort.save())) as Saved;
  const back = Resort.load(resort.terrain, village, 8, saved);
  expect(JSON.parse(JSON.stringify(back.save()))).toEqual(saved);
  expect(back.power).toEqual(resort.power);

  for (const key of ['wide', 'weather', 'contracts', 'rail', 'goals', 'arrived', 'nightDue'] as const) delete saved[key];
  for (const s of saved.slopes) for (const key of ['width', 'wear', 'cannons', 'made'] as const) delete s[key];
  delete (saved.business.last as Partial<Record<string, number>>).transport;
  const old = Resort.load(resort.terrain, village, 8, saved);
  run(old, WEEK + 5);
  expect(Number.isFinite(old.business.money)).toBe(true);
  // They get the width slopes have today.
  expect(old.slopes[0].width).toBe(48);
});
