import { describe, expect, test } from 'vitest';
import { KOPAONIK, type MountainId, MOUNTAINS } from '../src/data/mountains';
import { CROWD } from '../src/data/guests';
import { Land } from '../src/sim/land';
import { Resort, STEP } from '../src/sim/resort';
import { distance } from '../src/sim/terrain';
import { ramp, real } from './helpers';

const village = { x: 1000, z: 4000 };
/** Thirty houses 2.5 km from the square, and a lonely hut higher up. */
const town = Array.from({ length: 30 }, (_, i) => [3400 + (i % 5) * 40, 4050 + Math.floor(i / 5) * 40, 12, 10, 0, 2, 0]).flat();
function open(): Resort {
  const map = { road: [1000, 4000, 1000, 5000], main: [], small: [], rails: [], streams: [], houses: [...town, 3400, 1500, 12, 10, 0, 2, 0], wild: [], peaks: [], lakes: [] } as ConstructorParameters<typeof Land>[2];
  const resort = new Resort(ramp(0.2), village, 1, 'bluebird', { mountain: KOPAONIK, land: new Land(new Uint8Array(100 * 100), 5000, map) });
  resort.business.money = 1e9;
  return resort;
}

describe('the village', () => {
  test('is where houses stand together, but not at a lonely hut', () => {
    const { area } = open();
    expect(area.has(village)).toBe(true);
    expect(area.has({ x: 3480, z: 4000 })).toBe(true);
    expect(area.has({ x: 2300, z: 4000 })).toBe(false);
    expect(area.has({ x: 3400, z: 1500 })).toBe(false);
    expect(open().planBuilding('rental', { x: 3480, z: 3970 }).problem).toBeNull();
    expect(open().planBuilding('rental', { x: 2300, z: 4000 }).problem).toMatch(/orange line/);
  });

  test('grows when something is built near its border, and shrinks again without it', () => {
    const resort = open();
    const further = { x: 1620, z: 4000 };
    expect(resort.planBuilding('rental', further).problem).toMatch(/orange line/);
    expect(resort.addBuilding('restaurant', { x: 1450, z: 4000 }).problem).toBeNull();
    expect(resort.planBuilding('rental', further).problem).toBeNull();
    resort.remove(resort.buildings[0].id);
    expect(resort.area.has(further)).toBe(false);
  });

  test('a lift and slope that start and end among the houses work, far from the square', () => {
    const resort = open();
    const base = { x: 3480, z: 3960 };
    expect(resort.addLift('chair', base, { x: 3480, z: 3000 }).problem).toBeNull();
    expect(resort.addSlope([{ x: 3500, z: 3000 }, { x: 3800, z: 3500 }, { x: 3500, z: 3950 }]).problem).toBeNull();
    expect(resort.network.problems.size).toBe(0);
    // A hotel by the square: its guests take the bus.
    for (const type of ['housing', 'budgetHotel'] as const) expect(resort.addBuilding(type, { x: type === 'housing' ? 1150 : 1000, z: 4150 }).problem).toBeNull();
    let rode = false;
    // Until shortly before the first evening, when people go home.
    for (let i = 0; i < 125 / STEP; i++) {
      resort.step();
      rode ||= resort.guests.some(g => g.bus);
    }
    expect(rode).toBe(true);
    expect(resort.guests.length).toBeGreaterThan(20);
    expect(resort.slopes[0].skiers).toBeGreaterThan(0);
    // Day guests start close to the lift instead of crossing the valley on foot.
    for (const g of resort.guests) if (!g.bus && g.doing === 'walking' && g.hotel === null) expect(distance(g.at, base)).toBeLessThan(CROWD.bus.from + 100);
  });

  test('a slope that ends at a lift nobody can reach says so', () => {
    const resort = open();
    resort.addLift('chair', { x: 2300, z: 3400 }, { x: 2300, z: 2500 });
    resort.addSlope([{ x: 2310, z: 2500 }, { x: 2600, z: 3000 }, { x: 2320, z: 3395 }]);
    expect([...resort.network.problems.values()].join()).toMatch(/Start that lift inside the orange line/);
  });
});

test.each(Object.keys(MOUNTAINS) as MountainId[])('on %s almost all houses outside the wild are in the village', id => {
  const { mountain, terrain, land } = real(id);
  const { area } = new Resort(terrain, mountain.village, 1, 'boss', { mountain, land });
  expect(land.houses.filter(h => area.has(h)).length / land.houses.length).toBeGreaterThan(0.7);
});
