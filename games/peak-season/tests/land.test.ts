import { describe, expect, test } from 'vitest';
import { LAND_COSTS } from '../src/data/money';
import { KOPAONIK, type MountainId, MOUNTAINS, OLD_VILLAGE } from '../src/data/mountains';
import { describeGround, GROUND, type Ground, Land, type MapFile } from '../src/sim/land';
import { Resort, villageOf } from '../src/sim/resort';
import { distance } from '../src/sim/terrain';
import { ramp, real } from './helpers';

const village = { x: 2000, z: 3000 };
const EMPTY: MapFile = { road: [2000, 3000, 2000, 5000], main: [], small: [], rails: [], streams: [], houses: [], wild: [], peaks: [], lakes: [] };

/** A 5 km slope with one kind of ground between z = 2200 and 2500, and open snow everywhere else. */
function open(ground: Ground, map: Partial<MapFile> = {}): Resort {
  const kinds = Uint8Array.from({ length: 100 * 100 }, (_, i) => (Math.floor(i / 100) >= 44 && Math.floor(i / 100) < 50 ? GROUND.indexOf(ground) : 0));
  const resort = new Resort(ramp(0.2), village, 1, 'boss', { mountain: KOPAONIK, land: new Land(kinds, 5000, { ...EMPTY, ...map }) });
  resort.business.money = 1e9;
  return resort;
}
const slope = (r: Resort) => r.planSlope([{ x: 2000, z: 1900 }, { x: 2060, z: 2400 }, { x: 2000, z: 2900 }]);
const chair = (r: Resort) => r.planLift('chair', { x: 2000, z: 2900 }, { x: 2000, z: 1900 });
const button = (r: Resort) => r.planLift('button', { x: 2000, z: 2900 }, { x: 2000, z: 2000 });

describe('obstacles', () => {
  test('lakes, cliffs and wildlife areas stop slopes and button lifts, but chairs pass over cliffs', () => {
    for (const [ground, why] of [['water', /lake/], ['rock', /Cliffs/], ['wild', /wildlife/]] as const) {
      const resort = open(ground);
      expect(slope(resort).problem).toMatch(why);
      expect(button(resort).problem).toMatch(why);
    }
    expect(chair(open('rock')).problem).toBeNull();
    // 300 m of water is too far between two towers.
    expect(chair(open('water')).problem).toMatch(/too wide/);
    expect(open('wild').planLift('chair', { x: 2000, z: 2900 }, { x: 2000, z: 2300 }).problem).toMatch(/wildlife/);
  });

  test('forest and loose rock can be cleared, for money', () => {
    const [free, forest, scree] = (['open', 'forest', 'scree'] as const).map(g => {
      const resort = open(g);
      const plan = slope(resort);
      expect(plan.problem).toBeNull();
      return resort.slopeCost(plan);
    });
    expect(forest - free).toBeGreaterThan(300 * 30 * LAND_COSTS.forest * 0.9);
    expect(scree).toBeGreaterThan(forest);
    const resort = open('forest');
    const before = resort.business.money;
    resort.addSlope([{ x: 2000, z: 1900 }, { x: 2060, z: 2400 }, { x: 2000, z: 2900 }]);
    expect(before - resort.business.money).toBe(forest);
  });

  test('roads and streams need a crossing, and houses are in the way', () => {
    const across = [1000, 2350, 3000, 2350];
    const plain = open('open');
    const cost = (r: Resort) => r.slopeCost(slope(r));
    const road = open('open', { main: [across] });
    const stream = open('open', { streams: [across] });
    expect([slope(road).work!.roads, slope(stream).work!.streams]).toEqual([1, 1]);
    expect(cost(road) - cost(plain)).toBe(LAND_COSTS.road);
    expect(cost(stream) - cost(plain)).toBe(LAND_COSTS.stream);
    expect(slope(open('open', { houses: [2050, 2350, 14, 12, 0, 2, 0] })).problem).toMatch(/Houses/);
    const home = open('open', { houses: [2100, 3120, 14, 12, 0, 2, 0], main: [[2200, 3000, 2200, 3300]], streams: [[1900, 3000, 1900, 3300]] });
    const why = (x: number, z: number) => home.planBuilding('rental', { x, z }).problem;
    expect(why(2100, 3120)).toMatch(/house/);
    // Right beside the road instead of on it.
    const beside = home.planBuilding('rental', { x: 2200, z: 3130 });
    expect(beside.problem).toBeNull();
    expect(Math.abs(beside.at.x - 2200)).toBeGreaterThan(20);
    expect(Math.abs(beside.at.z - 3130)).toBeLessThan(5);
    expect(why(1900, 3130)).toMatch(/stream/);
    expect(why(2000, 3130)).toBeNull();
  });
});

describe.each(Object.keys(MOUNTAINS) as MountainId[])('the map of %s', id => {
  const { mountain, terrain, land } = real(id);

  test('fits its mountain', () => {
    expect(land.kinds).toHaveLength(512 * 512);
    const [x, z] = land.map.road;
    expect(distance({ x, z }, mountain.village)).toBeLessThan(2);
    const [ex, ez] = land.map.road.slice(-2);
    expect(Math.min(ex, ez, terrain.size - ex, terrain.size - ez)).toBeLessThan(60);
    expect(terrain.grade(mountain.village.x, mountain.village.z)).toBeLessThan(mountain.buildingGrade);
    expect(land.houses.length).toBeGreaterThan(50);
    expect(land.map.peaks.length).toBeGreaterThan(0);
  });

  test('has real obstacles, and leaves enough room to build', () => {
    const share = (...kinds: Ground[]) => land.kinds.filter(k => kinds.includes(GROUND[k])).length / land.kinds.length;
    const blocked = share('rock', 'water', 'wild');
    expect(blocked).toBeGreaterThan(0.02);
    expect(blocked).toBeLessThan(0.45);
    expect(share('forest')).toBeGreaterThan(0.04);
    const [wx, wz] = land.map.wild;
    expect(describeGround(land, { x: wx, z: wz })).toBe('Wildlife area');
  });
});

test('older saved resorts keep their village', () => {
  expect(villageOf(KOPAONIK, {})).toEqual(OLD_VILLAGE);
  expect(villageOf(KOPAONIK, { village: KOPAONIK.village })).toEqual(KOPAONIK.village);
  expect(villageOf(MOUNTAINS.arosa, {})).toEqual(MOUNTAINS.arosa.village);
});

test('an older Kopaonik resort has no wildlife area next door', () => {
  const { land } = real('kopaonik');
  for (let x = -1100; x <= 1100; x += 50) for (let z = -1100; z <= 1100; z += 50) expect(land.at({ x: OLD_VILLAGE.x + x, z: OLD_VILLAGE.z + z })).not.toBe('wild');
});
