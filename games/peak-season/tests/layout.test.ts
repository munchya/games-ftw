import { describe, expect, it, test } from 'vitest';
import { type MountainId, MOUNTAINS } from '../src/data/mountains';
import { boxOf, footprintOf, from, overlap } from '../src/sim/footprint';
import { layoutOf } from '../src/sim/layout';
import { closest } from '../src/sim/network';
import { Resort } from '../src/sim/resort';
import { along, type PathPoint } from '../src/sim/slope';
import { distance, type Point } from '../src/sim/terrain';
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
  /** Meters from the front of a building to the middle of a street, at its two corners. */
  const corners = (b: { type: 'rental' | 'restaurant' | 'budgetHotel'; style: number; at: Point; turn: number }, path: PathPoint[]) => {
    const [left, right, , front] = footprintOf(b.type, b.style);
    return [-left, right].map(x => closest(path, from(b.at, b.turn, x, front)).away);
  };

  it.each(Object.keys(MOUNTAINS) as MountainId[])('line up along the main street of %s and face it, wall to wall', id => {
    const resort = start(id);
    const { path, half } = resort.layout.streets[0];
    const row: Resort['buildings'] = [];
    for (const at of [90, 100, 110, 120]) {
      const p = along(path, at);
      // Asked for in the same place again, the next one moves past its neighbor.
      const plan = resort.addBuilding('rental', { x: p.x + 9, z: p.z + 4 });
      if (plan.problem) continue;
      const b = resort.buildings.at(-1)!;
      expect(b.at).toEqual(plan.at);
      const [one, two] = corners({ ...b, type: 'rental' }, path);
      if (Math.min(one, two) > half + 6) continue;
      row.push(b);
      // Both corners are at the side of the street, never on it.
      for (const away of [one, two]) expect(away).toBeGreaterThan(half - 1.5);
      expect(Math.abs(one - two)).toBeLessThan(6);
    }
    expect(row.length).toBeGreaterThan(1);
    row.forEach((a, i) => row.slice(i + 1).forEach(b => expect(overlap(boxOf(a), boxOf(b), 3.9)).toBe(false)));
  });

  it('line up along the whole road, not only next to the square', () => {
    const resort = start('stmoritz');
    const { road } = resort;
    let rows = 0;
    for (let at = 210; at < road.at(-1)!.at; at += 30) {
      const p = along(road, at);
      for (const type of ['restaurant', 'rental'] as const) {
        const plan = resort.planBuilding(type, { x: p.x + 22, z: p.z + 14 });
        if (plan.problem || closest(road, plan.at).away > 45) continue;
        rows++;
        const front = { x: plan.at.x + Math.sin(plan.turn) * 8, z: plan.at.z + Math.cos(plan.turn) * 8 };
        const other = [...resort.layout.streets.map(s => s.path), road].map(path => closest(path, plan.at).away - closest(path, front).away);
        // Eight steps out of the door are eight steps closer to a street; real streets of the town count, too.
        if (Math.max(...other) < 7) expect(resort.land!.laneNear(front, 30) || resort.land!.roadNear(front, 30)).toBe(true);
      }
    }
    expect(rows).toBeGreaterThan(5);
  });

  it('stand exactly where they were asked for when no street is near', () => {
    const resort = new Resort(ramp(0.1), { x: 2000, z: 3000 }, 1, 'bluebird');
    resort.business.money = 1e9;
    const { layout, road } = resort;
    const away = (p: Point) => Math.min(...[road, ...layout.streets.map(s => s.path)].map(path => closest(path, p).away));
    const spots = Array.from({ length: 24 }, (_, k) => ({ x: 2000 + Math.sin(k / 3.82) * 330, z: 3000 + Math.cos(k / 3.82) * 330 })).filter(p => away(p) > 90);
    expect(spots.length).toBeGreaterThan(4);
    for (const p of spots) expect(resort.planBuilding('restaurant', p)).toMatchObject({ at: p, problem: null });
  });

  it('of an older saved resort turn to their street and move into line, once', () => {
    const resort = start('arosa');
    const p = along(resort.layout.streets[0].path, 100);
    resort.addBuilding('restaurant', p);
    const saved = resort.save();
    // From before there were streets: a bit off, and turned away.
    const [b] = saved.buildings;
    const [at, turn] = [{ x: b.at.x + 9, z: b.at.z - 7 }, b.turn + 1.4];
    Object.assign(b, { at, turn });
    const place = real('arosa');
    const load = () => Resort.load(place.terrain, place.mountain.village, 2, JSON.parse(JSON.stringify(saved)), place).buildings[0];
    // This one was saved after it lined up.
    expect(load()).toMatchObject({ at, turn });
    delete saved.lined;
    const moved = load();
    expect(distance(moved.at, at)).toBeLessThan(45);
    const street = resort.layout.streets.reduce((x, y) => (closest(y.path, moved.at).away < closest(x.path, moved.at).away ? y : x));
    for (const away of corners({ ...moved, type: 'restaurant' }, street.path)) expect(Math.abs(away - street.half)).toBeLessThan(6);
  });
});

test('nothing is built right in front of a door', () => {
  const resort = new Resort(ramp(0.1), { x: 2000, z: 3000 }, 1, 'bluebird');
  resort.business.money = 1e9;
  const away = (p: Point) => Math.min(...[resort.road, ...resort.layout.streets.map(s => s.path)].map(path => closest(path, p).away));
  const spot = Array.from({ length: 24 }, (_, k) => ({ x: 2000 + Math.sin(k / 3.82) * 330, z: 3000 + Math.cos(k / 3.82) * 330 })).find(p => away(p) > 110)!;
  expect(resort.addBuilding('restaurant', spot).problem).toBeNull();
  const [b] = resort.buildings;
  const plan = (far: number) => resort.planBuilding('rental', from(b.at, b.turn, 0, far)).problem;
  expect(plan(37)).toBe('Leave room in front of the door');
  expect(plan(60)).toBeNull();
});
