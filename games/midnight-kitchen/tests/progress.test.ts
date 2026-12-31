import { expect, test } from 'vitest';
import { DIFFICULTY_IDS } from '../src/data/difficulty';
import { MAP_IDS } from '../src/data/maps';
import { ITEM_IDS, PANTRY } from '../src/data/pantry';
import { STAR_IDS } from '../src/data/stars';
import { saveBest, type Slot, type Store } from '../src/ui/best';
import { award, buy, earned, left, loadProgress, settle, starsOf, takeBack } from '../src/ui/progress';

const SLOT: Slot = { map: 'picnic', difficulty: 'hard' };
const KEY = 'games-ftw.midnight-kitchen.progress';

function memory(initial: Record<string, string> = {}) {
  const box = new Map(Object.entries(initial));
  const store = (): Store => ({ getItem: k => box.get(k) ?? null, setItem: (k, v) => void box.set(k, v), removeItem: k => void box.delete(k) });
  return { box, store };
}

const broken = (): never => {
  throw new Error('blocked');
};

function everything(store: () => Store): void {
  for (const map of MAP_IDS) for (const difficulty of DIFFICULTY_IDS) award(store, { map, difficulty }, STAR_IDS);
}

test('stars are kept per map and difficulty, and each counts once', () => {
  const { store } = memory();
  expect(award(store, SLOT, ['saved', 'rule'])).toEqual(['saved', 'rule']);
  expect(award(store, SLOT, ['saved', 'tidy'])).toEqual(['tidy']);
  expect(starsOf(loadProgress(store), SLOT)).toEqual(['saved', 'tidy', 'rule']);
  expect(starsOf(loadProgress(store), { ...SLOT, difficulty: 'easy' })).toEqual([]);
  expect(earned(loadProgress(store))).toBe(3);
});

test('all stars buy everything, and nothing beyond that', () => {
  const { store } = memory();
  everything(store);
  expect(left(loadProgress(store))).toBe(27);
  for (const id of ITEM_IDS) for (const _ of PANTRY[id].costs) expect(buy(store, id)).toBe(true);
  expect(left(loadProgress(store))).toBe(0);
  for (const id of ITEM_IDS) expect(buy(store, id)).toBe(false);
});

test('what is too dear is not sold, and stars can be taken back', () => {
  const { store } = memory();
  award(store, SLOT, STAR_IDS);
  expect(buy(store, 'mill')).toBe(false);
  expect(buy(store, 'jar')).toBe(true);
  expect(buy(store, 'jar')).toBe(true);
  expect(buy(store, 'jar')).toBe(false);
  expect(left(loadProgress(store))).toBe(1);
  takeBack(store);
  expect(left(loadProgress(store))).toBe(3);
  expect(loadProgress(store).stock.jar).toBe(0);
});

test('wins from before there were stars count', () => {
  const { store } = memory();
  saveBest(store, SLOT, { cleared: 20, lives: 10 });
  saveBest(store, { map: 'kitchen', difficulty: 'normal' }, { cleared: 20, lives: 14 });
  saveBest(store, { map: 'fridge', difficulty: 'easy' }, { cleared: 27, lives: 0 });
  saveBest(store, { map: 'fridge', difficulty: 'hard' }, { cleared: 19, lives: 0 });
  const progress = loadProgress(store);
  expect(starsOf(progress, SLOT)).toEqual(['saved', 'tidy']);
  expect(starsOf(progress, { map: 'kitchen', difficulty: 'normal' })).toEqual(['saved']);
  expect(starsOf(progress, { map: 'fridge', difficulty: 'easy' })).toEqual(['saved']);
  expect(earned(progress)).toBe(4);
});

test('they stay when an endless game later replaces the best', () => {
  const { store } = memory();
  saveBest(store, SLOT, { cleared: 20, lives: 18 });
  settle(store);
  saveBest(store, SLOT, { cleared: 31, lives: 0 });
  expect(starsOf(loadProgress(store), SLOT)).toEqual(['saved', 'tidy']);
});

test('stock worth more than the stars is dropped, and the stars stay', () => {
  const { store } = memory({ [KEY]: JSON.stringify({ version: 1, stars: { 'picnic.hard': ['saved'] }, stock: { coffee: 1 } }) });
  const progress = loadProgress(store);
  expect(earned(progress)).toBe(1);
  expect(left(progress)).toBe(1);
  expect(progress.stock.coffee).toBe(0);
});

test.each([
  '{oops', 'null', '7', '[]', '{"stars":7}', '{"stars":{"attic.easy":["saved"],"picnic.hard":["gold",3]},"stock":{"jar":-1,"mill":"x"}}', '{"stars":{"picnic.hard":"saved"},"stock":{"jar":99}}',
])('garbage gives nothing: %s', text => {
  const progress = loadProgress(memory({ [KEY]: text }).store);
  expect(earned(progress)).toBe(0);
  expect(left(progress)).toBe(0);
});

test('the same star twice counts once', () => {
  expect(earned(loadProgress(memory({ [KEY]: '{"stars":{"picnic.hard":["saved","saved"]}}' }).store))).toBe(1);
});

test('survives blocked storage', () => {
  expect(earned(loadProgress(broken))).toBe(0);
  expect(award(broken, SLOT, ['saved'])).toEqual(['saved']);
  expect(buy(broken, 'jar')).toBe(false);
  expect(() => settle(broken)).not.toThrow();
  expect(() => takeBack(broken)).not.toThrow();
});
