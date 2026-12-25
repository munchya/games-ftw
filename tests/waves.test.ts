import { expect, test } from 'vitest';
import { pathLength } from '../src/sim/path';
import { Game } from '../src/sim/game';
import { place, run, runUntil } from './helpers';

/** Wave 20 with everything spawned and only a boss left, about to reach the cake. */
function lastBoss(lives: number): Game {
  const game = new Game();
  game.wave = 20;
  game.cleared = 19;
  game.phase = 'wave';
  game.lives = lives;
  place(game, 'boss', pathLength('top') - 0.01);
  run(game, 1);
  return game;
}

test('waits for the player before wave 1', () => {
  const game = new Game();
  run(game, 60);
  expect(game.wave).toBe(0);
  expect(game.phase).toBe('ready');
  expect(game.earlyBonus()).toBe(0);
});

test('spawns the whole wave', () => {
  const game = new Game();
  expect(game.startWave()).toBe(true);
  const seen = new Map<number, number>();
  runUntil(game, () => {
    for (const e of game.enemies) seen.set(e.id, e.maxHp);
    return game.phase !== 'wave';
  });
  expect([...seen.values()]).toEqual(Array(8).fill(40));
});

test('leaks cost lives', () => {
  const game = new Game();
  game.startWave();
  runUntil(game, () => game.phase !== 'wave');
  expect(game.lives).toBe(12);
  expect(game.phase).toBe('countdown');
  expect(game.cleared).toBe(1);
  const leaks = game.drainEvents().filter(e => e.type === 'leaked');
  expect(leaks).toHaveLength(8);
  expect(game.drainEvents()).toEqual([]);
});

test('starting early pays 2 gold per second left', () => {
  const game = new Game();
  game.startWave();
  runUntil(game, () => game.phase === 'countdown');
  const gold = game.gold;
  expect(game.earlyBonus()).toBe(30);
  expect(game.startWave()).toBe(true);
  expect(game.gold).toBe(gold + 30);
  expect(game.wave).toBe(2);
});

test('letting the countdown run out starts the wave without a bonus', () => {
  const game = new Game();
  game.startWave();
  runUntil(game, () => game.phase === 'countdown');
  const gold = game.gold;
  run(game, 15.1);
  expect(game.wave).toBe(2);
  expect(game.phase).toBe('wave');
  expect(game.gold).toBe(gold);
});

test('cannot start a wave during a wave', () => {
  const game = new Game();
  game.startWave();
  expect(game.startWave()).toBe(false);
  expect(game.wave).toBe(1);
});

test('a boss leak clamps lives at zero and loses, even at the end of wave 20', () => {
  const game = lastBoss(3);
  expect(game.lives).toBe(0);
  expect(game.phase).toBe('lost');
  const types = game.drainEvents().map(e => e.type);
  expect(types).toContain('lost');
  expect(types).not.toContain('won');
});

test('surviving the final leak wins', () => {
  const game = lastBoss(6);
  expect(game.lives).toBe(1);
  expect(game.phase).toBe('won');
  expect(game.cleared).toBe(20);
});

test('nothing changes once the game is over', () => {
  const game = lastBoss(3);
  game.gold = 1000;
  expect(game.build('arrow', 0, 0)).toBeNull();
  expect(game.startWave()).toBe(false);
  const won = new Game();
  const { id } = won.build('arrow', 0, 0)!;
  won.phase = 'won';
  expect(won.upgrade(id)).toBe(false);
  expect(won.sell(id)).toBe(false);
});
