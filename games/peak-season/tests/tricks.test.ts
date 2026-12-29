import { boards } from '../src/data/guests';
import { WEEK, WEEKS_IN_WINTER } from '../src/data/money';
import { describe, expect, test } from 'vitest';
import { TRICKS } from '../src/data/tricks';
import { type Input, Ride, type RideWorld, rideWorld } from '../src/sim/ride';
import { Resort } from '../src/sim/resort';
import { medalFor, medalPoints, newStunt, Show, sloppiness, trickOf, turnBody } from '../src/sim/tricks';
import { ramp } from './helpers';

const HALF = Math.PI;
const still: Input = { steer: 0, tuck: false, brake: false, jump: false };

describe('a trick', () => {
  test('is named and worth more the harder it is', () => {
    const points = (s: object, board = false) => trickOf({ ...newStunt(), air: 1.5, ...s }, board)!;
    expect(points({}).name).toBe('Straight air');
    expect(points({ spin: HALF * 2 }).name).toBe('360');
    expect(points({ flip: -HALF * 2 }).name).toBe('Backflip');
    expect(points({ grab: 0.5 }, true).name).toBe('Indy grab');
    expect(points({ spin: HALF * 4, grab: 0.5 }).name).toBe('720 + Mute grab');
    expect(points({ spin: HALF * 4 }).points).toBeGreaterThan(points({ spin: HALF * 2 }).points * 1.5);
    expect(points({ spin: HALF * 2, grab: 0.5 }).points).toBeGreaterThan(points({ spin: HALF * 2 }).points + points({ grab: 0.5 }).points);
    expect(trickOf({ ...newStunt(), air: 0.2 }, false)).toBeNull();
  });

  test('stops by itself in a good position to land when the keys are let go', () => {
    for (const [spin, flip, held] of [[1, 0, 0.5], [-1, 0, 0.75], [0, 1, 0.55], [0, -1, 0.6]]) {
      const s = newStunt();
      for (let t = 0; t < held + 0.5; t += 1 / 120) turnBody(s, t < held ? spin : 0, t < held ? flip : 0, false, 1 / 120);
      expect(sloppiness(s)).toBeLessThan(0.3);
      expect(Math.abs(s.spin) + Math.abs(s.flip)).toBeGreaterThan(3);
    }
  });

  test('gives more in a combo, less when repeated, and a fall ends the combo', () => {
    const show = new Show();
    const trick = { name: '360', points: 400, clean: false };
    expect(show.land(trick).points).toBe(400);
    const second = show.land({ ...trick, name: '720' });
    expect(second.points).toBe(600);
    expect(show.land(trick)).toMatchObject({ again: true, points: 400 });
    show.fall();
    expect(show.combo).toBe(1);
    show.land({ ...trick, name: 'Backflip' });
    show.step(TRICKS.combo + 0.1);
    expect(show.combo).toBe(1);
    expect(show.score).toBe(1800);
    expect(show.best?.name).toBe('720');
  });
});

describe('medals of a snow park', () => {
  test('need more points in longer parks, and short ones have none', () => {
    expect(medalPoints(250)).toBeNull();
    const [short, long] = [medalPoints(400)!, medalPoints(1500)!];
    expect(short[0]).toBeGreaterThan(short[1]);
    expect(short[1]).toBeGreaterThan(short[2]);
    expect(long[2]).toBeGreaterThan(short[0]);
    expect(medalPoints(2600)).toEqual(medalPoints(4000));
    expect([long[0], long[0] - 1, long[2], long[2] - 1].map(p => medalFor(p, 1500))).toEqual([1, 2, 3, 0]);
    expect(medalFor(99999, 250)).toBe(0);
  });

  test('pay once a winter, and gold makes the park famous until it ends', () => {
    const resort = new Resort(ramp(0.25), { x: 2000, z: 3900 }, 3);
    resort.business.money = 1e8;
    resort.addLift('chair', { x: 2000, z: 3800 }, { x: 2000, z: 3000 });
    resort.addSlope([{ x: 2000, z: 3000 }, { x: 2200, z: 3400 }, { x: 2030, z: 3800 }]);
    const [slope] = resort.slopes;
    expect(resort.setPark(slope.id, true)).toBeNull();
    expect(resort.awardPark(slope, 2)).toBeGreaterThan(0);
    expect(resort.famousPark).toBeNull();
    const { money } = resort.business;
    const gold = resort.awardPark(slope, 1);
    expect(resort.business.money).toBe(money + gold);
    expect(resort.famousPark).toBe(slope);
    expect(resort.awardPark(slope, 1)).toBe(0);
    expect(resort.awardPark(slope, 3)).toBe(0);
    expect(resort.famousPark).toBe(slope);
    // A medal in the park opens no races.
    expect(resort.unlocked('national')).toBe(false);
    const again = Resort.load(ramp(0.25), { x: 2000, z: 3900 }, 3, JSON.parse(JSON.stringify(resort.save())));
    expect(again.famousPark?.id).toBe(slope.id);
    const guests = (famous: boolean) => {
      const r = Resort.load(ramp(0.25), { x: 2000, z: 3900 }, 3, JSON.parse(JSON.stringify(resort.save())));
      if (!famous) delete r.slopes[0].cups;
      const all = new Map<number, { good: boolean; board: boolean }>();
      for (let i = 0; i < WEEK * 5 * 60; i++) {
        r.step();
        for (const g of r.guests) all.set(g.id, { good: g.kind === 'expert', board: boards(g) });
      }
      const part = (key: 'good' | 'board') => [...all.values()].filter(g => g[key]).length / all.size;
      return [part('good'), part('board')];
    };
    const [plain, famous] = [guests(false), guests(true)];
    expect(famous[0]).toBeGreaterThan(plain[0] * 1.2);
    expect(famous[1]).toBeGreaterThan(plain[1] * 1.2);
    // The next winter starts without it; the medal stays.
    resort.business.weeks += WEEKS_IN_WINTER;
    expect(resort.famousPark).toBeNull();
    expect(resort.medals).toEqual([1, 0, 0]);
    expect(resort.awardPark(slope, 3)).toBeGreaterThan(0);
    expect(resort.famousPark).toBeNull();
  });
});

describe('in the snow park', () => {
  const resort = new Resort(ramp(0.25), { x: 2000, z: 3900 }, 3);
  resort.business.money = 1e8;
  resort.addSlope([{ x: 2000, z: 2100 }, { x: 2000, z: 3000 }, { x: 2000, z: 3800 }]);
  const run = (rail: boolean, act: (ride: Ride, air: number) => Partial<Input>, aside = 0) => {
    const world: RideWorld = rideWorld(resort, () => null, [{ x: 2000, z: 2400, dx: 0, dz: 1, rail }]);
    const ride = new Ride(world, { x: 2000 + aside, z: 2300 }, { x: 2000 + aside, z: 2400 });
    let air = 0;
    for (let i = 0; i < 60 * 14 && !ride.landed && !ride.falls; i++) {
      air = ride.air && ride.stunt ? air + 1 / 60 : 0;
      ride.step({ ...still, tuck: !ride.air, ...act(ride, air) }, 1 / 60);
    }
    return ride;
  };

  test('a jump gives time for a full spin', () => {
    const ride = run(false, (_, air) => ({ steer: air > 0 && air < 0.7 ? 1 : 0 }));
    expect(ride.falls).toBe(0);
    expect(trickOf(ride.landed!, false)!.name).toMatch(/360/);
  });
  test('a backflip works, and one that never stops is a fall', () => {
    const good = run(false, (_, air) => ({ flip: air > 0 && air < 0.5 ? -1 : 0 }));
    expect(good.falls).toBe(0);
    expect(trickOf(good.landed!, false)!.name).toBe('Backflip');
    const falls = [1, 0.97, 0.94, 0.9, 0.86, 0.8].map(part => run(false, (_, air) => ({ flip: air > 0 ? -part : 0 })).falls);
    expect(Math.max(...falls)).toBe(1);
  });
  test('a rail pulls in whoever comes close and gives points for sliding', () => {
    const [near] = [-1, 0, 1].map(a => run(true, ride => ({ steer: ride.onRail ? 1 : 0 }), a)).filter(r => (r.landed?.rail ?? 0) > 2);
    expect(near).toBeDefined();
    expect(trickOf(near.landed!, false)!.name).toMatch(/Boardslide/);
  });
});
