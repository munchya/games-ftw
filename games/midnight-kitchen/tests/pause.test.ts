import { expect, test } from 'vitest';
import { Game } from '../src/sim/game';
import { place } from './helpers';

/** A running wave with every power unlocked, and a switch for the pause. */
function setup() {
  const pause = { on: false };
  const game = new Game(1, { held: () => pause.on });
  game.gold = 1000;
  const { id } = game.build('arrow', 2, 2)!;
  game.phase = 'wave';
  game.wave = 11;
  game.cleared = 10;
  place(game, 'boss', 3);
  game.drainEvents();
  return { game, id, pause };
}

test('nothing on the counter can be changed while the game is paused', () => {
  const { game, id, pause } = setup();
  pause.on = true;
  expect(game.build('arrow', 0, 0)).toBeNull();
  expect(game.upgrade(id)).toBe(false);
  expect(game.sell(id)).toBe(false);
  expect(game.usePower('blast', { x: 2, y: 1 })).toBe(false);
  expect(game.usePower('rush')).toBe(false);
  game.phase = 'countdown';
  game.countdown = 10;
  expect(game.startWave()).toBe(false);
  expect(game.gold).toBe(1000 - 50);
  expect(game.towers).toHaveLength(1);
  expect(game.drainEvents()).toEqual([]);
});

test('everything works again after resuming', () => {
  const { game, id, pause } = setup();
  pause.on = true;
  pause.on = false;
  expect(game.build('arrow', 0, 0)).not.toBeNull();
  expect(game.upgrade(id)).toBe(true);
  expect(game.usePower('blast', { x: 2, y: 1 })).toBe(true);
  expect(game.sell(id)).toBe(true);
});
