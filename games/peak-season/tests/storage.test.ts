import { describe, expect, test } from 'vitest';
import { Resort } from '../src/sim/resort';
import { euros } from '../src/ui/dom';
import { markPlaying, readGear, readGhost, readGraphics, readMountain, readSave, readWon, slotOf, type Store, wasPlaying, writeGear, writeGhost, writeGraphics, writeMountain, writeSave, writeWon } from '../src/ui/storage';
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

describe('challenges and ghosts', () => {
  const memory = () => {
    const all = new Map<string, string>();
    return { getItem: (k: string) => all.get(k) ?? null, setItem: (k: string, v: string) => void all.set(k, v), removeItem: (k: string) => void all.delete(k) } as unknown as Storage;
  };
  test('a challenge is kept apart from the resort on the same mountain', () => {
    const store = memory();
    const slot = slotOf('kopaonik', 'debts');
    expect(slot).not.toBe(slotOf('kopaonik'));
    markPlaying(() => store, slot);
    expect(wasPlaying(() => store, 'kopaonik')).toBe(slot);
    expect(wasPlaying(() => store, 'arosa')).toBeNull();
    markPlaying(() => store, null);
    expect(wasPlaying(() => store, 'kopaonik')).toBeNull();
  });
  test('only the most stars count', () => {
    const store = memory();
    writeWon(() => store, 'dry', 2);
    writeWon(() => store, 'dry', 1);
    expect(readWon(() => store)).toEqual({ dry: 2 });
    store.setItem('peak-season.challenges', '{"dry":"x","cup":9,"none":3}');
    expect(readWon(() => store)).toEqual({ cup: 3 });
  });
  test('a ghost belongs to exactly one time, and old ones make room', () => {
    const store = memory();
    const track = (time: number) => ({ time, gates: [1], spots: Array(12).fill(1) as number[] });
    for (let i = 0; i < 20; i++) writeGhost(() => store, 'kopaonik', `${i}-slalom`, track(i + 1));
    expect(readGhost(() => store, 'kopaonik', '19-slalom', 20)).toEqual(track(20));
    expect(readGhost(() => store, 'kopaonik', '19-slalom', 21)).toBeNull();
    expect(readGhost(() => store, 'kopaonik', '0-slalom', 1)).toBeNull();
    expect(readGhost(() => store, 'arosa', '19-slalom', 20)).toBeNull();
  });
});

test('the graphics setting is remembered, and anything else counts as automatic', () => {
  const kept = new Map<string, string>();
  const store = () => ({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
  expect(readGraphics(store)).toBe('auto');
  writeGraphics(store, 'simple');
  expect(readGraphics(store)).toBe('simple');
  kept.set([...kept.keys()][0], 'x');
  expect(readGraphics(store)).toBe('auto');
  const none = () => { throw new Error('no storage'); };
  expect(readGraphics(none)).toBe('auto');
  expect(() => writeGraphics(none, 'high')).not.toThrow();
});

test('remembers the skis for trails, and reads what was kept before there were any', () => {
  const store = memory('{"ski":2,"board":1}');
  expect(readGear(store, 8, 4, 6)).toEqual({ ski: 2, board: 1, nordic: 0, suit: 0, shell: 0 });
  writeGear(store, { ski: 2, board: 1, nordic: 5, suit: 6, shell: 3 });
  expect(readGear(store, 8, 4, 6)).toEqual({ ski: 2, board: 1, nordic: 5, suit: 6, shell: 3 });
  expect(readGear(store, 8, 4, 5).nordic).toBe(0);
  // One more than there are suits stands for the jacket, and beyond that there is nothing.
  expect(readGear(memory(JSON.stringify({ suit: 7, shell: 8 })), 8, 4, 6)).toMatchObject({ suit: 0, shell: 0 });
  expect(readGear(memory('nonsense'), 8, 4, 6)).toEqual({ ski: 0, board: 0, nordic: 0, suit: 0, shell: 0 });
});
