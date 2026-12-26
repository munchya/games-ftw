import { expect, test } from 'vitest';
import { Game } from '../src/sim/game';
import { waveStatus } from '../src/ui/status';
import { run, runUntil } from './helpers';

test('before wave 1 it says what is coming', () => {
  expect(waveStatus(new Game())).toEqual({ title: 'Ready when you are', detail: 'First up: 8 ants', progress: 0 });
});

test('during a wave it counts bugs that are walking or still to come', () => {
  const game = new Game();
  game.startWave();
  game.entrances = ['bottom'];
  run(game, 0.5);
  expect(waveStatus(game)).toEqual({ title: '8 bugs left', detail: '8 ants, from the bottom', progress: 0 });
  runUntil(game, () => game.lives === 13);
  game.entrances = ['top', 'bottom'];
  expect(waveStatus(game)).toEqual({ title: '1 bug left', detail: '8 ants, from both sides', progress: 7 / 8 });
});

test('between waves it counts down and names the next wave', () => {
  const game = new Game();
  game.wave = 2;
  game.phase = 'countdown';
  game.countdown = 8.2;
  expect(waveStatus(game)).toEqual({
    title: 'Next wave in 9 s',
    detail: 'Coming: 8 ants, 6 cockroaches',
    progress: 0,
  });
});

test('one of a kind is singular', () => {
  const game = new Game();
  game.wave = 9;
  game.phase = 'countdown';
  expect(waveStatus(game).detail).toBe('Coming: 1 rat, 10 ants');
});

test('it reports the outcome', () => {
  const game = new Game();
  game.phase = 'won';
  expect(waveStatus(game).title).toBe('Cake saved!');
  game.phase = 'lost';
  expect(waveStatus(game).title).toBe('The cake is gone');
});
