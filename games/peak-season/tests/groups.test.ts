import { expect, test } from 'vitest';
import { BUILDINGS } from '../src/data/buildings';
import { GROUP_IDS, GROUPS } from '../src/data/groups';
import { SPOT, SPOT_RULES } from '../src/data/spots';
import { GOALS } from '../src/sim/goals';
import { Resort, type Saved, STEP } from '../src/sim/resort';
import { hasView, isRated, rateSpot } from '../src/sim/spots';
import type { BuildingType } from '../src/data/buildings';
import { findSpot, play, sensible } from './bot';
import { made, ramp } from './helpers';

const village = { x: 2000, z: 3000 };
function open(mode: 'boss' | 'bluebird' = 'boss'): Resort {
  const resort = new Resort(ramp(0.2), village, 1, mode);
  resort.business.money = 1e9;
  resort.addLift('chair', { x: 2000, z: 2900 }, { x: 2000, z: 1900 });
  resort.addSlope([{ x: 2040, z: 1900 }, { x: 2400, z: 2500 }, { x: 2130, z: 2900 }]);
  return resort;
}
const run = (resort: Resort, seconds: number) => {
  for (let i = 0; i < seconds / STEP; i++) resort.step();
};
const build = (resort: Resort, type: Parameters<Resort['addBuilding']>[0], x: number, z = 3120) => resort.addBuilding(type, { x, z }).problem;
const again = (resort: Resort, saved: Saved) => Resort.load(resort.terrain, village, 1, JSON.parse(JSON.stringify(saved)) as Saved);

test('the next group comes once one has all it needs, and brings its buildings', () => {
  const resort = open();
  expect(resort.groups.here).toEqual(['weekend']);
  build(resort, 'housing', 1750);
  build(resort, 'housing', 1670);
  expect(build(resort, 'familyHotel', 2290)).toMatch(/families come/);
  build(resort, 'restaurant', 2090);
  build(resort, 'rental', 2150);
  expect(resort.groups.here).toEqual(['weekend']);
  build(resort, 'budgetHotel', 2230);
  expect(resort.groups.here).toEqual(['weekend', 'family']);
  expect(resort.news!.text).toMatch(/Families .* family hotel/);
  expect(build(resort, 'familyHotel', 2330)).toBeNull();
  // Not even with everything built: they also want a good rating.
  build(resort, 'school', 1900, 3150);
  resort.addSlope([{ x: 2000, z: 1900 }, { x: 1300, z: 2100 }, { x: 1900, z: 2300 }, { x: 1300, z: 2500 }, { x: 1870, z: 2880 }], undefined, 'sledge');
  resort.mood = 0.2;
  resort.groups.look();
  expect(resort.groups.needs('family').map(n => n.ok)).toEqual([true, true, true, false]);
  resort.mood = 0.9;
  resort.groups.look();
  // Word needs some weeks to get around.
  expect(resort.groups.has('sport')).toBe(false);
  resort.business.weeks += resort.groups.wait;
  resort.groups.look();
  expect(resort.groups.has('sport')).toBe(true);
});

test('groups who miss nothing send more guests, and guests belong to groups', () => {
  const resort = open();
  const before = resort.groups.extra;
  build(resort, 'housing', 1750);
  build(resort, 'restaurant', 2090);
  build(resort, 'rental', 2150);
  build(resort, 'budgetHotel', 2230);
  expect(before).toBe(0);
  const few = resort.groups.extra;
  expect(few).toBeGreaterThan(0);
  build(resort, 'school', 1900, 3150);
  expect(resort.groups.extra).toBeGreaterThan(few);
  run(resort, 200);
  expect(resort.guests.some(g => g.group === 'family')).toBe(true);
  expect(resort.guests.some(g => g.group === undefined)).toBe(true);
});

test('a group stays when something it needs is removed, and is still there after loading', () => {
  const resort = open();
  build(resort, 'restaurant', 2090);
  build(resort, 'rental', 2150);
  build(resort, 'budgetHotel', 2230);
  resort.remove(resort.buildings.find(b => b.type === 'rental')!.id);
  expect(resort.groups.has('family')).toBe(true);
  expect(again(resort, resort.save()).groups.has('family')).toBe(true);
});

test('saves from before there were groups keep all they had', () => {
  const resort = open();
  build(resort, 'housing', 1750);
  const saved = resort.save();
  delete saved.groups;
  saved.buildings.push({ id: 900, name: 'Luxury hotel', price: 1, type: 'luxuryHotel', at: { x: 2290, z: 3120 }, turn: 0 });
  const loaded = again(resort, saved);
  expect(loaded.buildings.map(b => b.type)).toContain('luxuryHotel');
  expect(loaded.groups.here).toEqual(['weekend', 'family', 'sport', 'luxury']);
  expect(loaded.groups.lockedBy('luxuryHotel')).toBeNull();
});

test('Bluebird Day asks for fewer stars', () => {
  const stars = (mode: 'boss' | 'bluebird') => Number.parseFloat(open(mode).groups.needs('family').at(-1)!.text);
  expect(stars('bluebird')).toBeLessThan(stars('boss'));
});

test('every new building comes with exactly one group', () => {
  const brought = GROUP_IDS.flatMap(id => GROUPS[id].brings);
  expect(new Set(brought).size).toBe(brought.length);
  // What a group needs has to be there by the time it comes.
  GROUP_IDS.forEach((id, i) => {
    const later = GROUP_IDS.slice(i + 1).flatMap(other => GROUPS[other].brings);
    for (const need of GROUPS[id].needs) if (need.what === 'building') expect(need.types.some(t => !later.includes(t))).toBe(true);
  });
});

test('what stands nearby decides how good a spot is', () => {
  const resort = open();
  const [far, close] = [{ x: 1700, z: 3300 }, { x: 2210, z: 2960 }];
  expect(rateSpot('budgetHotel', far, resort)).toEqual({ by: 0, reasons: [] });
  const good = rateSpot('budgetHotel', close, resort);
  expect(good.by).toBeGreaterThan(0.15);
  expect(good.reasons.map(r => r.text)).toContain('Right by a slope');
  build(resort, 'power', 1790, 3300);
  expect(rateSpot('budgetHotel', far, resort).by).toBeCloseTo(-0.15);
  expect(rateSpot('budgetHotel', far, resort, 0.5).by).toBeCloseTo(-0.075);
  // Building something shows what it does to its neighbors.
  expect(build(resort, 'budgetHotel', 1700, 3300)).toBeNull();
  const { spot, nearby } = resort.spotAt('groomer', { x: 1700, z: 3380 });
  expect(spot).toBeNull();
  expect(nearby).toHaveLength(1);
  expect(nearby[0].by).toBeCloseTo(-0.1);
});

test('spots stay within their limits and only count for buildings that earn', () => {
  for (const rule of SPOT_RULES) for (const type of rule.for) expect(BUILDINGS[type].room).toBeGreaterThan(0);
  expect(isRated('power')).toBe(false);
  const resort = open();
  const around = { ...resort, terrain: resort.terrain, lifts: resort.lifts, slopes: resort.slopes };
  const many = (type: 'bar' | 'power' | 'groomer') => ({ id: Math.random(), type, at: { x: 1700, z: 3350 } });
  expect(rateSpot('luxuryHotel', { x: 1700, z: 3300 }, { ...around, buildings: [many('bar'), many('power'), many('groomer')] }).by).toBe(SPOT.least);
});

test('a hut on a ridge has a view, one in the valley does not', () => {
  const ridge = made(x => Math.max(1000, 1400 - Math.abs(x - 2500) * 0.4));
  expect(hasView(ridge, { x: 2500, z: 2500 })).toBe(true);
  expect(hasView(ridge, { x: 700, z: 2500 })).toBe(false);
});

test('a hotel in a good spot earns more', () => {
  const earned = (x: number, z: number) => {
    const resort = open();
    expect(build(resort, 'budgetHotel', x, z)).toBeNull();
    run(resort, 130);
    const hotel = resort.buildings[0];
    const { by } = resort.spotOf(hotel.id)!;
    return { by, each: resort.business.lastItems.get(hotel.id)!.earned };
  };
  const [good, plain] = [earned(2210, 2960), earned(1700, 3300)];
  expect(good.by).toBeGreaterThan(plain.by);
  expect(good.each).toBeGreaterThan(plain.each * 1.05);
});

test.each(['boss', 'bluebird'] as const)('a busy player sees every group in %s, but not too soon', mode => {
  const want: BuildingType[] = ['mountainRestaurant', 'bar', 'luxuryHotel', 'spa', 'fine', 'patrol', 'groomer', 'chalets'];
  const weeks: number[] = [];
  const resort = play({ mode, orders: sensible('kopaonik'), reserve: 300_000, pass: 0.95 }, 48, 1, r => {
    while (weeks.length < r.groups.here.length) weeks.push(r.business.weeks);
    if (r.slopes.length < 4) return;
    const rich = (left: number) => r.business.money > left;
    if (!r.slopes.some(s => s.use === 'sledge')) r.addSlope([[2680, 4600], [2620, 4540], [2540, 4400], [2560, 4200], [2520, 4080], [2400, 3930]].map(([x, z]) => ({ x, z })), 48, 'sledge');
    if (r.slopes[2].use !== 'park') r.setPark(r.slopes[2].id, true);
    for (const s of r.slopes) if (rich(1e6) && s.width < 60) r.setWidth(s.id, 60);
    if (r.contracts.plane < 1) r.setContract('plane', 1);
    for (const l of r.lifts) {
      if (l.age > 0.5) r.serviceLift(l.id);
      if (rich(3e6)) r.upgradeLift(l.id, 'fast');
    }
    const add = (type: BuildingType): boolean => {
      const at = findSpot(r, type);
      return at !== null && r.addBuilding(type, at).problem === null;
    };
    while (want.length > 0 && rich(1e6)) {
      if (r.staff.room - r.staff.used < 60 && !add('housing')) break;
      if (r.power.room - r.power.used < 400 && !add('power')) break;
      if (!add(want[0])) break;
      want.shift();
    }
  });
  expect(resort.groups.here).toEqual([...GROUP_IDS]);
  expect(resort.groups.legend).toBe(true);
  expect(weeks.at(-1)).toBeGreaterThanOrEqual(12);
  expect(resort.business.last!.leisure).toBeGreaterThan(0);
});

test('the last goal is reached as soon as celebrities have all they need, and shows how far it is', () => {
  const resort = open();
  const goal = GOALS.find(g => g.id === 'legend')!;
  build(resort, 'housing', 1750);
  build(resort, 'housing', 1670);
  // They have only just come.
  resort.groups.restore({ here: [...GROUP_IDS], legend: false, since: resort.business.weeks });
  expect(build(resort, 'chalets', 2290, 3150)).toBeNull();
  expect(resort.setContract('plane', 1)).toBeNull();
  resort.mood = 0.95;
  resort.groups.look();
  expect([goal.have(resort), goal.want]).toEqual([3, 4]);
  expect(resort.upgradeLift(resort.lifts[0].id, 'fast')).toBeNull();
  resort.groups.look();
  expect(resort.groups.legend).toBe(true);
  expect(goal.have(resort)).toBe(goal.want);
});
