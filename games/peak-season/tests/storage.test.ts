import { expect, test } from 'vitest';
import { Resort } from '../src/sim/resort';
import { euros } from '../src/ui/dom';
import { readSave, type Store, writeSave } from '../src/ui/storage';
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
  expect(writeSave(store, saved)).toBe(true);
  expect(readSave(store)).toEqual(JSON.parse(JSON.stringify(saved)));
});

test('broken, foreign or missing data means no saved game', () => {
  for (const text of [null, '', '{', '5', '"hi"', '{"version":2}', '{"version":1}', '{"version":1,"lifts":[],"business":{}}']) {
    expect(readSave(memory(text))).toBeNull();
  }
});

test('blocked storage is not an error', () => {
  const blocked = () => {
    throw new Error('blocked');
  };
  expect(readSave(blocked)).toBeNull();
  expect(writeSave(blocked, new Resort(ramp(0.2), { x: 2000, z: 3000 }).save())).toBe(false);
});

test('amounts are short and never read -€0', () => {
  expect([0, -0.3, 940, 84_200, 999_700, 1_254_000, 12_000_000, -2_500_000, -61_000].map(euros)).toEqual([
    '€0', '€0', '€940', '€84k', '€1.00M', '€1.25M', '€12.0M', '-€2.50M', '-€61k',
  ]);
});
