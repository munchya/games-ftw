import { expect, test } from 'vitest';
import { TOWER_KINDS } from '../src/data/towers';
import { playBot } from './bot';

test('doing nothing loses before wave 5', () => {
  const result = playBot([]);
  expect(result.phase).toBe('lost');
  expect(result.cleared).toBeLessThan(5);
});

test('a mix of towers wins, but not untouched', () => {
  const result = playBot(['arrow', 'cannon', 'frost', 'sniper']);
  expect(result.phase).toBe('won');
  expect(result.lives).toBeGreaterThanOrEqual(1);
  expect(result.lives).toBeLessThanOrEqual(19);
});

test.each(TOWER_KINDS)('%s alone does worse than the mix', kind => {
  const mix = playBot(['arrow', 'cannon', 'frost', 'sniper']);
  const alone = playBot([kind]);
  const score = (r: typeof mix) => r.cleared * 100 + r.lives;
  expect(score(alone)).toBeLessThan(score(mix));
});
