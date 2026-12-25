import { expect, test } from 'vitest';
import { TOWER_KINDS } from '../src/data/towers';
import type { TowerKind } from '../src/sim/types';
import { playBot, type Style } from './bot';

const STYLES: Style[] = [3, 4, 6, 8, 11].flatMap(upgradeFrom => [false, true].map(early => ({ upgradeFrom, early })));
const everyStyle = (kinds: TowerKind[]) => STYLES.map(style => playBot(kinds, style));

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

test('a mix wins with most ways of playing', () => {
  const wins = everyStyle(['arrow', 'cannon', 'frost', 'sniper']).filter(r => r.phase === 'won');
  expect(wins.length).toBeGreaterThan(STYLES.length / 2);
});

test.each(TOWER_KINDS)('%s alone never wins, however it is played', kind => {
  expect(everyStyle([kind]).filter(r => r.phase === 'won')).toEqual([]);
});
