import { expect, test } from 'vitest';
import { type MountainId, MOUNTAINS } from '../src/data/mountains';
import { meetings } from '../src/sim/nightlife';
import { Resort } from '../src/sim/resort';
import { distance } from '../src/sim/terrain';
import { roomOf, Townlife } from '../src/sim/townlife';
import { real } from './helpers';

const start = (id: MountainId) => {
  const place = real(id);
  const resort = new Resort(place.terrain, place.mountain.village, 5, 'bluebird', place);
  const life = new Townlife(place.land, place.terrain, resort.village, [{ x: resort.village.x + 70, z: resort.village.z + 40 }]);
  const square = meetings(resort, []);
  life.sync(resort, square, []);
  return { ...place, resort, life, square };
};

test.each(Object.keys(MOUNTAINS) as MountainId[])('locals are out everywhere people live in %s', id => {
  const { land, life, resort, square } = start(id);
  // Every house belongs to one quarter, and somebody lives in each quarter.
  expect(life.quarters.reduce((sum, q) => sum + q.houses.length, 0)).toBe(land.houses.length);
  for (const q of life.quarters) expect(life.locals.some(l => q.houses.includes(l.home))).toBe(true);
  expect(life.locals.length).toBeLessThanOrEqual(760);
  for (const m of life.open) {
    expect(land.houseNear(m.at, roomOf(m) * 0.9)).toBeUndefined();
    expect(land.at(m.at)).not.toBe('water');
  }

  // The square is busy as soon as the player arrives.
  expect(life.locals.filter(l => l.place && square.includes(l.place)).length).toBeGreaterThan(5);

  const seen = new Set<object>();
  const [last, doing, driven] = [new Map<object, { x: number; z: number }>(), new Set<string>(), new Set<object>()];
  let [out, looks] = [0, 0];
  for (let i = 0; i < 1800; i++) {
    life.step(0.05, true);
    for (const c of life.cars) if (c.path) driven.add(c);
    for (const l of life.locals) {
      const pose = life.poseOf(l);
      const before = last.get(l);
      if (pose) {
        out++;
        doing.add(pose.doing);
        // Nobody jumps from one place to another.
        if (before) expect(distance(pose, before)).toBeLessThan(2);
        last.set(l, pose);
        if (i % 40 === 0) for (const q of life.quarters) if (!seen.has(q) && q.houses.some(h => distance(h, pose) < 60)) seen.add(q);
      } else last.delete(l);
    }
    looks++;
    if (i % 200 === 0) {
      const seats = life.locals.flatMap(l => l.seat ?? []);
      expect(new Set(seats).size).toBe(seats.length);
    }
  }
  const part = out / looks / life.locals.length;
  expect(part).toBeGreaterThan(0.6);
  expect(seen.size / life.quarters.length).toBeGreaterThan(0.95);
  expect([...doing].sort()).toEqual(['running', 'sitting', 'skating', 'standing', 'walking']);
  expect(driven.size).toBeGreaterThan(0);

  // At night the square is for the guests' own plans.
  life.step(0.05, false);
  expect(life.locals.some(l => l.place && square.includes(l.place))).toBe(false);
  expect(resort.guests.length).toBe(0);
});

test('places make room for new buildings', () => {
  const { life, resort, square } = start('arosa');
  const before = life.open;
  const place = before.find(m => !resort.planBuilding('rental', m.at).problem)!;
  resort.business.money = 1e8;
  expect(resort.addBuilding('rental', place.at).problem).toBeNull();
  life.sync(resort, square, []);
  expect(life.open).not.toContain(place);
  expect(life.open.length).toBeGreaterThan(before.length - 6);
  expect(life.locals.some(l => l.place === place)).toBe(false);
});

test('not everybody looks for a way in the same picture', () => {
  const { life } = start('arosa');
  for (const local of life.locals) local.until = 0;
  const walks = () => life.locals.filter(l => l.walk).length;
  life.step(1 / 60, true);
  expect(walks()).toBeLessThanOrEqual(2);
  // A moment later they are all on their way.
  for (let i = 0; i < 60 * 8; i++) life.step(1 / 60, true);
  expect(walks()).toBeGreaterThan(100);
});
