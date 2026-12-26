import { expect, test } from 'vitest';
import { Game } from '../src/sim/game';
import type { Route } from '../src/sim/types';
import { place, run, volley } from './helpers';

/** The entrances of the first `count` waves, without playing them. */
function rolls(seed: number, count = 20): Route[][] {
  const game = new Game(seed);
  return Array.from({ length: count }, () => {
    game.phase = 'ready';
    game.startWave();
    return game.entrances;
  });
}

test('the same seed gives the same game, another seed a different one', () => {
  expect(rolls(5)).toEqual(rolls(5));
  expect(rolls(5)).not.toEqual(rolls(6));
});

test('waves come from the top, the bottom and both about equally often', () => {
  const counts = { top: 0, bottom: 0, both: 0 };
  for (let seed = 1; seed <= 60; seed++) {
    for (const e of rolls(seed)) counts[e.length === 2 ? 'both' : e[0]]++;
  }
  for (const n of Object.values(counts)) {
    expect(n).toBeGreaterThan(320);
    expect(n).toBeLessThan(480);
  }
});

test('bugs only use the entrances of their wave, and a split wave uses both evenly', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const game = new Game(seed);
    game.startWave();
    run(game, 7);
    const used = game.enemies.map(e => e.route);
    expect(used).toHaveLength(8);
    expect([...new Set(used)].sort()).toEqual([...game.entrances].sort());
    if (game.entrances.length === 2) expect(used.filter(r => r === 'top')).toHaveLength(4);
  }
});

test('towers aim at the bug closest to the cake, whichever trail it is on', () => {
  const game = new Game();
  game.gold = 1000;
  game.phase = 'wave';
  game.build('sniper', 11, 7);
  const bottom = place(game, 'normal', 18, 100, 'bottom');
  const top = place(game, 'normal', 15.5, 100, 'top');
  volley(game);
  expect(top.hp).toBeLessThan(100);
  expect(bottom.hp).toBe(100);
});

test.each([
  ['before the merge pays half again as much', 15, 9],
  ['after the merge pays the normal amount', 17, 6],
])('a bug stopped %s', (_name, distance, gold) => {
  const game = new Game();
  game.gold = 1000;
  game.phase = 'wave';
  game.build('sniper', 11, 7);
  game.gold = 0;
  place(game, 'normal', distance, 1);
  volley(game);
  expect(game.gold).toBe(gold);
  expect(game.drainEvents()).toContainEqual(expect.objectContaining({ type: 'killed', amount: gold }));
});
