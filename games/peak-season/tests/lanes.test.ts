import { describe, expect, it, test } from 'vitest';
import { type MountainId, MOUNTAINS } from '../src/data/mountains';
import { STREET } from '../src/data/street';
import { OLD_HOUSE } from '../src/data/footprints';
import { WEEK } from '../src/data/money';
import { linesOf } from '../src/sim/building';
import { awayFromBox, boxAt, boxOf } from '../src/sim/footprint';
import { closest } from '../src/sim/network';
import { Resort, STEP } from '../src/sim/resort';
import { along } from '../src/sim/slope';
import { distance, type Point } from '../src/sim/terrain';
import { Townlife } from '../src/sim/townlife';
import { made, ramp, real, welcomeAll } from './helpers';

const start = (id: MountainId): Resort => {
  const place = real(id);
  const resort = new Resort(place.terrain, place.mountain.village, 5, 'bluebird', place);
  resort.business.money = 1e9;
  welcomeAll(resort);
  return resort;
};
const VILLAGE = { x: 2000, z: 3000 };
const plain = (): Resort => {
  const resort = new Resort(ramp(0.06), VILLAGE, 1, 'bluebird');
  resort.business.money = 1e9;
  return resort;
};
const away = (from: Point, turn: number, far: number): Point => ({ x: from.x + Math.sin(turn) * far, z: from.z + Math.cos(turn) * far });
const turns = Array.from({ length: 32 }, (_, i) => (i / 32) * Math.PI * 2);
/** Ways for a new street from the end of an old one, or from the square. */
const ways = (resort: Resort, far = 200): Point[][] =>
  [...resort.layout.streets.map(s => s.path[s.path.length - 1]), resort.village].flatMap(from => turns.map(t => [from, away(from, t, far)]));
const build = (resort: Resort, far = 200) => {
  const points = ways(resort, far).find(w => !resort.planStreet(w).problem)!;
  expect(points).toBeDefined();
  expect(resort.addStreet(points).problem).toBeNull();
  return resort.streets[resort.streets.length - 1];
};
const weeks = (resort: Resort, count: number) => {
  for (let i = 0; i < (count * WEEK) / STEP; i++) resort.step();
};

test.each(Object.keys(MOUNTAINS) as MountainId[])('%s has room for a new street, and buildings line up along it', id => {
  const resort = start(id);
  const street = build(resort);
  expect(resort.layout.streets.map(s => s.path)).toContain(street.path);
  let rows = 0;
  for (let at = 50; at < street.length - 20; at += 30) {
    for (const side of [-1, 1]) {
      const [p, q] = [along(street.path, at), along(street.path, at + 4)];
      const run = distance(p, q);
      const plan = resort.planBuilding('rental', { x: p.x - ((q.z - p.z) / run) * side * 22, z: p.z + ((q.x - p.x) / run) * side * 22 });
      if (plan.problem) continue;
      const box = boxOf({ type: 'rental', at: plan.at, turn: plan.turn });
      const near = Math.min(...street.path.map(s => awayFromBox(box, s)));
      if (near > street.half - 1 && near < street.half + 6) rows++;
    }
  }
  expect(rows).toBeGreaterThan(1);
}, 30_000);

describe('a new street', () => {
  it('starts on a street, a road or the square', () => {
    const resort = plain();
    const far = turns.map(t => away(VILLAGE, t, 330)).find(p => [resort.road, ...resort.layout.streets.map(s => s.path)].every(path => closest(path, p).away > 90))!;
    expect(resort.planStreet([far, { x: far.x + 120, z: far.z }]).problem).toMatch(/^Start on/);
    const main = resort.layout.streets[0].path;
    const p = along(main, 120);
    const plan = resort.planStreet([{ x: p.x + 5, z: p.z + 5 }, { x: p.x + 150, z: p.z }]);
    expect(closest(main, plan.path[0]).away).toBeLessThan(0.5);
  });

  it('costs money by the meter, and gives back half', () => {
    const resort = plain();
    const before = resort.business.money;
    const street = build(resort);
    expect(before - resort.business.money).toBe(street.price);
    expect(street.price).toBeGreaterThan(STREET.perMeter * 100);
    expect(resort.remove(street.id)).toBe(true);
    expect(resort.streets).toHaveLength(0);
    expect(resort.business.money).toBe(before - street.price / 2);
    resort.business.money = 100;
    expect(ways(resort).map(w => resort.planStreet(w).problem)).toContain('Not enough money');
  });

  it('crosses a road without paying for a bridge', () => {
    const resort = start('kopaonik');
    const crossing = ways(resort, 300).map(w => resort.planStreet(w)).filter(p => !p.problem && p.path.some((q, i) => i > 6 && i < p.path.length - 6 && (resort.land!.roadNear(q, 6) || closest(resort.road, q).away < 5)));
    expect(crossing.length).toBeGreaterThan(0);
    for (const p of crossing) expect(p.work!.roads).toBe(0);
  });

  it('can’t be too short, too long or too steep', () => {
    const resort = plain();
    const [from, to] = ways(resort).find(w => !resort.planStreet(w).problem)!;
    const turn = Math.atan2(to.x - from.x, to.z - from.z);
    expect(resort.planStreet([from, away(from, turn, 30)]).problem).toMatch(/^Too short/);
    expect(resort.planStreet([from, away(from, turn, 900)]).problem).toMatch(/^Too long/);
    const hill = new Resort(made((_x, z) => 1000 + Math.max(0, 2900 - z) * 0.5), VILLAGE, 1, 'bluebird');
    hill.business.money = 1e9;
    expect(hill.planStreet([VILLAGE, { x: 2000, z: 2780 }]).problem).toMatch(/^Too steep/);
  });

  it('keeps off slopes, lifts and buildings, and does not run beside another street', () => {
    const resort = plain();
    const free = ways(resort).filter(w => !resort.planStreet(w).problem);
    const [from, to] = free[0];
    const middle = { x: (from.x + to.x) / 2, z: (from.z + to.z) / 2 };
    const hotel = plain();
    expect(hotel.addBuilding('budgetHotel', middle).problem).toBeNull();
    const [b] = hotel.buildings;
    expect(hotel.planStreet([from, b.at, away(b.at, 0, 80)]).problem).toMatch(/in the way|too tight/);
    const across = Math.atan2(to.x - from.x, to.z - from.z) + Math.PI / 2;
    const lift = plain();
    const ends = [away(middle, across, 260), away(middle, across, -260)].sort((a, c) => a.z - c.z);
    lift.lifts.push({ bottom: ends[1], top: ends[0], length: 520 } as never);
    expect(lift.planStreet([from, to]).problem).toBe('A lift is in the way');
    const main = resort.layout.streets[0].path;
    const beside = [0, 60, 140].map(d => away(along(main, d + 40), Math.atan2(along(main, 60).x - VILLAGE.x, along(main, 60).z - VILLAGE.z) + Math.PI / 2, d ? 8 : 0));
    expect(resort.planStreet(beside).problem).toBe('There is a street here already');
  });

  it('pushes the border of the village out, so the next one can go on from its end', () => {
    const resort = plain();
    const [from, to] = ways(resort, 400).find(w => !resort.planStreet(w).problem && !resort.area.has(away(w[1], Math.atan2(w[1].x - w[0].x, w[1].z - w[0].z), 60)))!;
    const turn = Math.atan2(to.x - from.x, to.z - from.z);
    resort.addStreet([from, to]);
    expect(resort.area.has(away(to, turn, 60))).toBe(true);
    const next = [to, away(to, turn, 150)];
    expect(resort.planStreet(next).problem).toBeNull();
    resort.addStreet(next);
    const [first, second] = resort.streets;
    expect(resort.keepReason(first.id)).toBe('Another street starts here');
    expect(resort.remove(first.id)).toBe(false);
    expect(resort.remove(second.id)).toBe(true);
    expect(resort.remove(first.id)).toBe(true);
  });

  it('stays while a building stands along it', () => {
    const resort = plain();
    const street = build(resort);
    const p = along(street.path, street.length - 40);
    const plan = resort.addBuilding('restaurant', { x: p.x + 14, z: p.z + 14 });
    expect(plan.problem).toBeNull();
    expect(resort.keepReason(street.id)).toBe('The restaurant stands along it');
    resort.remove(resort.buildings[0].id);
    expect(resort.keepReason(street.id)).toBeNull();
  });
});

describe('the houses along it', () => {
  it('move in over four weeks, stand clear of each other, and make way for buildings', () => {
    const resort = plain();
    const street = build(resort, 300);
    const homes = () => street.lots.filter(l => resort.standing.has(l));
    expect(homes()).toHaveLength(0);
    weeks(resort, 2.1);
    const half = homes().length;
    expect(half).toBeGreaterThan(0);
    weeks(resort, 2);
    expect(homes().length).toBeGreaterThan(half);
    expect(homes().length).toBe(street.lots.length);
    for (const l of homes()) expect(Math.min(...street.path.map(p => awayFromBox(boxAt(OLD_HOUSE, l.at, l.turn), p)))).toBeGreaterThan(street.half - 4);
    const all = resort.layout.lots.filter(l => resort.standing.has(l));
    all.forEach((a, i) => all.slice(i + 1).forEach(b => expect(distance(a.at, b.at)).toBeGreaterThan(22)));
    const [home] = homes();
    expect(resort.addBuilding('restaurant', home.at).problem).toBeNull();
    expect(resort.standing.has(home)).toBe(false);
  }, 30_000);

  it('are where locals live', () => {
    const resort = start('arosa');
    const life = new Townlife(resort.land!, resort.terrain, resort.village, resort.layout.lots.map(l => l.at), resort.layout);
    life.sync(resort, [], []);
    const before = life.locals.length;
    const street = build(resort);
    weeks(resort, 4.1);
    life.sync(resort, [], []);
    const homes = new Set(street.lots.filter(l => resort.standing.has(l)).map(l => l.at));
    expect(homes.size).toBeGreaterThan(1);
    expect(life.locals.length).toBeGreaterThan(before);
    expect(life.locals.some(l => homes.has(l.home))).toBe(true);
    for (let i = 0; i < 400; i++) life.step(0.1, true);
    resort.remove(street.id);
    life.sync(resort, [], []);
    expect(life.locals.length).toBe(before);
    for (let i = 0; i < 400; i++) life.step(0.1, true);
  }, 30_000);
});

test('streets are saved with their houses, and older saves have none', () => {
  const resort = start('niseko');
  const street = build(resort);
  weeks(resort, 2.1);
  const place = real('niseko');
  const saved = JSON.parse(JSON.stringify(resort.save()));
  const copy = Resort.load(place.terrain, place.mountain.village, 2, saved, place);
  expect(copy.streets[0]).toMatchObject({ id: street.id, name: street.name, price: street.price, homes: street.homes });
  expect(copy.streets[0].path).toEqual(street.path);
  expect(copy.streets[0].lots).toEqual(street.lots);
  delete saved.streets;
  expect(Resort.load(place.terrain, place.mountain.village, 2, saved, place).streets).toHaveLength(0);
}, 30_000);

test('a save opened twice on the same mountain has its own houses each time', () => {
  const resort = start('kopaonik');
  build(resort);
  weeks(resort, 4.1);
  const place = real('kopaonik');
  const saved = JSON.stringify(resort.save());
  const open = () => Resort.load(place.terrain, place.mountain.village, 2, JSON.parse(saved), place);
  const both = [open(), open()];
  for (const r of [...both, ...both]) {
    expect(r.layout.streets).toContain(r.streets[0]);
    expect(r.streets[0].lots.filter(l => r.standing.has(l)).length).toBeGreaterThan(1);
  }
}, 30_000);

describe('a street in a town full of houses', () => {
  const around = (resort: Resort, long = 100) =>
    linesOf(resort).filter(l => l.path.some(p => distance(p, resort.village) < 600)).flatMap(({ path }) =>
      Array.from({ length: Math.floor(path[path.length - 1].at / 80) }, (_, i) => along(path, 10 + i * 80)).filter(p => resort.area.has(p)).flatMap(p => turns.filter((_, i) => i % 4 === 0).map(t => [p, away(p, t, long)])));

  it.each(Object.keys(MOUNTAINS) as MountainId[])('on %s never fails because of houses', id => {
    const resort = start(id);
    const plans = around(resort).map(w => resort.planStreet(w));
    expect(plans.length).toBeGreaterThan(100);
    expect(plans.filter(p => /house/i.test(p.problem ?? ''))).toHaveLength(0);
    expect(plans.some(p => !p.problem && p.houses.length > 0)).toBe(true);
  }, 30_000);

  it('buys the houses in its way, which come back with the ground when it is removed', () => {
    const resort = start('niseko');
    const way = around(resort).find(w => { const p = resort.planStreet(w); return !p.problem && p.houses.length > 1; })!;
    const plan = resort.planStreet(way);
    expect(resort.streetCost(plan)).toBeGreaterThan(resort.streetCost({ ...plan, houses: [] }));
    expect(plan.houses.some(resort.gone)).toBe(false);
    resort.addStreet(way);
    expect(plan.houses.every(resort.gone)).toBe(true);
    const place = real('niseko');
    const copy = Resort.load(place.terrain, place.mountain.village, 2, JSON.parse(JSON.stringify(resort.save())), place);
    expect(copy.land!.houses.filter(copy.gone)).toHaveLength(resort.land!.houses.filter(resort.gone).length);
    expect(copy.streets[0].lots).toEqual(resort.streets[0].lots);
    resort.remove(resort.streets[0].id);
    expect(plan.houses.some(resort.gone)).toBe(false);
  }, 30_000);

  it('does not pay for houses that are gone already', () => {
    const resort = start('arosa');
    const hidden = resort.land!.houses.filter(resort.gone);
    expect(hidden.length).toBeGreaterThan(0);
    for (const w of around(resort)) expect(resort.planStreet(w).houses.some(h => hidden.includes(h))).toBe(false);
  }, 30_000);

  it('bends around a building of the player', () => {
    const resort = plain();
    const way = ways(resort, 260).find(w => {
      if (resort.planStreet(w).problem) return false;
      const middle = { x: (w[0].x + w[1].x) / 2, z: (w[0].z + w[1].z) / 2 };
      const plan = resort.planBuilding('rental', middle);
      return !plan.problem && distance(plan.at, middle) < 6;
    })!;
    resort.addBuilding('rental', { x: (way[0].x + way[1].x) / 2, z: (way[0].z + way[1].z) / 2 });
    const plan = resort.planStreet(way);
    expect(plan.problem).toBeNull();
    expect(plan.points.length).toBe(3);
    for (const p of plan.path) expect(awayFromBox(boxOf(resort.buildings[0]), p)).toBeGreaterThan(6);
    resort.addStreet(way);
    expect(resort.streets[0].path).toEqual(plan.path);
  });
});
