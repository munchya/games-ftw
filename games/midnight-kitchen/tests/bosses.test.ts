import { expect, test } from 'vitest';
import { ENEMIES } from '../src/data/enemies';
import { hpScale, waveAt } from '../src/data/waves';
import { Game } from '../src/sim/game';
import { waveStatus } from '../src/ui/status';
import { place, run } from './helpers';

const kinds = (wave: number) => waveAt(wave).map(g => g.kind);

function quiet(): Game {
  const game = new Game();
  game.startWave();
  (game as unknown as { pending: unknown[] }).pending = [];
  return game;
}

test('the queen comes in waves 25, 35 and 45, the raccoon in 30, 40 and 50', () => {
  for (let wave = 1; wave <= 60; wave++) {
    expect(kinds(wave).includes('queen'), `queen in ${wave}`).toBe(wave > 20 && wave % 10 === 5);
    expect(kinds(wave).includes('raccoon'), `raccoon in ${wave}`).toBe(wave > 20 && wave % 10 === 0);
  }
});

test('the raccoon comes instead of the rats, as with them it would eat a whole cake', () => {
  expect(kinds(30)).not.toContain('boss');
});

test('after wave 20 health grows by 8% a wave, and never drops before', () => {
  expect(hpScale(21) / hpScale(20)).toBeCloseTo(1.08);
  expect(hpScale(45) / hpScale(44)).toBeCloseTo(1.08);
  for (let wave = 2; wave <= 21; wave++) expect(hpScale(wave)).toBeGreaterThan(hpScale(wave - 1));
});

test('the queen drops ants where she walks, but not while frozen', () => {
  const game = quiet();
  const queen = place(game, 'queen', 3, 1e6);
  queen.frozenLeft = 6;
  run(game, 5.9);
  expect(game.enemies).toHaveLength(1);
  run(game, ENEMIES.queen.brood!.every + 0.5);
  const ant = game.enemies.find(e => e.kind === 'normal')!;
  expect(ant.route).toBe(queen.route);
  expect(ant.distance).toBeGreaterThan(3);
  expect(waveStatus(game).progress).toBeGreaterThanOrEqual(0);
});

test('the raccoon takes no notice of ice and eats ten bites', () => {
  const game = quiet();
  game.cleared = 3;
  game.gold = 1000;
  const raccoon = place(game, 'raccoon', 3, 1e6);
  game.usePower('freeze', game.placeOf(raccoon));
  expect(raccoon.frozenLeft).toBe(0);
  raccoon.distance = game.track.pathLength('top') - 0.001;
  run(game, 0.1);
  expect(game.lives).toBe(10);
});
