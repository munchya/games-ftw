import { expect, test } from 'vitest';
import { BUILDINGS } from '../src/data/buildings';
import { MODES, RESALE, WEEK } from '../src/data/money';
import { Resort, type Saved, STEP } from '../src/sim/resort';
import { ramp, welcomeAll } from './helpers';

const village = { x: 2000, z: 3000 };
const run = (resort: Resort, seconds: number) => {
  for (let i = 0; i < seconds / STEP; i++) resort.step();
};

function open(mode: 'boss' | 'bluebird' = 'boss', money = 1e9, seed = 1): Resort {
  const resort = new Resort(ramp(0.2), village, seed, mode);
  resort.business.money = money;
  resort.addLift('chair', { x: 2000, z: 2900 }, { x: 2000, z: 1900 });
  resort.addSlope([{ x: 2040, z: 1900 }, { x: 2400, z: 2500 }, { x: 2130, z: 2900 }]);
  return resort;
}

test('buildings cost money, less in Bluebird Day, and give half back', () => {
  for (const mode of ['boss', 'bluebird'] as const) {
    const resort = new Resort(ramp(0.2), village, 1, mode);
    const start = resort.business.money;
    expect(resort.addBuilding('rental', { x: 2100, z: 3100 }).problem).toBeNull();
    const cost = BUILDINGS.rental.cost * MODES[mode].costs;
    expect(start - resort.business.money).toBeCloseTo(cost, -4);
    resort.remove(resort.buildings[0].id);
    expect(start - resort.business.money).toBeCloseTo(cost * (1 - RESALE), -4);
  }
});

test('buildings need the right spot, and say what is wrong', () => {
  const resort = open();
  const why = (type: Parameters<Resort['planBuilding']>[0], x: number, z: number) => resort.planBuilding(type, { x, z }).problem;
  expect(why('restaurant', 2100, 3100)).toBeNull();
  expect(why('restaurant', 3000, 3100)).toMatch(/Too far/);
  expect(why('restaurant', 2000, 2990)).toMatch(/square/);
  expect(why('restaurant', 2000, 2850)).toMatch(/lift/);
  expect(why('restaurant', 2170, 2850)).toMatch(/slope/);
  expect(why('mountainRestaurant', 1900, 1900)).toBeNull();
  expect(why('mountainRestaurant', 1000, 1900)).toMatch(/where a lift/);
  expect(why('restaurant', 2000, 5200)).toMatch(/off the map/);
  resort.addBuilding('restaurant', { x: 2100, z: 3100 });
  expect(why('rental', 2110, 3110)).toMatch(/another building/);
  expect(new Resort(ramp(0.4), village).planBuilding('rental', { x: 2100, z: 3100 }).problem).toMatch(/steep/);
});

test('refuses what the resort can not pay, house or power, and charges nothing', () => {
  const poor = open('boss', 3_000_000);
  poor.business.money = 100_000;
  expect(poor.addBuilding('restaurant', { x: 2100, z: 3100 }).problem).toMatch(/money/);
  expect(poor.addSlope([{ x: 2000, z: 1900 }, { x: 1600, z: 2400 }, { x: 1900, z: 2900 }]).problem).toMatch(/money/);
  expect(poor.business.money).toBe(100_000);
  expect(poor.buildings).toHaveLength(0);

  const resort = open();
  welcomeAll(resort);
  const spots = [2100, 2200, 2300].map(x => ({ x, z: 3150 }));
  expect(resort.addBuilding('luxuryHotel', spots[0]).problem).toMatch(/staff housing/);
  expect(resort.addBuilding('housing', spots[2]).problem).toBeNull();
  expect(resort.addBuilding('luxuryHotel', spots[0]).problem).toBeNull();
  expect(resort.remove(resort.buildings.find(b => b.type === 'housing')!.id)).toBe(false);
  expect(resort.buildings).toHaveLength(2);
  for (let i = 0; i < 4; i++) resort.addLift('button', { x: 1500 + i * 60, z: 2900 }, { x: 1500 + i * 60, z: 2300 });
  expect(resort.power.used).toBeLessThanOrEqual(resort.power.room);
  expect(resort.staff.used).toBeLessThanOrEqual(resort.staff.room);
});

test('guests use the restaurant, rental, school and hotel, and that is where the money comes from', () => {
  const resort = open();
  for (const [type, x] of [['housing', 1750], ['restaurant', 2090], ['rental', 2150], ['school', 2210], ['budgetHotel', 2290]] as const) {
    expect(resort.addBuilding(type, { x, z: 3120 }).problem).toBeNull();
  }
  let eating = 0;
  for (let i = 0; i < 400 / STEP; i++) {
    resort.step();
    eating = Math.max(eating, resort.guests.filter(g => g.doing === 'eating').length);
    for (const b of resort.buildings) expect(b.guests).toBeLessThanOrEqual(BUILDINGS[b.type].room ?? 0);
  }
  expect(eating).toBeGreaterThan(0);
  const { passes, rooms, food, rental, lessons } = resort.business.last!;
  for (const income of [passes, rooms, food, rental, lessons]) expect(income).toBeGreaterThan(0);
  const hotel = resort.buildings.find(b => b.type === 'budgetHotel')!;
  expect(resort.business.lastItems.get(hotel.id)!.earned).toBeCloseTo(rooms, 0);
});

test('without food and skis guests complain, with them they are happier', () => {
  // A single resort can have a lucky or unlucky day, so there are four of each.
  let more = 0;
  for (const seed of [1, 2, 3, 4]) {
    const [bare, kind] = [open('boss', 1e9, seed), open('boss', 1e9, seed)];
    kind.addBuilding('restaurant', { x: 2090, z: 3120 });
    kind.addBuilding('rental', { x: 2150, z: 3120 });
    for (const resort of [bare, kind]) run(resort, 900);
    expect(bare.worries.map(w => w.complaint.kind)).toEqual(expect.arrayContaining(['hungry', 'rental']));
    more += kind.stars! - bare.stars!;
  }
  expect(more / 4).toBeGreaterThan(0.2);
});

test('removing buildings with guests inside strands nobody', () => {
  const resort = open();
  for (const [type, x] of [['restaurant', 2090], ['rental', 2150], ['budgetHotel', 2290]] as const) resort.addBuilding(type, { x, z: 3120 });
  for (let i = 0; i < 400 / STEP && !resort.guests.some(g => g.doing === 'eating'); i++) resort.step();
  expect(resort.guests.some(g => g.doing === 'eating')).toBe(true);
  for (const { id } of [...resort.buildings]) expect(resort.remove(id)).toBe(true);
  expect(resort.guests.every(g => !g.table && g.hotel === null && g.rental === null)).toBe(true);
  resort.remove(resort.lifts[0].id);
  run(resort, 150);
  expect(resort.guests).toHaveLength(0);
});

test('demand answers to the price and never goes wrong', () => {
  const resort = open();
  run(resort, 200);
  const at = (pass: number) => {
    resort.business.prices.pass = pass;
    return resort.demand;
  };
  expect(at(150)).toBeLessThan(at(45) / 4);
  expect(at(150)).toBeGreaterThan(0);
  expect(at(0)).toBeLessThanOrEqual(600);
});

test('skiers go faster on steeper slopes and slow down before the end', () => {
  const top = (grade: number) => {
    const resort = new Resort(ramp(grade), village, 1);
    resort.business.money = 1e9;
    resort.addLift('chair', { x: 2000, z: 2900 }, { x: 2000, z: 1900 });
    resort.addSlope([{ x: 2000, z: 1900 }, { x: 2100, z: 2900 }]);
    let fastest = 0;
    const ends: number[] = [];
    for (let i = 0; i < 200 / STEP; i++) {
      const before = new Map(resort.guests.filter(g => g.doing === 'skiing' && g.kind === 'expert').map(g => [g, g.speed]));
      resort.step();
      for (const [g, speed] of before) {
        fastest = Math.max(fastest, speed);
        if (g.doing !== 'skiing') ends.push(speed);
      }
    }
    return { fastest, end: Math.max(...ends) };
  };
  const [gentle, steep] = [top(0.12), top(0.35)];
  expect(steep.fastest).toBeGreaterThan(gentle.fastest * 1.3);
  expect(steep.end).toBeLessThan(5);
});

test('a saved resort comes back the same', () => {
  const resort = open('boss', 5_000_000);
  resort.addBuilding('restaurant', { x: 2100, z: 3120 });
  resort.business.borrow();
  resort.business.prices.pass = 50;
  run(resort, 80);
  const saved = JSON.parse(JSON.stringify(resort.save())) as Saved;
  const again = Resort.load(resort.terrain, village, 2, saved);
  expect(JSON.parse(JSON.stringify(again.save()))).toEqual(saved);
  expect(again.network.problems.size).toBe(0);
  run(again, 60);
  expect(again.guests.length).toBeGreaterThan(5);
  // New things never reuse a name.
  again.addSlope([{ x: 2000, z: 1900 }, { x: 1600, z: 2400 }, { x: 1900, z: 2900 }]);
  expect(again.slopes.map(s => s.name)).toEqual(['Slope 1', 'Slope 2']);
});

test('nonsense in a save is refused', () => {
  const saved = open().save();
  const load = (change: object) => () => Resort.load(ramp(0.2), village, 1, { ...saved, ...change } as Saved);
  expect(load({ version: 9 })).toThrow();
  expect(load({ mode: 'hard' })).toThrow();
  expect(load({ business: { ...saved.business, money: null } })).toThrow();
  expect(load({ lifts: undefined })).toThrow();
});

test('each winter can be played again from its start', () => {
  const resort = open('boss', 5_000_000);
  run(resort, WEEK * 16 + 5);
  expect(resort.business.winter).toBe(2);
  resort.addBuilding('restaurant', { x: 2100, z: 3120 });
  const back = Resort.load(resort.terrain, village, 3, resort.seasonStart!);
  expect(back.buildings).toHaveLength(0);
  expect(back.lifts).toHaveLength(1);
  expect(back.business.weeks).toBe(16);
});
