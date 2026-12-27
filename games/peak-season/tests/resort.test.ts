import { expect, test } from 'vitest';
import { CROWD } from '../src/data/guests';
import type { LiftType } from '../src/data/lifts';
import { MOUNTAINS, type MountainId } from '../src/data/mountains';
import { perSecond, Resort, STEP } from '../src/sim/resort';
import { carryOut } from './bot';
import { ramp, real } from './helpers';
import { TRAILS } from './trails';

const village = { x: 2000, z: 3000 };

function run(resort: Resort, seconds: number, each?: () => void): void {
  for (let i = 0; i < seconds / STEP; i++) {
    resort.step();
    each?.();
  }
}

/** A resort where money is no worry, to test everything else. */
function rich(terrain = ramp(0.2), seed = 1): Resort {
  const resort = new Resort(terrain, village, seed);
  resort.business.money = 1e9;
  return resort;
}

function small(seed = 1, type: LiftType = 'chair'): Resort {
  const resort = rich(ramp(0.2), seed);
  expect(resort.addLift(type, { x: 2000, z: 2900 }, { x: 2000, z: 1900 }).problem).toBeNull();
  expect(resort.addSlope([{ x: 2040, z: 1900 }, { x: 2400, z: 2500 }, { x: 2100, z: 2950 }]).problem).toBeNull();
  return resort;
}

test('nobody comes until there is a way up and back', () => {
  const resort = rich();
  run(resort, 20);
  resort.addLift('chair', { x: 2000, z: 2900 }, { x: 2000, z: 1900 });
  run(resort, 20);
  expect(resort.guests).toHaveLength(0);
});

test('guests ride up, ski down, and go home', () => {
  const resort = small();
  const seen = new Set<string>();
  const ids = new Set<number>();
  run(resort, 750, () => {
    for (const g of resort.guests) {
      seen.add(g.doing);
      ids.add(g.id);
    }
  });
  expect([...seen].sort()).toEqual(['queuing', 'riding', 'skiing', 'touring', 'walking']);
  expect(resort.guests.length).toBeGreaterThan(20);
  expect(ids.size).toBeGreaterThan(resort.guests.length * 1.5);
  expect(resort.stars).toBeGreaterThan(1);
});

test('a lift never carries more than it can', () => {
  const resort = small(1, 'button');
  run(resort, 300);
  expect(resort.lifts[0].carried).toBeGreaterThan(50);
  expect(resort.lifts[0].carried).toBeLessThanOrEqual(perSecond('button') * 300 + 1);
});

test('the same seed gives the same day', () => {
  const days = [small(7), small(7), small(8)].map(resort => {
    run(resort, 120);
    return JSON.stringify(resort.guests.map(g => [g.kind, g.at, g.mood]));
  });
  expect(days[0]).toBe(days[1]);
  expect(days[0]).not.toBe(days[2]);
});

test('removing things under guests strands nobody', () => {
  for (const which of ['lift', 'slope', 'both'] as const) {
    const resort = small();
    run(resort, 150);
    const [lift, slope] = [resort.lifts[0].id, resort.slopes[0].id];
    if (which !== 'slope') expect(resort.remove(lift)).toBe(true);
    if (which !== 'lift') expect(resort.remove(slope)).toBe(true);
    run(resort, 120);
    expect(resort.guests).toHaveLength(0);
    expect(resort.remove(999)).toBe(false);
  }
});

test('building more while guests ski keeps them on their way', () => {
  const resort = small();
  run(resort, 100);
  const before = resort.guests.filter(g => g.doing === 'skiing' || g.doing === 'riding').map(g => ({ id: g.id, at: { ...g.at } }));
  expect(before.length).toBeGreaterThan(10);
  resort.addSlope([{ x: 1960, z: 1900 }, { x: 1700, z: 2400 }, { x: 1950, z: 2950 }]);
  for (const { id, at } of before) expect(resort.guests.find(g => g.id === id)?.at).toEqual(at);
  // Until the morning after the night, when it is open to everyone.
  run(resort, 130);
  expect(resort.guests.some(g => g.edge?.kind === 'ski' && g.edge.slope.id === resort.slopes[1].id)).toBe(true);
});

test.each([1, 2, 3])('variety makes guests happier than one slope, seed %i', seed => {
  const plain = small(seed);
  const varied = small(seed);
  varied.addSlope([{ x: 1960, z: 1900 }, { x: 1600, z: 2400 }, { x: 1900, z: 2950 }]);
  varied.addSlope([{ x: 1980, z: 1900 }, { x: 1850, z: 2400 }, { x: 1950, z: 2950 }]);
  varied.addLift('chair', { x: 2060, z: 2900 }, { x: 2100, z: 1900 });
  for (const resort of [plain, varied]) run(resort, 900);
  expect(varied.stars!).toBeGreaterThan(plain.stars! + 0.2);
  expect(plain.worries.map(w => w.complaint.kind)).toContain('fewSlopes');
});

test('guests who find nothing for them say so', () => {
  const resort = rich(ramp(0.5));
  resort.addLift('chair', { x: 2000, z: 2900 }, { x: 2000, z: 1900 });
  resort.addSlope([{ x: 2040, z: 1900 }, { x: 2100, z: 2950 }]);
  const said = new Set<string>();
  run(resort, 500, () => {
    for (const { complaint } of resort.worries) said.add(JSON.stringify(complaint));
  });
  expect([...said]).toContain(JSON.stringify({ kind: 'noSlopes', guest: 'beginner' }));
});

test('a big resort fills up, but never past the limit, and nobody gets stuck', () => {
  const resort = small(1, 'gondola');
  for (const [x, z] of [[1700, 3200], [1800, 3300], [2200, 3300]]) expect(resort.addBuilding('housing', { x, z }).problem).toBeNull();
  for (const [x, z] of [[1620, 3130], [2320, 3200]]) expect(resort.addBuilding('power', { x, z }).problem).toBeNull();
  for (let i = 0; i < 9; i++) resort.addBuilding('budgetHotel', { x: 1760 + (i % 5) * 110, z: 3110 + Math.floor(i / 5) * 90 });
  expect(resort.buildings.length).toBeGreaterThan(9);
  // Enough ways to get here, so that isn't the limit.
  resort.contracts = { bus: 3, plane: 2 };
  for (let i = 0; i < 6; i++) resort.addBuilding('parking', { x: 1700 + i * 100, z: 3390 });
  expect(resort.rooms.car).toBeGreaterThan(250);
  for (let i = 0; i < 6; i++) {
    const x = 1750 + i * 100;
    resort.addLift('fast', { x, z: 2950 }, { x, z: 1500 });
    resort.addSlope([{ x: x + 20, z: 1500 }, { x: x + 45, z: 2200 }, { x: x + 20, z: 2950 }]);
  }
  const longest = new Map<number, number>();
  let most = 0;
  run(resort, 1300, () => {
    most = Math.max(most, resort.guests.length);
    for (const g of resort.guests) longest.set(g.id, (longest.get(g.id) ?? 0) + STEP);
  });
  expect(most).toBeGreaterThan(300);
  expect(most).toBeLessThanOrEqual(CROWD.max);
  // A stay can go on after a night or two.
  expect(Math.max(...longest.values())).toBeLessThan(1150);
  // The simulation is long enough to outlast the default test timeout on a slow runner.
}, 30_000);

test.each(Object.keys(MOUNTAINS) as MountainId[])('a first resort on the real %s works from the village', id => {
  const { terrain, mountain, land } = real(id);
  const resort = new Resort(terrain, mountain.village, 1, 'bluebird', { mountain, land });
  resort.business.money = 1e8;
  for (const order of TRAILS[id].slice(0, 4)) expect(carryOut(resort, order)).toBe(true);
  run(resort, 200);
  expect(resort.people).toBeGreaterThan(100);
  expect(resort.network.problems.size).toBe(0);
});
