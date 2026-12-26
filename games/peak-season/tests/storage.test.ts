import { expect, test } from 'vitest';
import { Resort } from '../src/sim/resort';
import { euros } from '../src/ui/dom';
import { readMountain, readSave, type Store, writeMountain, writeSave } from '../src/ui/storage';
import { ramp } from './helpers';

function memory(first: string | null = null): () => Store {
  let kept = first;
  return () => ({
    getItem: () => kept,
    setItem: (_key, value) => {
      kept = value;
    },
  });
}

test('writes a resort and reads it back', () => {
  const store = memory();
  const saved = new Resort(ramp(0.2), { x: 2000, z: 3000 }, 1, 'boss').save();
  expect(writeSave(store, 'arosa', saved)).toBe(true);
  expect(readSave(store, 'arosa')).toEqual(JSON.parse(JSON.stringify(saved)));
});

test('broken, foreign or missing data means no saved game', () => {
  for (const text of [null, '', '{', '5', '"hi"', '{"version":2}', '{"version":1}', '{"version":1,"lifts":[],"business":{}}']) {
    expect(readSave(memory(text), 'kopaonik')).toBeNull();
  }
});

test('blocked storage is not an error', () => {
  const blocked = () => {
    throw new Error('blocked');
  };
  expect(readSave(blocked, 'kopaonik')).toBeNull();
  expect(writeSave(blocked, 'kopaonik', new Resort(ramp(0.2), { x: 2000, z: 3000 }).save())).toBe(false);
});

test('amounts are short and never read -€0', () => {
  expect([0, -0.3, 940, 84_200, 999_700, 1_254_000, 12_000_000, -2_500_000, -61_000].map(euros)).toEqual([
    '€0', '€0', '€940', '€84k', '€1.00M', '€1.25M', '€12.0M', '-€2.50M', '-€61k',
  ]);
});

test('a saved resort goes on exactly where it was: guests, queue, rating and part of the week', () => {
  const terrain = ramp(0.2);
  const village = { x: 2000, z: 3000 };
  const resort = new Resort(terrain, village, 3);
  expect(resort.addLift('chair', { x: 2000, z: 2900 }, { x: 2000, z: 2100 }).problem).toBeNull();
  expect(resort.addSlope([{ x: 2000, z: 2100 }, { x: 2250, z: 2500 }, { x: 2030, z: 2900 }]).problem).toBeNull();
  for (let i = 0; i < 60 * 100; i++) resort.step();
  expect(resort.guests.length).toBeGreaterThan(20);

  const back = Resort.load(terrain, village, 9, JSON.parse(JSON.stringify(resort.save())));
  expect(back.guests.length).toBe(resort.guests.length);
  expect(back.lifts.map(l => l.queue.length)).toEqual(resort.lifts.map(l => l.queue.length));
  expect(back.slopes[0].skiers).toBe(resort.slopes[0].skiers);
  expect(back.guests.map(g => g.runs)).toEqual(resort.guests.map(g => g.runs));
  expect(back.stars).toBe(resort.stars);
  expect(back.business.now).toEqual(resort.business.now);
  const until = (r: Resort) => {
    const { weeks } = r.business;
    let steps = 0;
    for (; r.business.weeks === weeks; steps++) r.step();
    return steps;
  };
  expect(Math.abs(until(back) - until(resort))).toBeLessThanOrEqual(15);
});

test('every mountain has its own resort, and the last one played is remembered', () => {
  const kept = new Map<string, string>();
  const store = () => ({ getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) });
  expect(readMountain(store)).toBe('kopaonik');
  const saved = new Resort(ramp(0.2), { x: 2000, z: 3000 }, 1, 'boss').save();
  writeSave(store, 'niseko', saved);
  writeMountain(store, 'niseko');
  expect(readMountain(store)).toBe('niseko');
  expect(readSave(store, 'niseko')).not.toBeNull();
  expect(readSave(store, 'kopaonik')).toBeNull();
  writeMountain(store, 'toString' as 'niseko');
  expect(readMountain(store)).toBe('kopaonik');
});
