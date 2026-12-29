import { describe, expect, test } from 'vitest';
import { RACES, START } from '../src/data/race';
import { clean, clockText, courseOn, gridOf, pilot, Race, raceable, spotOn, standings, startHill } from '../src/sim/race';
import { type Push, Start } from '../src/sim/start';
import { Ride, type RideWorld, rideWorld } from '../src/sim/ride';
import { Resort } from '../src/sim/resort';
import { ramp } from './helpers';

/** A resort with one slope that bends to both sides. */
function open(grade = 0.25): Resort {
  const resort = new Resort(ramp(grade), { x: 2000, z: 3900 }, 3);
  resort.business.money = 1e8;
  expect(resort.addSlope([{ x: 2000, z: 2100 }, { x: 2300, z: 2600 }, { x: 1900, z: 3100 }, { x: 2030, z: 3800 }]).problem).toBeNull();
  return resort;
}
const resort = open();
const [slope] = resort.slopes;
const world: RideWorld = rideWorld(resort, () => null);

/** Goes straight from one spot to the next, 10 m in a second. */
function walk(race: Race, spots: { x: number; z: number }[]): void {
  let from = spots[0];
  for (const to of spots.slice(1)) {
    const far = Math.hypot(to.x - from.x, to.z - from.z);
    const steps = Math.ceil(far);
    for (let i = 1; i <= steps; i++) race.step({ x: from.x + ((to.x - from.x) * i) / steps, z: from.z + ((to.z - from.z) * i) / steps }, far / steps / 10);
    from = to;
  }
}
const along = (kind: 'slalom' | 'downhill', aside: (at: number, line: number) => number) => {
  const course = courseOn(slope, kind);
  const race = new Race(course, gridOf(course)[0]);
  const spots = [];
  for (let at = course.start; at < course.finish + 6; at += 3) spots.push(spotOn(course.path, at, aside(at, course.line(at))));
  walk(race, spots);
  return race;
};

describe('a course', () => {
  test('has single poles in turns for a slalom, and pairs of wide gates for a downhill', () => {
    const slalom = courseOn(slope, 'slalom');
    const downhill = courseOn(slope, 'downhill');
    const gates = slalom.gates.filter(g => !g.finish);
    expect(gates.every(g => g.poles.length === 1)).toBe(true);
    expect(gates.map(g => g.color).slice(0, 4)).toEqual(['red', 'blue', 'red', 'blue']);
    expect(new Set(gates.map(g => g.side))).toEqual(new Set([1, -1]));
    expect(slalom.finish - slalom.start).toBeLessThanOrEqual(RACES.slalom.most);
    const fast = downhill.gates.filter(g => !g.finish);
    expect(fast.every(g => g.poles.length === 2 && g.color === 'red' && g.to - g.from >= 8)).toBe(true);
    expect(fast.length).toBeLessThan(gates.length);
    expect(slalom.gates.filter(g => g.finish)).toHaveLength(1);
  });

  test('stays on the slope, is the same every time, and its painted line leads through every gate', () => {
    for (const kind of ['slalom', 'downhill'] as const) {
      const course = courseOn(slope, kind);
      expect(courseOn(slope, kind).gates).toEqual(course.gates);
      for (const g of course.gates) {
        expect(Math.max(...g.poles.map(Math.abs))).toBeLessThan(slope.width / 2);
        expect(course.line(g.at)).toBeGreaterThan(g.from);
        expect(course.line(g.at)).toBeLessThan(g.to);
      }
      expect(along(kind, (_, line) => line).missed).toBeNull();
    }
  });

  test('keeps away from the towers of lifts', () => {
    for (const kind of ['slalom', 'downhill'] as const) {
      const plain = courseOn(slope, kind);
      const at = (plain.start + plain.finish) / 2;
      const tower = spotOn(slope.path, at, plain.line(at));
      const { line } = courseOn(slope, kind, [tower]);
      expect(Math.abs(line(at) - plain.line(at))).toBeGreaterThan(3.2);
    }
  });

  test('needs a slope for skiing that is long enough', () => {
    expect(raceable(slope, 'downhill')).toBe(true);
    expect(raceable({ ...slope, length: 400 }, 'downhill')).toBe(false);
    expect(raceable({ ...slope, length: 400 }, 'slalom')).toBe(true);
    expect(raceable({ ...slope, use: 'park' }, 'slalom')).toBe(false);
  });
});

describe('a race', () => {
  test('measures the time to the finish and two splits', () => {
    const race = along('downhill', (_, line) => line);
    const { start, finish } = race.course;
    expect(race.done).toBe(true);
    expect(race.time).toBeGreaterThan((finish - start) / 10 - 1);
    expect(race.time).toBeLessThan(((finish - start) / 10) * 1.1);
    expect(race.splits).toHaveLength(2);
    expect(race.splits[0]).toBeLessThan(race.splits[1]);
    expect(race.splits[1]).toBeLessThan(race.time);
  });

  test('the wrong side of one pole, going around a gate or around the finish does not count', () => {
    const { gates } = courseOn(slope, 'slalom');
    const third = gates[2];
    const wrong = along('slalom', (at, line) => (Math.abs(at - third.at) < 5 ? third.poles[0] - third.side * 1.2 : line));
    expect(wrong.missed).toBe(3);
    expect(wrong.done).toBe(true);
    const fast = courseOn(slope, 'downhill').gates;
    expect(along('downhill', (at, line) => (Math.abs(at - fast[1].at) < 12 ? fast[1].to + 2 : line)).missed).toBe(2);
    const end = fast[fast.length - 1];
    expect(along('downhill', (at, line) => (at > end.at - 12 ? end.to + 3 : line)).missed).toBe(fast.length);
  });

  test('someone far off the slope misses gates too', () => {
    expect(along('downhill', (at, line) => (at > 300 && at < 900 ? 90 : line)).missed).not.toBeNull();
  });

  test('brushing a pole on the right side is fine', () => {
    const { gates } = courseOn(slope, 'slalom');
    const [first] = gates;
    const race = along('slalom', (at, line) => (Math.abs(at - first.at) < 4 ? first.poles[0] + first.side * 0.4 : line));
    expect(race.missed).toBeNull();
    expect(race.touched).toContainEqual({ gate: 0, pole: 0 });
  });

  test('a good racer gets down cleanly with the real rules of skiing, and downhill is much faster', () => {
    const speeds = (['slalom', 'downhill'] as const).map(kind => {
      const course = courseOn(slope, kind);
      const time = clean(course, world);
      expect(time).not.toBeNull();
      const ride = new Ride(world, ...gridOf(course), RACES[kind].skis);
      for (let i = 0; i < 600; i++) ride.step(pilot(ride, course, 99), 1 / 60);
      expect(ride.falls).toBe(0);
      return (course.finish - course.start) / time!;
    });
    expect(speeds[1]).toBeGreaterThan(speeds[0] * 1.6);
  });
});

test('the list of times has the player in the right place', () => {
  const list = standings(4, 60, 61.5);
  expect(list).toHaveLength(10);
  expect(list.map(p => p.time)).toEqual([...list.map(p => p.time)].sort((a, b) => a - b));
  expect(list.filter(p => p.you)).toHaveLength(1);
  expect(standings(4, 60, 50)[0].you).toBe(true);
  expect(standings(4, 60, null).some(p => p.you)).toBe(false);
  expect(clockText(64.389)).toBe('1:04.38');
  expect(clockText(9.05)).toBe('0:09.05');
});

test('best times are saved, and forgotten when the slope gets another width', () => {
  const mine = open();
  mine.slopes[0].best = { slalom: { time: 51.2, splits: [17, 34] } };
  const again = Resort.load(ramp(0.25), { x: 2000, z: 3900 }, 3, JSON.parse(JSON.stringify(mine.save())));
  expect(again.slopes[0].best).toEqual({ slalom: { time: 51.2, splits: [17, 34] } });
  expect(again.setWidth(again.slopes[0].id, again.slopes[0].width - 6)).toBeNull();
  expect(again.slopes[0].best).toBeUndefined();
});

test('the computer also gets down where a tower pushes the gates to one side', () => {
  const at = slope.length - 120;
  for (const aside of [-5, -3, 3, 5]) {
    const tower = spotOn(slope.path, at, aside);
    const course = courseOn(slope, 'slalom', [tower]);
    expect(clean(course, rideWorld(resort, () => null))).not.toBeNull();
  }
});

test('a course also goes around the station of another lift on the slope', () => {
  for (const kind of ['slalom', 'downhill'] as const) {
    const station = { ...spotOn(slope.path, slope.length * 0.6, 10), r: 13 };
    const course = courseOn(slope, kind, [station]);
    const near = [];
    for (let at = course.start; at < course.finish; at += 2) near.push(Math.hypot(spotOn(course.path, at, course.line(at)).x - station.x, spotOn(course.path, at, course.line(at)).z - station.z));
    expect(Math.min(...near)).toBeGreaterThan(13);
    expect(clean(course, rideWorld(resort, p => (Math.hypot(p.x - station.x, p.z - station.z) < 12 ? { x: station.x, z: station.z, r: 12 } : null)))).not.toBeNull();
  }
});

describe('the start', () => {
  const course = courseOn(slope, 'slalom');
  const hill = startHill(course, resort.terrain);
  const raised: RideWorld = { ...world, ramp: p => Math.max(world.ramp(p), hill(p)) };
  const FRAME = 1 / 120;
  /** Leaves at once and pushes again every `gap` seconds. */
  const go = (gap: number, seconds: number = START.seconds, held = false) => {
    const ride = new Ride(raised, ...gridOf(course));
    const start = new Start(ride);
    const pushes: (Push | null)[] = [start.push()];
    for (let t = 0, last = 0; t < seconds; t += FRAME) {
      if (t - last >= gap) {
        pushes.push(start.push());
        last = t;
      }
      const own = start.step(FRAME, held);
      if (own) pushes.push(own);
      ride.step({ steer: 0, tuck: false, brake: false, jump: false }, FRAME);
    }
    return { ride, start, pushes };
  };

  test('good rhythm is faster than holding the key, and that is faster than hammering it', () => {
    const [good, slow, hammer, once] = [START.beat + 0.03, 0.85, 0.1, 99].map(gap => go(gap, 2.9));
    const held = go(99, 2.9, true);
    expect(good.pushes[0]).toBe('perfect');
    expect(new Set(good.pushes.slice(1))).toEqual(new Set(['good']));
    expect(slow.pushes[1]).toBe('late');
    expect(hammer.pushes[1]).toBe('early');
    expect(held.pushes.length).toBeGreaterThan(3);
    expect(new Set(held.pushes.slice(1))).toEqual(new Set(['steady']));
    expect(good.ride.speed).toBeGreaterThan(slow.ride.speed + 0.5);
    expect(good.ride.speed).toBeGreaterThan(held.ride.speed + 1);
    expect(held.ride.speed).toBeGreaterThan(hammer.ride.speed + 0.5);
    expect(hammer.ride.speed - once.ride.speed).toBeLessThan(1);
  });

  test('a bit too soon still is a good push', () => {
    expect(go(START.beat - START.soon + 0.02, 1).pushes[1]).toBe('good');
  });

  test('the speed comes while the arms pull, not all at once', () => {
    const ride = new Ride(raised, ...gridOf(course));
    const start = new Start(ride);
    start.push();
    start.step(FRAME);
    expect(ride.speed).toBeLessThan(START.perfect * 0.1);
    for (let t = 0; t < START.first; t += FRAME) start.step(FRAME);
    expect(ride.speed).toBeCloseTo(START.perfect, 1);
  });

  test('holding the key before the signal makes the racer crouch, and leave with it', () => {
    const ride = new Ride(raised, ...gridOf(course));
    const start = new Start(ride);
    for (let t = 0; t < 1; t += FRAME) start.wait(FRAME, true);
    expect(ride.poles!.wind).toBeGreaterThan(0.9);
    expect([start.left, ride.speed]).toEqual([false, 0]);
    expect(start.step(FRAME, true)).toBe('perfect');
    expect(start.left).toBe(true);
  });

  test('whoever hesitates after the signal gets a normal push', () => {
    const start = new Start(new Ride(raised, ...gridOf(course)));
    for (let t = 0; t < START.quick + 0.1; t += FRAME) start.step(FRAME);
    expect(start.push()).toBe('good');
  });

  test('poles only help at the start', () => {
    const { start, ride } = go(START.beat + 0.03, START.seconds + 0.2);
    const { speed } = ride;
    expect(start.over).toBe(true);
    expect(start.push()).toBeNull();
    expect(ride.speed).toBe(speed);
  });

  test('the racer stands still until the first push, but not forever', () => {
    const ride = new Ride(raised, ...gridOf(course));
    const start = new Start(ride);
    for (let t = 0; t < START.patience - 0.5; t += FRAME) start.step(FRAME);
    expect([start.left, start.time, ride.speed]).toEqual([false, 0, 0]);
    for (let t = 0; t < 1; t += FRAME) start.step(FRAME);
    expect(start.left).toBe(true);
  });

  test('it is a level platform of snow with a ramp down to the slope', () => {
    const at = (ahead: number) => spotOn(course.path, course.start + ahead, 0);
    const level = (ahead: number) => resort.terrain.height(at(ahead).x, at(ahead).z) + hill(at(ahead));
    expect(level(-2)).toBeCloseTo(level(0), 1);
    expect(hill(at(0))).toBeGreaterThan(0.1);
    expect(hill(at(START.ramp + 1))).toBe(0);
    expect(hill(spotOn(course.path, course.start, START.foot + 1))).toBe(0);
  });
});
