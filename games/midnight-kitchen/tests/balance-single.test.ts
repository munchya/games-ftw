import { expect, test } from 'vitest';
import { TOWER_KINDS } from '../src/data/towers';
import { playBot, type Style } from './bot';

const LEFT: Style['left'][] = ['none', 'half', 'all'];
const STYLES: Style[] = [4, 8].flatMap(upgradeFrom =>
  [false, true].flatMap(early => LEFT.map(left => ({ upgradeFrom, early, left }))),
);

test.each(TOWER_KINDS)('%s alone almost never wins, however it is played', kind => {
  const wins = STYLES.filter((style, i) => playBot([kind], style, 1 + (i % 3)).phase === 'won');
  expect(wins.length).toBeLessThanOrEqual(1);
  // Many whole games, which take a while on a slow machine.
}, 30_000);
