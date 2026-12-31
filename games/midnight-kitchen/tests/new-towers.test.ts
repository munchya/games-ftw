import { expect, test } from 'vitest';
import { EMPTY_STOCK } from '../src/data/pantry';
import { TOWERS } from '../src/data/towers';
import { Game } from '../src/sim/game';
import { place, run } from './helpers';

/** In a wave with nothing coming but what the test puts there. */
function kitchen(): Game {
  const game = new Game(1, { stock: { ...EMPTY_STOCK, mill: 1, coffee: 1 } });
  game.startWave();
  (game as unknown as { pending: unknown[] }).pending = [];
  game.gold = 10_000;
  return game;
}

test('the pepper mill hits every bug in reach at once, and none beyond', () => {
  const game = kitchen();
  // The top trail runs along y = 1 from x = -1.
  game.build('mill', 2, 2);
  const near = [place(game, 'normal', 2.5, 500), place(game, 'normal', 3, 500), place(game, 'normal', 3.5, 500)];
  const far = place(game, 'normal', 6, 500);
  game.step();
  for (const bug of near) expect(bug.maxHp - bug.hp).toBeCloseTo(TOWERS.mill[0].damage);
  expect(far.hp).toBe(500);
  expect(game.shots).toHaveLength(0);
  expect(game.drainEvents().filter(e => e.type === 'ground')).toHaveLength(1);
});

test('the pepper mill waits while there is nothing in reach', () => {
  const game = kitchen();
  const mill = game.build('mill', 2, 2)!;
  place(game, 'normal', 7, 500);
  game.step();
  expect(mill.cooldown).toBe(0);
});

/** Shots of a toothpick launcher in ten seconds. */
function shots(prepare: (game: Game) => void): number {
  const game = kitchen();
  game.build('arrow', 2, 2);
  prepare(game);
  const bug = place(game, 'normal', 3, 1e9);
  let count = 0;
  for (let i = 0; i < 600; i++) {
    bug.distance = 3;
    game.step();
    count += game.drainEvents().filter(e => e.type === 'shot').length;
  }
  return count;
}

test('a coffee pot speeds up the towers in its reach by its level', () => {
  const plain = shots(() => {});
  const one = shots(g => void g.build('coffee', 2, 3));
  expect(one / plain).toBeGreaterThan(1.14);
  expect(one / plain).toBeLessThan(1.26);
  const top = shots(g => {
    const { id } = g.build('coffee', 2, 3)!;
    g.upgrade(id);
    g.upgrade(id);
  });
  expect(top).toBeGreaterThan(one);
});

test('two pots do not add up, one far away does nothing, and a webbed one stops', () => {
  const one = shots(g => void g.build('coffee', 2, 3));
  expect(shots(g => { g.build('coffee', 2, 3); g.build('coffee', 1, 2); })).toBe(one);
  expect(shots(g => void g.build('coffee', 12, 10))).toBe(shots(() => {}));
  expect(shots(g => { g.build('coffee', 2, 3)!.webbedLeft = 100; })).toBe(shots(() => {}));
});

test('a coffee pot never fires', () => {
  const game = kitchen();
  game.build('coffee', 2, 2);
  const bug = place(game, 'normal', 3, 500);
  run(game, 1);
  expect(bug.hp).toBe(500);
  expect(game.drainEvents().some(e => e.type === 'shot' || e.type === 'ground')).toBe(false);
});
