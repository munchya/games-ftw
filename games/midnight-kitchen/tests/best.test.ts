import { expect, test } from 'vitest';
import { loadBest, saveBest, type Store } from '../src/ui/best';

function memory(initial?: string): { store: () => Store; value: () => string | undefined } {
  let value = initial;
  return {
    store: () => ({
      getItem: () => value ?? null,
      setItem: (_key, next) => {
        value = next;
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
  expect(loadBest(store)).toBeNull();
  expect(saveBest(store, { cleared: 3, lives: 0 })).toBe(true);
  expect(loadBest(store)).toEqual({ cleared: 3, lives: 0 });
});

test('more waves win, then more lives', () => {
  const { store } = memory();
  saveBest(store, { cleared: 10, lives: 5 });
  expect(saveBest(store, { cleared: 11, lives: 0 })).toBe(true);
  expect(saveBest(store, { cleared: 11, lives: 2 })).toBe(true);
});

test('a worse or equal result changes nothing', () => {
  const { store, value } = memory();
  saveBest(store, { cleared: 10, lives: 5 });
  const before = value();
  expect(saveBest(store, { cleared: 10, lives: 5 })).toBe(false);
  expect(saveBest(store, { cleared: 9, lives: 20 })).toBe(false);
  expect(value()).toBe(before);
});

test.each(['{oops', '{"cleared":"x"}', 'null', '7', '{"cleared":-1,"lives":2}'])('ignores garbage: %s', text => {
  expect(loadBest(memory(text).store)).toBeNull();
});

test('survives blocked storage', () => {
  expect(loadBest(broken)).toBeNull();
  expect(loadBest(() => ({ getItem: broken, setItem: broken }))).toBeNull();
  expect(() => saveBest(() => ({ getItem: () => null, setItem: broken }), { cleared: 1, lives: 1 })).not.toThrow();
  expect(() => saveBest(broken, { cleared: 1, lives: 1 })).not.toThrow();
});
