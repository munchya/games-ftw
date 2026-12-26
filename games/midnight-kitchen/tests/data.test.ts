import { expect, test } from 'vitest';
import { hpScale, WAVES } from '../src/data/waves';

test('there are 20 waves with bosses in 10 and 20', () => {
  expect(WAVES).toHaveLength(20);
  expect(WAVES.flatMap((w, i) => (w.some(g => g.kind === 'boss') ? [i + 1] : []))).toEqual([10, 20]);
});

test('enemy health does not scale on wave 1 and grows after', () => {
  expect(hpScale(1)).toBe(1);
  expect(hpScale(20)).toBeGreaterThan(hpScale(10));
});
