import { expect, test } from 'vitest';
import { TOWERS } from '../src/data/towers';
import { Game } from '../src/sim/game';
import { trackOf } from '../src/sim/path';
import { place, volley } from './helpers';

const kitchen = trackOf('kitchen');
const picnic = trackOf('picnic');
const fridge = trackOf('fridge');

test('plain tiles leave a tower as it is', () => {
  expect(kitchen.statsAt('sniper', 1, 0, 0)).toEqual(TOWERS.sniper[1]);
});

test('the board adds 20% range and nothing else', () => {
  const stats = kitchen.statsAt('sniper', 0, 11, 4);
  expect(stats.range).toBeCloseTo(TOWERS.sniper[0].range * 1.2);
  expect({ ...stats, range: 0 }).toEqual({ ...TOWERS.sniper[0], range: 0 });
});

test('the stove adds 25% damage and nothing else', () => {
  const stats = kitchen.statsAt('sniper', 0, 15, 4);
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

test('sugar makes a tower fire faster and changes nothing else', () => {
  const stats = picnic.statsAt('arrow', 0, 6, 6);
  expect(stats.cooldown).toBeCloseTo(TOWERS.arrow[0].cooldown * 0.8);
  expect({ ...stats, cooldown: 0 }).toEqual({ ...TOWERS.arrow[0], cooldown: 0 });
});

test('frost is good for ice, nothing to the others, and no place for chili', () => {
  expect(fridge.statsAt('frost', 0, 13, 4).damage).toBeCloseTo(TOWERS.frost[0].damage * 1.5);
  expect(fridge.statsAt('arrow', 0, 13, 4)).toEqual(TOWERS.arrow[0]);
  expect(fridge.canBuild('sniper', 13, 4)).toBe(false);
  expect(fridge.canBuild('frost', 13, 4)).toBe(true);
});
