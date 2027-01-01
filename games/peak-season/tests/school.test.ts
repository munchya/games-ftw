import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { ACCIDENT, FAVOR } from '../src/data/patrol';
import { SCHOOL } from '../src/data/school';
import { NIGHT } from '../src/data/weather';
import { Night } from '../src/sim/night';
import { Resort, STEP } from '../src/sim/resort';
import { type Lesson, placeOf, pointOf } from '../src/sim/school';
import { distance } from '../src/sim/terrain';
import { findSpot } from './bot';
import { ramp } from './helpers';

const { perKm } = ACCIDENT;
const { perKm: perKmSmall } = FAVOR;
beforeEach(() => void (ACCIDENT.perKm = FAVOR.perKm = 0));
afterEach(() => void ([ACCIDENT.perKm, FAVOR.perKm] = [perKm, perKmSmall]));

/** A gentle hill with one lift and an easy slope. */
function open(schools = 1): Resort {
  const resort = new Resort(ramp(0.12), { x: 2000, z: 3000 }, 3);
  resort.business.money = 1e9;
  resort.weather.restore({ sky: 'cloudy', left: 1e6, snow: 100, luck: 1 });
  expect(resort.addLift('chair', { x: 2000, z: 2900 }, { x: 2000, z: 1900 }).problem).toBeNull();
  expect(resort.addSlope([{ x: 2000, z: 1900 }, { x: 2600, z: 2400 }, { x: 2030, z: 2900 }]).problem).toBeNull();
  for (let i = 0; i < schools; i++) resort.addBuilding('school', findSpot(resort, 'school')!);
  return resort;
}
/** Without an evening. */
const run = (resort: Resort, seconds: number, each?: () => void) => {
  for (let i = 0; i < seconds / STEP; i++) {
    resort.business.weeks = 0;
    resort.step();
    each?.();
  }
};
const legOf = ({ legs }: Lesson) => legs[legs.length - 1];
const talking = ({ stop }: Lesson) => stop !== null && stop.left > 0 && stop.left < stop.seconds;

describe('classes', () => {
  test('a school sends out private lessons and groups of kids, two schools twice as many, and without one there are none', () => {
    for (const schools of [0, 1, 2]) {
      const resort = open(schools);
      run(resort, 30);
      const { lessons } = resort.school;
      expect(lessons.filter(l => l.kids)).toHaveLength(schools * SCHOOL.groups);
      expect(lessons.filter(l => !l.kids)).toHaveLength(schools * SCHOOL.alone);
      expect(lessons.every(l => l.legs.length > 0)).toBe(true);
      expect(lessons.every(l => (l.kids ? l.pupils >= SCHOOL.kids[0] && l.pupils <= SCHOOL.kids[1] : l.pupils === 1))).toBe(true);
    }
  });

  test('they ride up, ski down, stop at the edge to listen, and come back to the school for the next class', () => {
    const resort = open();
    const seen = new Map<number, Set<string>>();
    const rounds = new Map<number, number>();
    run(resort, 420, () => {
      for (const l of resort.school.lessons) {
        const all = seen.get(l.id) ?? seen.set(l.id, new Set()).get(l.id)!;
        if (legOf(l)) all.add(legOf(l).kind);
        if (talking(l)) all.add('talk');
        rounds.set(l.id, l.round);
      }
    });
    expect(seen.size).toBe(SCHOOL.alone + SCHOOL.groups);
    for (const all of seen.values()) expect([...all].sort()).toEqual(['ride', 'ski', 'talk', 'walk']);
    for (const round of rounds.values()) expect(round).toBeGreaterThan(1);
  });

  test('nobody in a class ever jumps, and the last one is close behind the first', () => {
    const resort = open();
    const last = new Map<string, { x: number; z: number }>();
    run(resort, 200, () => {
      for (const l of resort.school.lessons) for (const behind of [0, 12, 30]) {
        const key = `${l.id}|${behind}`;
        const place = placeOf(l, l.covered - behind);
        if (!place) { last.delete(key); continue; }
        const at = pointOf(place.leg, place.done);
        const before = last.get(key);
        if (before) expect(distance(at, before)).toBeLessThan(3);
        last.set(key, at);
      }
    });
    expect(last.size).toBeGreaterThan(0);
  });

  test('a talk takes some seconds, away from the ends, and others get room', () => {
    const resort = open();
    let talks = 0;
    run(resort, 200, () => {
      for (const l of resort.school.lessons) {
        if (!talking(l)) continue;
        talks++;
        const { stop } = l;
        const slope = resort.slopes.find(s => s.id === stop!.slope)!;
        expect(stop!.at).toBeGreaterThan(SCHOOL.ends - 1);
        expect(stop!.at).toBeLessThan(slope.length - SCHOOL.ends + 1);
        expect(l.says).not.toBe('');
        expect(resort.spotsOn(slope.id).some(s => Math.abs(s.at - stop!.at) < 5 && s.edge && s.much! > 0.9)).toBe(true);
      }
    });
    expect(talks * STEP).toBeGreaterThan(20);
  });

  test('guests, money and ratings are the same with them as without', () => {
    const [one, two] = [open(), open()];
    two.school.step = () => undefined;
    for (const resort of [one, two]) run(resort, 120);
    expect(one.business.money).toBe(two.business.money);
    expect(one.guests.map(g => [g.id, g.done, g.mood])).toEqual(two.guests.map(g => [g.id, g.done, g.mood]));
  });
});

describe('what can go wrong', () => {
  test('without an easy slope they stay inside', () => {
    const resort = open();
    resort.slopes[0].color = 'red';
    run(resort, 40);
    expect(resort.school.hasSlope).toBe(false);
    expect(resort.school.lessons.every(l => l.legs.length === 0)).toBe(true);
  });

  test.each(['slope', 'lift', 'school'] as const)('removing the %s while they are out', what => {
    const resort = open();
    run(resort, 70);
    const before = resort.school.lessons.length;
    resort.remove(what === 'slope' ? resort.slopes[0].id : what === 'lift' ? resort.lifts[0].id : resort.buildings.find(b => b.type === 'school')!.id);
    run(resort, 60);
    expect(resort.school.lessons).toHaveLength(what === 'school' ? 0 : before);
    expect(resort.school.lessons.every(l => l.legs.length === 0)).toBe(true);
  });

  test('building another slope disturbs nobody', () => {
    const resort = open();
    run(resort, 70);
    const before = resort.school.lessons.map(l => [l.id, l.covered, l.legs.length]);
    expect(resort.addSlope([{ x: 1980, z: 1900 }, { x: 1500, z: 2400 }, { x: 1980, z: 2900 }]).problem).toBeNull();
    expect(resort.school.lessons.map(l => [l.id, l.covered, l.legs.length])).toEqual(before);
    run(resort, 100);
    expect(resort.school.lessons.some(l => l.legs.length > 0)).toBe(true);
  });

  test('on a broken lift they wait', () => {
    const resort = open();
    const riding = () => resort.school.lessons.find(l => legOf(l)?.kind === 'ride');
    for (let i = 0; i < 100 / STEP && !riding(); i++) run(resort, STEP);
    const lesson = riding()!;
    run(resort, 1);
    resort.lifts[0].broken = 0;
    const { covered } = lesson;
    run(resort, 1);
    if (resort.lifts[0].broken !== null) expect(lesson.covered).toBe(covered);
  });

  test('at night nobody is out, and in the morning they come again', () => {
    const resort = open();
    run(resort, 70);
    resort.nightDue = true;
    const night = new Night(resort);
    for (let i = 0; i < (NIGHT.closing + 2) / STEP && !night.active; i++) night.step(STEP);
    expect(night.active).toBe(true);
    expect(resort.school.lessons.every(l => l.legs.length === 0)).toBe(true);
    for (let i = 0; i < 60 / STEP && resort.closing; i++) night.step(STEP);
    run(resort, 20);
    expect(resort.school.lessons.some(l => l.legs.length > 0)).toBe(true);
  });

  test('in a race nobody stops on that slope', () => {
    const resort = open();
    run(resort, 60);
    const { id } = resort.slopes[0];
    resort.patrol.race(id);
    resort.school.race(id);
    run(resort, 30, () => expect(resort.school.lessons.some(l => l.stop)).toBe(false));
  });
});
