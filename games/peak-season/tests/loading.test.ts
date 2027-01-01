import { expect, test } from 'vitest';
import { Settling } from '../src/ui/loading';

const until = (gaps: number[]): number => {
  const settling = new Settling();
  let now = 1000;
  if (settling.step(now)) return 0;
  return gaps.findIndex(gap => settling.step((now += gap))) + 1;
};

test('the loading screen stays through the long first pictures', () => {
  expect(until([6600, 16, 16, 16])).not.toBe(0);
  expect(until([2400, 400, 16, 16, 16])).toBe(4);
});

test('it goes as soon as the game runs, and one slow picture starts the count again', () => {
  expect(until([16, 16, 16])).toBe(2);
  expect(until([16, 300, 16, 16])).toBe(4);
});

test('a slow device does not wait forever', () => {
  expect(until(Array(40).fill(200))).toBe(16);
});
