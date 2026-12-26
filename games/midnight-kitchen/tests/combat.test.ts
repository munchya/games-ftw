import { expect, test } from 'vitest';
import { Game } from '../src/sim/game';
import type { EnemyKind, TowerKind } from '../src/sim/types';
import { place, run, volley } from './helpers';

/** A running wave with one tower at (2, 2), one tile below the path at distance 3. */
function withTower(kind: TowerKind): Game {
  const game = new Game();
  game.gold = 1000;
  game.build(kind, 2, 2);
  game.gold = 0;
  game.phase = 'wave';
  game.wave = 1;
  return game;
}

test('targets the enemy furthest along', () => {
  const game = withTower('arrow');
  const behind = place(game, 'normal', 2);
  const leader = place(game, 'normal', 3);
  volley(game);
  expect(leader.hp).toBe(34);
  expect(behind.hp).toBe(40);
});

test('ignores enemies out of range', () => {
  const game = withTower('arrow');
  const far = place(game, 'normal', 10);
  const near = place(game, 'normal', 3);
  volley(game);
  expect(far.hp).toBe(40);
  expect(near.hp).toBe(34);
});

test.each<[TowerKind, EnemyKind, number]>([
  ['arrow', 'armored', 1],
  ['frost', 'armored', 4],
  ['sniper', 'armored', 47],
])('%s does the right damage through armor', (tower, enemy, damage) => {
  const game = withTower(tower);
  const target = place(game, enemy, 3);
  volley(game);
  expect(target.maxHp - target.hp).toBe(damage);
});

test('cannon splash reaches exactly one tile', () => {
  const game = withTower('cannon');
  const target = place(game, 'normal', 4);
  const beside = place(game, 'normal', 4);
  const oneTile = place(game, 'normal', 3);
  const outside = place(game, 'normal', 2.5);
  volley(game);
  expect([target.hp, beside.hp, oneTile.hp, outside.hp]).toEqual([20, 20, 20, 40]);
});

test('frost slows its target', () => {
  const game = withTower('frost');
  const enemy = place(game, 'normal', 3);
  volley(game);
  expect(enemy.slowFactor).toBe(0.5);
  const before = enemy.distance;
  run(game, 1);
  expect(enemy.distance - before).toBeCloseTo(0.75);
});

test('a slow wears off', () => {
  const game = new Game();
  game.phase = 'wave';
  const enemy = place(game, 'normal', 0);
  enemy.slowFactor = 0.6;
  enemy.slowLeft = 1;
  run(game, 1.1);
  expect(enemy.slowFactor).toBe(1);
});

test('a weaker slow does not replace a stronger one', () => {
  const game = withTower('frost');
  const enemy = place(game, 'normal', 3);
  enemy.slowFactor = 0.4;
  enemy.slowLeft = 1;
  volley(game);
  expect(enemy.hp).toBe(24);
  expect(enemy.slowFactor).toBe(0.4);
  expect(enemy.slowLeft).toBeLessThan(1);
});

test('a kill pays once with two towers firing', () => {
  const game = withTower('arrow');
  game.gold = 50;
  game.build('arrow', 3, 2);
  place(game, 'normal', 3, 5);
  place(game, 'boss', 0);
  volley(game);
  expect(game.gold).toBe(9);
  expect(game.drainEvents().filter(e => e.type === 'killed')).toHaveLength(1);
});

test('an arrow fires twice in its first 0.75 seconds', () => {
  const game = withTower('arrow');
  place(game, 'boss', 3);
  run(game, 0.75);
  expect(game.drainEvents().filter(e => e.type === 'shot')).toHaveLength(2);
});

test('towers reload between waves', () => {
  const game = withTower('sniper');
  place(game, 'swarm', 3);
  volley(game);
  expect(game.phase).toBe('countdown');
  expect(game.towers[0].cooldown).toBeGreaterThan(1);
  run(game, 3);
  expect(game.towers[0].cooldown).toBe(0);
});
