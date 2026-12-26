import { expect, test } from 'vitest';
import { TOWER_KINDS } from '../src/data/towers';
import { Game } from '../src/sim/game';
import type { TowerKind } from '../src/sim/types';
import { place, run, volley } from './helpers';

/** A running wave with towers side by side from (2, 2), just below the trail. */
function withTowers(...kinds: TowerKind[]): Game {
  const game = new Game();
  game.gold = 1000;
  kinds.forEach((kind, i) => game.build(kind, 2 + i, 2));
  game.gold = 0;
  game.phase = 'wave';
  game.wave = 1;
  return game;
}

test.each(TOWER_KINDS)('%s does nothing to a bug until its shot lands', kind => {
  const game = withTowers(kind);
  const bug = place(game, 'boss', 3);
  game.step();
  expect(game.shots).toHaveLength(1);
  expect(game.shots[0].flight).toBeGreaterThan(0.04);
  while (game.shots.length > 0) {
    expect(bug.hp).toBe(bug.maxHp);
    expect(bug.slowFactor).toBe(1);
    game.drainEvents();
    game.step();
  }
  expect(bug.hp).toBeLessThan(bug.maxHp);
  // The landing and the hit are news of the same step.
  expect(game.drainEvents().map(e => e.type)).toEqual(['landed', 'hit']);
});

test.each(TOWER_KINDS)('%s follows even the fastest bug', kind => {
  const game = withTowers(kind);
  const bug = place(game, 'fast', 3, 1000);
  volley(game);
  expect(bug.hp).toBeLessThan(1000);
});

test('popcorn bursts where its bug is when it lands, not where it was', () => {
  const game = withTowers('cannon');
  const runner = place(game, 'fast', 3, 1000);
  // Within the blast when the shot is fired, left behind when it lands.
  const behind = place(game, 'normal', 2.2, 1000);
  behind.frozenLeft = 10;
  volley(game);
  expect(runner.hp).toBeLessThan(1000);
  expect(behind.hp).toBe(1000);
});

test('towers do not waste shots on a bug that is as good as gone', () => {
  const game = withTowers('arrow', 'arrow');
  const weak = place(game, 'normal', 3.5, 5);
  const next = place(game, 'normal', 3, 100);
  game.step();
  expect(game.shots.map(s => s.target)).toEqual([weak, next]);
});

test('a shot whose bug is gone lands without hurting or paying for anything', () => {
  const game = withTowers('arrow');
  const bug = place(game, 'normal', 3);
  const other = place(game, 'normal', 2.9);
  game.step();
  bug.hp = 0;
  game.enemies.splice(0, 1);
  volley(game);
  expect(other.hp).toBe(other.maxHp);
  expect(game.gold).toBe(0);
});

test('shots still in the air when the game ends land without changing it', () => {
  const game = withTowers('cannon');
  const bug = place(game, 'boss', 3);
  game.step();
  game.phase = 'lost';
  run(game, 1);
  expect(game.shots).toHaveLength(0);
  expect(bug.hp).toBe(bug.maxHp);
});
