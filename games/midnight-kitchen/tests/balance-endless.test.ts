import { expect, test } from 'vitest';
import { SHOOTERS } from '../src/data/towers';
import { playBot } from './bot';

const LIMIT = 150;

test('an endless game goes well past the first waves, and ends', () => {
  const reached = [1, 2, 3].map(seed => playBot(SHOOTERS, { upgradeFrom: 7, early: true, left: 'half', powersFrom: 3, difficulty: 'easy', endlessTo: LIMIT }, seed).cleared);
  console.info('endless reached', reached);
  expect(Math.max(...reached)).toBeGreaterThan(25);
  const ignoring = [1, 2, 3].map(seed => playBot(SHOOTERS, { upgradeFrom: 7, early: true, left: 'half', powersFrom: 3, difficulty: 'easy', recipe: 'none', endlessTo: LIMIT }, seed).cleared);
  expect(Math.max(...reached)).toBeGreaterThan(Math.max(...ignoring));
  for (const wave of reached) expect(wave).toBeLessThan(LIMIT);
}, 90_000);
