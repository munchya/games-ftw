import { expect, test } from 'vitest';
import { TOWER_KINDS } from '../src/data/towers';
import { playBot, type Style } from './bot';

const SEEDS = [1, 2, 3, 4, 5];
const PLANS = [4, 8].flatMap(upgradeFrom => [false, true].map(early => ({ upgradeFrom, early })));

/** Every plan on every seed, with the given share of towers on the left. */
const games = (left: Style['left']) => PLANS.flatMap(plan => SEEDS.map(seed => playBot(TOWER_KINDS, { ...plan, left }, seed)));
const wins = (results: ReturnType<typeof games>) => results.filter(r => r.phase === 'won').length;

const none = games('none');
const half = games('half');
const all = games('all');

test('doing nothing loses before wave 5', () => {
  const result = playBot([]);
  expect(result.phase).toBe('lost');
  expect(result.cleared).toBeLessThan(5);
});

test('a mix spread over the left and the middle wins most games, whatever the entrances', () => {
  expect(wins(half) / half.length).toBeGreaterThanOrEqual(0.8);
});

test('winning still costs some cake', () => {
  expect(half.every(r => r.lives < 20)).toBe(true);
});

test('spreading out beats defending only the middle or only the left', () => {
  expect(wins(half)).toBeGreaterThan(wins(none));
  expect(wins(half)).toBeGreaterThan(wins(all));
});

test('powers help as a last defence, but do not win on their own or save every bite', () => {
  const helped = PLANS.flatMap(plan => SEEDS.map(seed => playBot(TOWER_KINDS, { ...plan, left: 'half', powersFrom: 3 }, seed)));
  expect(wins(helped)).toBeGreaterThanOrEqual(wins(half));
  expect(helped.every(r => r.lives < 20)).toBe(true);
  expect(playBot([], { upgradeFrom: 8, early: false, powersFrom: 1 }).cleared).toBeLessThan(5);
  // Many whole games, which take a while on a slow machine.
}, 30_000);
