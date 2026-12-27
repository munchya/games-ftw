import { expect, test } from 'vitest';
import { loadBest, saveBest, type Slot, type Store } from '../src/ui/best';

const SLOT: Slot = { map: 'kitchen', difficulty: 'normal' };

function memory(initial?: string): { store: () => Store; value: () => string | undefined } {
  let value = initial;
  return {
    store: () => ({
      getItem: () => value ?? null,
      setItem: (_key, next) => {
        value = next;
      },
      removeItem: () => {
        value = undefined;
      },
    }),
    value: () => value,
  };
}

const broken = (): never => {
  throw new Error('blocked');
};

test('the first result is a new best', () => {
  const { store } = memory();
  expect(loadBest(store, SLOT)).toBeNull();
  expect(saveBest(store, SLOT, { cleared: 3, lives: 0 })).toBe(true);
  expect(loadBest(store, SLOT)).toEqual({ cleared: 3, lives: 0 });
});

test('more waves win, then more lives', () => {
  const { store } = memory();
  saveBest(store, SLOT, { cleared: 10, lives: 5 });
  expect(saveBest(store, SLOT, { cleared: 11, lives: 0 })).toBe(true);
  expect(saveBest(store, SLOT, { cleared: 11, lives: 2 })).toBe(true);
});

test('a worse or equal result changes nothing', () => {
  const { store, value } = memory();
  saveBest(store, SLOT, { cleared: 10, lives: 5 });
  const before = value();
  expect(saveBest(store, SLOT, { cleared: 10, lives: 5 })).toBe(false);
  expect(saveBest(store, SLOT, { cleared: 9, lives: 20 })).toBe(false);
  expect(value()).toBe(before);
});

test.each(['{oops', '{"cleared":"x"}', 'null', '7', '{"cleared":-1,"lives":2}'])('ignores garbage: %s', text => {
  expect(loadBest(memory(text).store, SLOT)).toBeNull();
});

test('survives blocked storage', () => {
  expect(loadBest(broken, SLOT)).toBeNull();
  expect(loadBest(() => ({ getItem: broken, setItem: broken, removeItem: broken }), SLOT)).toBeNull();
  expect(() => saveBest(() => ({ getItem: () => null, setItem: broken, removeItem: broken }), SLOT, { cleared: 1, lives: 1 })).not.toThrow();
  expect(() => saveBest(broken, SLOT, { cleared: 1, lives: 1 })).not.toThrow();
});
