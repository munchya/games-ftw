import { expect, test } from 'vitest';
import { Game } from '../src/sim/game';

test('starts with 250 gold and 20 lives', () => {
  const game = new Game();
  expect(game.gold).toBe(250);
  expect(game.lives).toBe(20);
});

test('build charges once', () => {
  const game = new Game();
  expect(game.build('arrow', 0, 0)).not.toBeNull();
  expect(game.gold).toBe(200);
  expect(game.build('arrow', 0, 0)).toBeNull();
  expect(game.gold).toBe(200);
  expect(game.towers).toHaveLength(1);
});

test('refuses path, off-grid and unaffordable builds', () => {
  const game = new Game();
  expect(game.build('arrow', 4, 5)).toBeNull();
  expect(game.build('arrow', 20, 0)).toBeNull();
  expect(game.gold).toBe(250);
  game.gold = 89;
  expect(game.build('cannon', 0, 0)).toBeNull();
  expect(game.gold).toBe(89);
  expect(game.towers).toHaveLength(0);
});

test('upgrades twice then stops', () => {
  const game = new Game();
  game.gold = 1000;
  const { id } = game.build('arrow', 0, 0)!;
  expect(game.upgradeCost(id)).toBe(40);
  expect(game.upgrade(id)).toBe(true);
  expect(game.gold).toBe(910);
  expect(game.upgrade(id)).toBe(true);
  expect(game.gold).toBe(830);
  expect(game.upgradeCost(id)).toBeNull();
  expect(game.upgrade(id)).toBe(false);
  expect(game.gold).toBe(830);
});

test('refuses an unaffordable upgrade', () => {
  const game = new Game();
  const { id } = game.build('arrow', 0, 0)!;
  game.gold = 39;
  expect(game.upgrade(id)).toBe(false);
  expect(game.gold).toBe(39);
});

test('sells once', () => {
  const game = new Game();
  const { id } = game.build('arrow', 0, 0)!;
  game.upgrade(id);
  expect(game.gold).toBe(160);
  expect(game.sellValue(id)).toBe(63);
  expect(game.sell(id)).toBe(true);
  expect(game.gold).toBe(223);
  expect(game.sell(id)).toBe(false);
  expect(game.sellValue(id)).toBe(0);
  expect(game.gold).toBe(223);
  expect(game.build('arrow', 0, 0)).not.toBeNull();
});
