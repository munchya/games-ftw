import { expect, test } from 'vitest';
import { TOWERS } from '../src/data/towers';
import { Game } from '../src/sim/game';
import { statsAt } from '../src/sim/stats';
import { place, volley } from './helpers';

test('plain tiles leave a tower as it is', () => {
  expect(statsAt('sniper', 1, 0, 0)).toEqual(TOWERS.sniper[1]);
});

test('the board adds 20% range and nothing else', () => {
  const stats = statsAt('sniper', 0, 11, 4);
  expect(stats.range).toBeCloseTo(TOWERS.sniper[0].range * 1.2);
  expect({ ...stats, range: 0 }).toEqual({ ...TOWERS.sniper[0], range: 0 });
});

test('the stove adds 25% damage and nothing else', () => {
  const stats = statsAt('sniper', 0, 15, 4);
  expect(stats.damage).toBeCloseTo(TOWERS.sniper[0].damage * 1.25);
  expect({ ...stats, damage: 0 }).toEqual({ ...TOWERS.sniper[0], damage: 0 });
});

test('a tower on the stove really hits harder', () => {
  const game = new Game();
  game.gold = 1000;
  game.phase = 'wave';
  game.build('sniper', 15, 3);
  const target = place(game, 'boss', 27);
  volley(game);
  expect(target.maxHp - target.hp).toBeCloseTo(TOWERS.sniper[0].damage * 1.25);
});

test('refuses ice on the stove and anything in the puddle, for free', () => {
  const game = new Game();
  expect(game.build('frost', 15, 4)).toBeNull();
  expect(game.build('arrow', 5, 8)).toBeNull();
  expect(game.gold).toBe(new Game().gold);
});
