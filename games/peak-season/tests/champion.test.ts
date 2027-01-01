import { describe, expect, test } from 'vitest';
import { LEVEL_NAMES, LEVELS, RACES } from '../src/data/race';
import { cleanRun, courseOn, gridOf, rivalFor, standings } from '../src/sim/race';
import { cupKey, Resort, type SlopeState } from '../src/sim/resort';
import { rideWorld } from '../src/sim/ride';
import { Scout } from '../src/sim/scout';
import { Ride } from '../src/sim/ride';
import { isTrack, trackAt } from '../src/sim/track';
import { ramp, real } from './helpers';
import { LOOPS } from './trails';

function open(): Resort {
  const resort = new Resort(ramp(0.25), { x: 2000, z: 3900 }, 3);
  resort.business.money = 1e8;
  expect(resort.addSlope([{ x: 2000, z: 2100 }, { x: 2300, z: 2600 }, { x: 1900, z: 3100 }, { x: 2030, z: 3800 }]).problem).toBeNull();
  return resort;
}

describe('a ghost', () => {
  const resort = open();
  const course = courseOn(resort.slopes[0], 'slalom');
  const track = cleanRun(course, rideWorld(resort, () => null))!;
  test('starts at the start, ends at the finish and never jumps', () => {
    expect(isTrack(JSON.parse(JSON.stringify(track)))).toBe(true);
    const [grid] = gridOf(course);
    const first = trackAt(track, 0);
    expect(Math.hypot(first.x - grid.x, first.z - grid.z)).toBeLessThan(2);
    const end = course.gates[course.gates.length - 1];
    const last = trackAt(track, track.time);
    expect(Math.hypot(last.x - end.x, last.z - end.z)).toBeLessThan(8);
    let before = first;
    for (let t = 0; t <= track.time; t += 1 / 30) {
      const now = trackAt(track, t);
      expect(Math.hypot(now.x - before.x, now.z - before.z)).toBeLessThan(2);
      before = now;
    }
    expect(track.gates).toHaveLength(course.gates.length);
  });
  test('can take longer for the same way', () => {
    const slow = trackAt(track, track.time, track.time * 2);
    const half = trackAt(track, track.time / 2);
    expect(slow.x).toBeCloseTo(half.x, 5);
  });
  test('rubbish from storage is no ghost', () => {
    for (const bad of [null, 3, {}, { time: 3, gates: [], spots: [1, 2] }, { time: 3, gates: [], spots: Array(12).fill('x') }]) expect(isTrack(bad)).toBe(false);
  });
});

describe('races', () => {
  test('get harder from the village to the World Cup, and there is always somebody to chase', () => {
    const [village, national, world] = LEVEL_NAMES.map(l => standings(4, 60, null, l));
    expect(village[0].time).toBeGreaterThan(national[0].time);
    expect(national[0].time).toBeGreaterThan(world[0].time);
    // The best downhill racers beat a clean run by the computer.
    expect(standings(4, 60, null, 'world', 'downhill')[0].time).toBeLessThan(60);
    expect(rivalFor(world, null)).toBe(world[2]);
    expect(rivalFor(world, world[4].time + 0.01)).toEqual(world[4]);
    expect(rivalFor(world, 1)).toBeNull();
  });

  test('a medal opens the next race and pays once a winter', () => {
    const resort = open();
    const [slope] = resort.slopes;
    expect(LEVEL_NAMES.map(l => resort.unlocked(l))).toEqual([true, false, false]);
    const { money } = resort.business;
    const bronze = resort.award(slope, 'slalom', 'village', 3);
    expect(bronze).toBeGreaterThan(0);
    expect(resort.business.money).toBe(money + bronze);
    expect(LEVEL_NAMES.map(l => resort.unlocked(l))).toEqual([true, true, false]);
    expect(resort.award(slope, 'slalom', 'village', 3)).toBe(0);
    const gold = resort.award(slope, 'slalom', 'village', 1);
    expect(bronze + gold).toBeCloseTo(LEVELS.village.prizes[0] * resort.mountain.wealth, -3);
    expect(resort.award(slope, 'slalom', 'village', 2)).toBe(0);
    expect(slope.cups![cupKey('slalom', 'village')].rank).toBe(1);
    expect(resort.medals).toEqual([1, 0, 0]);
    expect(resort.season.medals).toEqual([1, 0, 1]);
    const again = Resort.load(ramp(0.25), { x: 2000, z: 3900 }, 3, JSON.parse(JSON.stringify(resort.save())));
    expect(again.medals).toEqual([1, 0, 0]);
    expect(again.unlocked('national')).toBe(true);
    expect(again.season).toEqual(resort.season);
  });

  test('records bring guests for a while, but more records do not bring more and more', () => {
    const resort = open();
    const draw = resort.events.draw;
    expect(resort.record()).toBe(true);
    expect(resort.events.draw).toBeGreaterThan(draw);
    const once = resort.events.draw;
    expect(resort.record()).toBe(false);
    expect(resort.events.draw).toBe(once);
  });

  test('a medal in a larger race brings more guests for longer, and a smaller one afterwards changes nothing', () => {
    const resort = open();
    const draws = (['village', 'national', 'world'] as const).map(level => [resort.cheer(level), resort.events.draw]);
    expect(draws.map(([weeks]) => weeks)).toEqual([2, 3, 5]);
    expect(draws[1][1]).toBeGreaterThan(draws[0][1]);
    expect(draws[2][1]).toBeGreaterThan(draws[1][1]);
    expect(resort.cheer('village')).toBe(0);
    expect(resort.record()).toBe(false);
    expect([resort.events.buzz, resort.events.draw]).toEqual([5, draws[2][1]]);
    const saved = JSON.parse(JSON.stringify(resort.events.save()));
    const again = open();
    again.events.restore(saved);
    expect(again.events.draw).toBe(draws[2][1]);
    // From before medals counted more.
    delete saved.loud;
    again.events.restore(saved);
    expect(again.events.draw).toBe(draws[0][1]);
  });
});

describe('tips after a run', () => {
  const ski = (resort: Resort, slope: SlopeState = resort.slopes[0]) => {
    const ride = new Ride(rideWorld(resort, () => null), slope.path[2], slope.path[4], RACES.downhill.skis);
    const scout = new Scout();
    for (let i = 0; i < 600; i++) {
      ride.step({ steer: 0, tuck: false, brake: true, jump: false }, 1 / 60);
      scout.step(ride, false, 1 / 60);
    }
    return scout.tips(resort, slope);
  };
  test('praise a good slope, and complain about bumps until it is groomed', () => {
    const resort = open();
    resort.weather.restore({ sky: 'sunny', left: 1e6, snow: 120, luck: 1 });
    expect(ski(resort)).toHaveLength(1);
    expect(ski(resort)[0].fix).toBeUndefined();
    resort.ruin(resort.slopes[0], 0.7);
    const tip = ski(resort).find(t => t.fix === 'groom')!;
    const { money } = resort.business;
    expect(resort.groomNow(resort.slopes[0].id)).toBeNull();
    expect(money - resort.business.money).toBe(tip.cost);
    expect(ski(resort).some(t => t.fix === 'groom')).toBe(false);
  });
  test('say nothing after a moment', () => {
    const resort = open();
    expect(new Scout().tips(resort, resort.slopes[0])).toEqual([]);
  });
  test('on a trail, only suggest what trails can have', () => {
    const { mountain, terrain, land } = real('kopaonik');
    const resort = new Resort(terrain, mountain.village, 1, 'bluebird', { mountain, land });
    resort.addTrail(LOOPS.kopaonik.map(([x, z]) => ({ x, z })));
    const [trail] = resort.trails;
    const all = [120, 5].flatMap(snow => {
      resort.weather.restore({ sky: 'sunny', left: 1e6, snow, luck: 1 });
      resort.ruin(trail, 0.7);
      trail.skiers = 60;
      return ski(resort, trail);
    });
    expect(all.length).toBeGreaterThan(2);
    expect(new Set(all.map(t => t.fix))).toEqual(new Set([undefined, 'groom']));
    for (const { text } of all) expect(text).not.toMatch(/slope|wider|cannons|lift/i);
  });
});
