import { describe, expect, it, test } from 'vitest';
import { BUILDINGS } from '../src/data/buildings';
import { type MountainId, MOUNTAINS } from '../src/data/mountains';
import { layoutOf } from '../src/sim/layout';
import { closest } from '../src/sim/network';
import { Resort } from '../src/sim/resort';
import { along } from '../src/sim/slope';
import { distance } from '../src/sim/terrain';
import { ramp, real, welcomeAll } from './helpers';

const start = (id: MountainId): Resort => {
  const place = real(id);
  const resort = new Resort(place.terrain, place.mountain.village, 5, 'bluebird', place);
  resort.business.money = 1e9;
  welcomeAll(resort);
  return resort;
};

test.each(Object.keys(MOUNTAINS) as MountainId[])('%s has streets with houses on free ground', id => {
  const { layout, land, village, road, terrain } = start(id);
  const [main] = layout.streets;
  expect(main.main).toBe(true);
  expect(main.path.at(-1)!.at).toBeGreaterThan(90);
  expect(layout.streets.length).toBeGreaterThan(1);
  for (const { path, half } of layout.streets) {
    for (let at = 40; at < path.at(-1)!.at; at += 5) {
      const p = along(path, at);
      expect(land!.houseNear(p, half)).toBeUndefined();
      expect(land!.at(p)).not.toBe('water');
    }
  }
  expect(layout.lots.length).toBeGreaterThan(11);
  layout.lots.forEach((lot, i) => {
    expect(land!.houseNear(lot.at, 10)).toBeUndefined();
    expect(closest(road, lot.at).away).toBeGreaterThan(18);
    for (const s of layout.streets) expect(closest(s.path, lot.at).away).toBeGreaterThan(s.half + 9);
    for (const other of layout.lots.slice(i + 1)) expect(distance(lot.at, other.at)).toBeGreaterThan(22);
    // The front door is on the side of a street.
    const front = { x: lot.at.x + Math.sin(lot.turn) * 10, z: lot.at.z + Math.cos(lot.turn) * 10 };
    expect([road, ...layout.streets.map(s => s.path)].some(path => closest(path, front).away < 20 && closest(path, front).away < closest(path, lot.at).away - 8)).toBe(true);
  });
  expect(distance(layout.church.at, village)).toBeCloseTo(50);
  // The same place always gets the same village.
  const copy = real(id);
  expect(layoutOf(copy.terrain, village, road, copy.land)).toEqual(layout);
  expect(terrain).not.toBe(copy.terrain);
});

describe('new buildings', () => {
  it.each(Object.keys(MOUNTAINS) as MountainId[])('line up along the main street of %s and face it', id => {
    const resort = start(id);
    const { path, half } = resort.layout.streets[0];
    let built = 0;
    for (const at of [90, 100, 110, 120]) {
      const p = along(path, at);
      // Asked for in the same place again, the next one moves past its neighbor.
      const plan = resort.addBuilding('rental', { x: p.x + 9, z: p.z + 4 });
      if (plan.problem) continue;
      built++;
      const b = resort.buildings.at(-1)!;
      expect(b.at).toEqual(plan.at);
      expect(closest(path, b.at).away).toBeCloseTo(half + BUILDINGS.rental.radius * 0.72, -1);
      const front = { x: b.at.x + Math.sin(b.turn) * 8, z: b.at.z + Math.cos(b.turn) * 8 };
      expect(closest(path, front).away).toBeLessThan(closest(path, b.at).away - 6);
    }
    expect(built).toBeGreaterThan(1);
  });

  it('stand exactly where they were asked for when no street is near', () => {
    const resort = new Resort(ramp(0.1), { x: 2000, z: 3000 }, 1, 'bluebird');
    resort.business.money = 1e9;
    const { layout, road } = resort;
    const away = (p: { x: number; z: number }) => Math.min(...[road, ...layout.streets.map(s => s.path)].map(path => closest(path, p).away));
    const spots = Array.from({ length: 24 }, (_, k) => ({ x: 2000 + Math.sin(k / 3.82) * 330, z: 3000 + Math.cos(k / 3.82) * 330 })).filter(p => away(p) > 90);
    expect(spots.length).toBeGreaterThan(4);
    for (const p of spots) expect(resort.planBuilding('restaurant', p)).toMatchObject({ at: p, problem: null });
  });

  it('stay where they are in a saved resort', () => {
    const resort = start('arosa');
    const p = along(resort.layout.streets[0].path, 100);
    resort.addBuilding('restaurant', p);
    const saved = resort.save();
    // From before there were streets.
    Object.assign(saved.buildings[0], { at: { ...p }, turn: 1 });
    const place = real('arosa');
    const again = Resort.load(place.terrain, place.mountain.village, 2, JSON.parse(JSON.stringify(saved)), place);
    expect(again.buildings[0]).toMatchObject({ at: p, turn: 1 });
  });
});
