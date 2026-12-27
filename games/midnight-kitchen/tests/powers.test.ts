import { expect, test } from 'vitest';
import { POWERS } from '../src/data/powers';
import { hpScale } from '../src/data/waves';
import { Game } from '../src/sim/game';
import { trackOf } from '../src/sim/path';
import { place, run, runUntil } from './helpers';

/** Wave 11 under way with nothing on the counter and crumbs to spare. */
function setup(): Game {
  const game = new Game();
  game.gold = 1000;
  game.phase = 'wave';
  game.wave = 11;
  game.cleared = 10;
  return game;
}

const at = trackOf('kitchen').positionAt(3, 'top');

test('powers stay locked until their wave is cleared', () => {
  const game = setup();
  game.cleared = POWERS.freeze.unlockAfter - 1;
  expect(game.powerState('freeze')).toBe('locked');
  expect(game.usePower('freeze', at)).toBe(false);
  game.cleared++;
  expect(game.powerState('freeze')).toBe('ready');
});

test('clearing that wave says so once', () => {
  const game = setup();
  game.wave = POWERS.blast.unlockAfter;
  game.cleared = game.wave - 1;
  game.step();
  expect(game.drainEvents().filter(e => e.type === 'unlocked')).toEqual([{ type: 'unlocked', power: 'blast' }]);
});

test('a use costs crumbs and needs time to come back', () => {
  const game = setup();
  place(game, 'boss', 0, 1e9);
  expect(game.usePower('freeze', at)).toBe(true);
  expect(game.gold).toBe(1000 - POWERS.freeze.cost);
  expect(game.powerState('freeze')).toBe('cooling');
  expect(game.usePower('freeze', at)).toBe(false);
  runUntil(game, () => game.powerState('freeze') !== 'cooling');
  expect(game.powerState('freeze')).toBe('ready');
});

test('a power can not be used without the crumbs or between waves', () => {
  const game = setup();
  game.gold = POWERS.blast.cost - 1;
  expect(game.powerState('blast')).toBe('poor');
  game.gold++;
  game.phase = 'countdown';
  expect(game.powerState('blast')).toBe('waiting');
  expect(game.usePower('blast', at)).toBe(false);
});

test('freezing stops the bugs in the circle, and only for a while', () => {
  const game = setup();
  const inside = place(game, 'normal', 3);
  const outside = place(game, 'normal', 3 + POWERS.freeze.radius + 0.1);
  game.usePower('freeze', at);
  run(game, 1);
  expect(inside.distance).toBe(3);
  expect(outside.distance).toBeGreaterThan(6);
  run(game, POWERS.freeze.freeze!);
  expect(inside.distance).toBeGreaterThan(3);
});

test('a rat thaws in half the time', () => {
  const game = setup();
  const ant = place(game, 'normal', 3);
  const rat = place(game, 'boss', 3);
  game.usePower('freeze', at);
  expect(rat.frozenLeft).toBe(ant.frozenLeft / 2);
});

test('the kettle ignores shells, keeps up with the waves and pays for its kills', () => {
  const game = setup();
  const beetle = place(game, 'armored', 3, 1e6);
  const ant = place(game, 'normal', 3, 1);
  const outside = place(game, 'normal', 8, 1);
  game.usePower('blast', at);
  expect(beetle.maxHp - beetle.hp).toBeCloseTo(POWERS.blast.damage! * hpScale(11));
  expect(game.enemies).not.toContain(ant);
  expect(game.enemies).toContain(outside);
  expect(game.gold).toBe(1000 - POWERS.blast.cost + 9);
});

test('a sugar rush doubles the shots of every tower, then wears off', () => {
  const shots = (rush: boolean, seconds: number, wait = 0) => {
    const game = setup();
    game.build('arrow', 2, 2);
    place(game, 'boss', 3, 1e9).frozenLeft = 1e9;
    if (rush) expect(game.usePower('rush')).toBe(true);
    run(game, wait);
    game.drainEvents();
    run(game, seconds);
    return game.drainEvents().filter(e => e.type === 'shot').length;
  };
  const { rush } = POWERS.rush;
  expect(shots(false, rush!)).toBeGreaterThan(5);
  expect(Math.abs(shots(true, rush!) - 2 * shots(false, rush!))).toBeLessThanOrEqual(1);
  expect(Math.abs(shots(true, 5, rush! + 1) - shots(false, 5, rush! + 1))).toBeLessThanOrEqual(1);
});

test('a sugar rush does not bring powers back any sooner', () => {
  const game = setup();
  place(game, 'boss', 0, 1e9);
  game.usePower('freeze', at);
  game.usePower('rush');
  run(game, 3);
  expect(game.powerCooldown.freeze).toBeCloseTo(POWERS.freeze.cooldown - 3);
});
