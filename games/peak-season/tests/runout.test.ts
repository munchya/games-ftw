import { describe, expect, it } from 'vitest';
import { RACE_KINDS, RACES, RUNOUT } from '../src/data/race';
import { Arena, sidesAt } from '../src/sim/runout';
import { courseOn, type InTheWay, spotOn } from '../src/sim/race';
import { Resort } from '../src/sim/resort';
import { Ride, rideWorld } from '../src/sim/ride';
import { distance } from '../src/sim/terrain';
import { ramp } from './helpers';

function open(grade: number) {
  const resort = new Resort(ramp(grade), { x: 2000, z: 3900 }, 3);
  resort.business.money = 1e8;
  expect(resort.addSlope([{ x: 2000, z: 2100 }, { x: 2300, z: 2600 }, { x: 1900, z: 3100 }, { x: 2030, z: 3800 }]).problem).toBeNull();
  return { resort, slope: resort.slopes[0] };
}
const { resort, slope } = open(0.25);
const plain = rideWorld(resort, () => null);
/** A lift right behind the end of the slope, as most people build it. */
const station: InTheWay = { ...spotOn(slope.path, slope.length, 0), r: 24 };
const STEP = 1 / 120;

describe.each(RACE_KINDS)('behind the finish of a %s', kind => {
  const course = courseOn(slope, kind, [station]);
  const room = course.runout!;
  const arena = new Arena(course.path, room);
  const world = arena.into(plain);
  /** From the finish on, at a speed in meters per second. */
  const go = (speed: number, aside = 0, turn = 0) => {
    const ride = new Ride(world, spotOn(course.path, course.finish, aside), spotOn(course.path, course.finish + 10, aside + Math.tan(turn) * 10));
    [ride.vx, ride.vz] = [Math.sin(ride.heading) * speed, Math.cos(ride.heading) * speed];
    return ride;
  };

  it('there is a lot of room, and the lift stands outside of it', () => {
    expect(room.end - course.finish).toBeCloseTo(RUNOUT.long[kind]);
    for (const { at, left, right } of room.sides) for (const aside of [-left, 0, right]) expect(distance(spotOn(course.path, at, aside), station)).toBeGreaterThan(station.r!);
    expect(course.finish - course.start).toBeGreaterThan(RACES[kind].least * 0.5);
  });

  it('racers who brake stop before the cushions', () => {
    for (const speed of kind === 'slalom' ? [12, 18, 24] : [20, 32, 44]) {
      const ride = go(speed);
      for (let t = 0; t < 20 && ride.speed > 0.5; t += STEP) ride.step({ steer: 0, tuck: false, brake: true, jump: false }, STEP);
      expect(ride.speed, `${speed}`).toBeLessThanOrEqual(0.5);
      expect(arena.deep(ride), `${speed}`).toBe(0);
    }
  });

  it('whoever does not brake is caught by cushions and nets, without a fall and without getting out', () => {
    for (const [aside, turn] of [[0, 0], [3, 0.5], [-3, -0.9], [0, 1.2]]) {
      const ride = go(kind === 'slalom' ? 22 : 45, aside, turn);
      for (let t = 0; t < 12; t += STEP) {
        ride.step({ steer: 0, tuck: false, brake: false, jump: false }, STEP);
        const spot = arena.where(ride);
        if (!spot || spot.at < course.finish - 5) break;
        const { left, right } = sidesAt(room, spot.at);
        expect(spot.at).toBeLessThan(room.end + RUNOUT.sink + 0.4);
        expect(spot.aside).toBeGreaterThan(-left - 0.5);
        expect(spot.aside).toBeLessThan(right + 0.5);
      }
      expect(ride.falls).toBe(0);
    }
  });

  it('nets go around something at the side, and everything moves up for something in the middle', () => {
    const post = { ...spotOn(slope.path, room.end - 20, slope.width / 2 - 3), r: 1 };
    const beside = courseOn(slope, kind, [station, post]).runout!;
    expect(beside.end).toBeCloseTo(room.end);
    expect(sidesAt(beside, room.end - 20).right).toBeLessThan(slope.width / 2 - 5);
    const tower = spotOn(slope.path, room.end - 20, 0);
    const above = courseOn(slope, kind, [station, tower]);
    expect(above.runout!.end).toBeLessThan(room.end - 20);
    expect(above.finish).toBeLessThan(course.finish);
  });
});
