import { describe, expect, it, test } from 'vitest';
import { type MountainId, MOUNTAINS } from '../src/data/mountains';
import { awayFromBox } from '../src/sim/footprint';
import { goneFrom, layoutOf } from '../src/sim/layout';
import { slopeAt } from '../src/sim/network';
import { Resort, STEP } from '../src/sim/resort';
import { along } from '../src/sim/slope';
import { distance, type Point } from '../src/sim/terrain';
import { carryOut, findSpot } from './bot';
import { ramp, real, welcomeAll } from './helpers';
import { TRAILS } from './trails';

const start = (id: MountainId): Resort => {
  const place = real(id);
  const resort = new Resort(place.terrain, place.mountain.village, 5, 'bluebird', place);
  resort.business.money = 1e9;
  welcomeAll(resort);
  return resort;
};

/** The parts of a way that lead through a house, in meters, without the last steps out of a door and in at one. */
function inside(resort: Resort, way: Point[]): number {
  let through = 0;
  const gone = goneFrom(resort);
  const [a, b] = [way[0], way[way.length - 1]];
  const own = resort.walks.boxes.filter(o => awayFromBox(o, a) === 0 || awayFromBox(o, b) === 0);
  for (let i = 1; i < way.length; i++) {
    const far = distance(way[i - 1], way[i]);
    for (let d = 0; d < far; d += 1) {
      const p = { x: way[i - 1].x + ((way[i].x - way[i - 1].x) * d) / far, z: way[i - 1].z + ((way[i].z - way[i - 1].z) * d) / far };
      const house = resort.land?.houseNear(p, 0.01);
      if (resort.walks.boxes.some(o => !own.includes(o) && awayFromBox(o, p) === 0) || (house && !gone(house))) through++;
    }
  }
  return through;
}

test.each(Object.keys(MOUNTAINS) as MountainId[])('people walk around the houses of %s', id => {
  const resort = start(id);
  for (const type of ['restaurant', 'rental', 'budgetHotel', 'bar'] as const) {
    const at = findSpot(resort, type);
    if (at) resort.addBuilding(type, at);
  }
  const { village, walks } = resort;
  expect(walks.boxes.length).toBeGreaterThan(10);
  let straight = 0;
  let longest = 0;
  const goals = [...Array.from({ length: 24 }, (_, k) => ({ x: village.x + Math.sin(k / 3.82) * 210, z: village.z + Math.cos(k / 3.82) * 210 })), ...resort.buildings.map(b => b.at)]
    // Nobody wants to go into a lake or into someone's house.
    .filter(p => resort.land!.at(p) !== 'water' && !resort.land!.houseNear(p, 6) && !(walks.boxes.some(o => awayFromBox(o, p) < 5) && !resort.buildings.some(b => b.at === p)));
  expect(goals.length).toBeGreaterThan(8);
  for (const goal of goals) {
    straight += inside(resort, [village, goal]);
    const way = walks.route(village, goal);
    expect(way[0]).toEqual(village);
    expect(way[way.length - 1]).toEqual(goal);
    expect(inside(resort, way), `${Math.round(goal.x)} ${Math.round(goal.z)}`).toBe(0);
    longest = Math.max(longest, way.slice(1).reduce((sum, p, i) => sum + distance(p, way[i]), 0) / distance(village, goal));
  }
  // It would have been a way through houses, and nobody goes all around the village.
  expect(straight).toBeGreaterThan(0);
  expect(longest).toBeLessThan(3);
});

test('a guest never stands inside a house on the way, and goes in at the door', () => {
  const resort = start('stmoritz');
  for (const order of TRAILS.stmoritz.slice(0, 4)) carryOut(resort, order);
  for (const type of ['restaurant', 'rental', 'budgetHotel', 'housing', 'restaurant'] as const) {
    const at = findSpot(resort, type);
    if (at) resort.addBuilding(type, at);
  }
  let seen = 0;
  for (let i = 0; i < 150 / STEP; i++) {
    resort.step();
    for (const g of resort.guests) {
      if (g.doing !== 'walking' || g.bus) continue;
      seen++;
      const box = resort.walks.boxes.find(o => awayFromBox(o, g.at) === 0);
      if (!box) continue;
      // They live or eat here, or have just eaten.
      const own = resort.buildings.find(b => distance(b.at, box) < 6);
      expect(own, `guest ${g.id} at ${g.at.x} ${g.at.z}`).toBeDefined();
      // Only behind the front door.
      const [dx, dz] = [g.at.x - own!.at.x, g.at.z - own!.at.z];
      expect(Math.abs(dx * Math.cos(own!.turn) - dz * Math.sin(own!.turn))).toBeLessThan(4);
      expect(dx * Math.sin(own!.turn) + dz * Math.cos(own!.turn)).toBeGreaterThan(-3);
    }
  }
  expect(seen).toBeGreaterThan(500);
});

describe('queues', () => {
  it('stand beside a house, not in it', () => {
    const resort = start('stmoritz');
    const { village } = resort;
    // Straight behind this lift is an old house.
    const [lot] = resort.layout.lots;
    const away = distance(lot.at, village);
    const out = { x: (lot.at.x - village.x) / away, z: (lot.at.z - village.z) / away };
    const lift = { bottom: { x: lot.at.x + out.x * 45, z: lot.at.z + out.z * 45 }, top: { x: lot.at.x + out.x * 700, z: lot.at.z + out.z * 700 }, length: 655 };
    const spots = Array.from({ length: 20 }, (_, k) => resort.walks.inLine(lift, k));
    for (const p of spots) expect(resort.walks.boxes.every(o => awayFromBox(o, p) > 0)).toBe(true);
    for (const p of spots) expect(distance(p, lift.bottom)).toBeGreaterThan(15);
  });
});

describe('clicking on a slope', () => {
  const resort = new Resort(ramp(0.2), { x: 2000, z: 3000 }, 1, 'bluebird');
  resort.business.money = 1e9;
  resort.addLift('chair', { x: 2000, z: 2900 }, { x: 2000, z: 1900 });
  resort.addSlope([{ x: 2040, z: 1900 }, { x: 2400, z: 2500 }, { x: 2130, z: 2900 }], 60);
  const [slope] = resort.slopes;

  it('works from one side to the other, all the way down', () => {
    for (let at = 20; at < slope.length - 20; at += 25) {
      const [p, a, b] = [along(slope.path, at), along(slope.path, at - 8), along(slope.path, at + 8)];
      const run = distance(a, b);
      for (const side of [-0.95, -0.5, 0, 0.5, 0.95]) {
        const away = (side * slope.width) / 2;
        expect(slopeAt(resort.slopes, { x: p.x - ((b.z - a.z) / run) * away, z: p.z + ((b.x - a.x) / run) * away })?.id).toBe(slope.id);
      }
      const far = slope.width / 2 + 12;
      expect(slopeAt(resort.slopes, { x: p.x - ((b.z - a.z) / run) * far, z: p.z + ((b.x - a.x) / run) * far })).toBeNull();
    }
  });
});

it('knows the layout without a map, too', () => {
  const resort = new Resort(ramp(0.1), { x: 2000, z: 3000 }, 1, 'bluebird');
  expect(layoutOf(resort.terrain, resort.village, resort.road, null).lots.length).toBeGreaterThan(5);
  const [lot] = resort.layout.lots;
  const beyond = { x: lot.at.x * 2 - resort.village.x, z: lot.at.z * 2 - resort.village.z };
  expect(inside(resort, resort.walks.route(resort.village, beyond))).toBe(0);
});
