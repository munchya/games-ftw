import { expect, test } from 'vitest';
import { DIFFICULTIES } from '../src/data/difficulty';
import { MAPS } from '../src/data/maps';
import { waveAt, WAVES } from '../src/data/waves';
import { Game } from '../src/sim/game';
import type { Difficulty, MapId } from '../src/sim/types';
import { newcomers } from '../src/ui/status';
import { place, run } from './helpers';

/** Health and distance of the first bug, one second after it came out. */
function firstBug(difficulty: Difficulty, map: MapId = 'kitchen') {
  const game = new Game(1, { difficulty, map });
  game.startWave();
  run(game, 1);
  return game.enemies[0];
}

test('difficulty changes health, speed and the crumbs to start with', () => {
  const [easy, normal, hard] = (['easy', 'normal', 'hard'] as const).map(d => firstBug(d));
  expect(easy.maxHp).toBeLessThan(normal.maxHp);
  expect(hard.maxHp).toBeCloseTo(normal.maxHp * DIFFICULTIES.hard.health);
  expect(hard.distance).toBeCloseTo(normal.distance * DIFFICULTIES.hard.speed);
  expect(new Game(1, { difficulty: 'easy' }).gold).toBeGreaterThan(new Game().gold);
});

test('bugs are weaker where the map is harder', () => {
  expect(firstBug('normal', 'fridge').maxHp).toBeCloseTo(firstBug('normal').maxHp * MAPS.fridge.health);
});

/** Everything of the last wave gone but one bug, which is shot. */
function win(): Game {
  const game = new Game();
  game.wave = WAVES.length;
  game.cleared = WAVES.length - 1;
  game.phase = 'wave';
  place(game, 'normal', 3, 0.1);
  game.gold = 100;
  game.build('arrow', 2, 2);
  run(game, 1);
  return game;
}

test('after a win the game can go on without end', () => {
  const game = win();
  expect(game.phase).toBe('won');
  expect(game.goOn()).toBe(true);
  expect(game.goOn()).toBe(false);
  expect(game.save()?.endless).toBe(true);
  game.pick(game.offer![0]);
  expect(game.startWave()).toBe(true);
  expect(game.wave).toBe(21);
  run(game, 1);
  game.enemies.length = 0;
  (game as unknown as { pending: unknown[] }).pending = [];
  run(game, 0.1);
  expect(game.phase).toBe('countdown');
  expect(game.cleared).toBe(21);
});

test('endless waves keep growing, but never beyond what a computer can show', () => {
  const size = (wave: number) => waveAt(wave).reduce((sum, g) => sum + g.count, 0);
  expect(size(31)).toBeGreaterThan(size(21));
  expect(size(41)).toBeGreaterThan(size(31));
  for (const { count } of waveAt(500)) expect(count).toBeLessThanOrEqual(130);
});

test('a new kind of bug is introduced once, before its first wave', () => {
  const game = new Game();
  expect(newcomers(game)).toMatch(/^Ant: /);
  game.phase = 'countdown';
  game.wave = 1;
  expect(newcomers(game)).toBe('');
  game.wave = 5;
  expect(newcomers(game)).toBe('Moth: Ice does not slow or freeze them.');
});
