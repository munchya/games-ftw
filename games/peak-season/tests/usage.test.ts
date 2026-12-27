import { expect, test } from 'vitest';
import { Resort, RUN_WEEKS } from '../src/sim/resort';
import { busiest, byColor, imbalance, ridden } from '../src/sim/usage';
import { ramp } from './helpers';

const slope = (color: 'blue' | 'red' | 'black', length: number, runs: number[], use: 'ski' | 'sledge' = 'ski') => ({ color, length, runs, use });

test('compares what is built with what is skied, without sledge runs', () => {
  const shares = byColor([slope('blue', 3000, [10, 10]), slope('red', 1000, [60]), slope('blue', 5000, [500], 'sledge')]);
  expect(shares.map(s => s.color)).toEqual(['green', 'blue', 'red', 'black']);
  expect(shares.map(s => s.built)).toEqual([0, 0.75, 0.25, 0]);
  expect(shares.map(s => s.skied)).toEqual([0, 0.25, 0.75, 0]);
  expect(imbalance(shares)?.color).toBe('red');
});

test('an empty or evenly skied resort needs no advice', () => {
  expect(byColor([]).every(s => s.built === 0 && s.skied === 0)).toBe(true);
  expect(imbalance(byColor([]))).toBeNull();
  expect(imbalance(byColor([slope('blue', 1000, [50]), slope('red', 1000, [55])]))).toBeNull();
  expect(busiest([slope('blue', 1, [1, 2]), slope('red', 1, [9])])[0].color).toBe('red');
});

test('two slopes that cross again and again count once on the way down', () => {
  const resort = new Resort(ramp(0.2), { x: 2000, z: 3000 }, 3);
  resort.addLift('chair', { x: 2000, z: 2900 }, { x: 2000, z: 1500 });
  resort.addSlope([{ x: 2000, z: 1500 }, { x: 2250, z: 1800 }, { x: 2250, z: 2600 }, { x: 2030, z: 2900 }]);
  const zigzag = Array.from({ length: 8 }, (_, i) => ({ x: 2250 + (i % 2 ? 45 : -45), z: 1850 + i * 100 }));
  expect(resort.addSlope([{ x: 2000, z: 1500 }, ...zigzag, { x: 2030, z: 2900 }]).problem).toBeNull();
  expect(resort.network.places.length).toBeGreaterThan(5);
  let rides = 0;
  let before = new Map<number, number>();
  while (resort.business.weeks < 3) {
    resort.step();
    const now = new Map(resort.guests.map(g => [g.id, g.runs]));
    for (const [id, runs] of now) rides += Math.max(0, runs - (before.get(id) ?? 0));
    before = now;
  }
  expect(rides).toBeGreaterThan(20);
  for (const slope of resort.slopes) {
    expect(ridden(slope)).toBeGreaterThan(0);
    expect(ridden(slope)).toBeLessThanOrEqual(rides);
  }
});

test('runs are counted week by week and survive a reload', () => {
  const village = { x: 2000, z: 3000 };
  const resort = new Resort(ramp(0.2), village, 3);
  resort.addLift('chair', { x: 2000, z: 2900 }, { x: 2000, z: 2100 });
  resort.addSlope([{ x: 2000, z: 2100 }, { x: 2250, z: 2500 }, { x: 2030, z: 2900 }]);
  // A second one that branches off, so the first comes in two pieces.
  expect(resort.addSlope([{ x: 2250, z: 2500 }, { x: 2400, z: 2750 }, { x: 2060, z: 2960 }]).problem).toBeNull();
  let rides = 0;
  let before = new Map<number, number>();
  while (resort.business.weeks < 3) {
    resort.step();
    const now = new Map(resort.guests.map(g => [g.id, g.runs]));
    for (const [id, runs] of now) rides += Math.max(0, runs - (before.get(id) ?? 0));
    before = now;
  }
  const [first, second] = resort.slopes;
  expect(first.runs.length).toBe(4);
  // Everyone who rode up came down the first slope or beside it once, except those still on their way.
  expect(ridden(first)).toBeGreaterThan(20);
  expect(ridden(first)).toBeLessThanOrEqual(rides);
  expect(ridden(first) + resort.offRuns.reduce((sum, n) => sum + n, 0)).toBeGreaterThan(rides * 0.75);
  expect(ridden(second)).toBeGreaterThan(0);
  expect(ridden(second)).toBeLessThan(ridden(first));

  const saved = JSON.parse(JSON.stringify(resort.save()));
  expect(Resort.load(ramp(0.2), village, 3, saved).slopes.map(s => s.runs)).toEqual(resort.slopes.map(s => s.runs));
  // Saves from before this was counted start at zero.
  for (const s of saved.slopes) delete s.runs;
  delete saved.offRuns;
  const old = Resort.load(ramp(0.2), village, 3, saved);
  expect(old.slopes.map(s => s.runs)).toEqual([[0], [0]]);
  expect(old.offRuns).toEqual([0]);
  while (resort.business.weeks < 6) {
    resort.step();
    if (resort.nightDue) resort.groomAll();
  }
  expect(first.runs.length).toBe(RUN_WEEKS);
});
