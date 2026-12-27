import { expect, test } from 'vitest';
import { ENEMIES } from '../src/data/enemies';
import { Game } from '../src/sim/game';
import { place, run, volley } from './helpers';

function wave(): Game {
  const game = new Game();
  game.gold = 1000;
  game.phase = 'wave';
  game.wave = 1;
  game.cleared = 9;
  return game;
}

test('ice hurts a moth but does not slow it, and Deep Freeze leaves it moving', () => {
  const game = wave();
  game.build('frost', 2, 2);
  const moth = place(game, 'moth', 3, 500);
  volley(game);
  expect(moth.hp).toBeLessThan(500);
  expect(moth.slowFactor).toBe(1);
  game.usePower('freeze', game.placeOf(moth));
  expect(moth.frozenLeft).toBe(0);
});

test('a snail heals the bugs near it, but not itself, other snails, or beyond full health', () => {
  const game = wave();
  const { share, every } = ENEMIES.snail.heals!;
  const snail = place(game, 'snail', 5);
  const other = place(game, 'snail', 5.2);
  const hurt = place(game, 'armored', 5.5);
  const scratched = place(game, 'armored', 4.8);
  const far = place(game, 'armored', 12);
  for (const e of [snail, other, hurt, far]) e.hp = 40;
  scratched.hp = scratched.maxHp - 0.1;
  run(game, every - 0.1);
  expect(hurt.hp).toBe(40);
  // Only one of them is due, so its share arrives once.
  other.sinceTrick = 0;
  run(game, 0.15);
  expect(hurt.hp).toBeCloseTo(40 + hurt.maxHp * share);
  expect(scratched.hp).toBe(scratched.maxHp);
  expect([snail.hp, other.hp, far.hp]).toEqual([40, 40, 40]);
  expect(game.drainEvents().map(e => e.type)).toContain('healed');
});

test('a frozen snail does not heal', () => {
  const game = wave();
  const snail = place(game, 'snail', 5);
  const hurt = place(game, 'normal', 5.2);
  hurt.hp = 10;
  snail.frozenLeft = hurt.frozenLeft = 5;
  run(game, 4);
  expect(hurt.hp).toBe(10);
});

test('a spider ties up the nearest tower, which fires again once the web is gone', () => {
  const game = wave();
  const { every, seconds } = ENEMIES.spider.webs!;
  const near = game.build('arrow', 3, 2)!;
  const further = game.build('arrow', 3, 3)!;
  const spider = place(game, 'spider', 4, 1e6);
  spider.sinceTrick = every;
  game.step();
  expect(near.webbedLeft).toBeGreaterThan(0);
  expect(further.webbedLeft).toBe(0);
  expect(game.drainEvents()).toContainEqual({ type: 'webbed', from: expect.anything(), at: { x: 3, y: 2 } });
  near.aim = null;
  spider.frozenLeft = 60;
  run(game, seconds - 0.2);
  expect(near.aim).toBeNull();
  run(game, 0.5);
  expect(near.aim).not.toBeNull();
});

test('a spider with no tower near it saves its web', () => {
  const game = wave();
  const spider = place(game, 'spider', 3);
  run(game, 1);
  spider.sinceTrick = 99;
  game.step();
  expect(game.drainEvents().some(e => e.type === 'webbed')).toBe(false);
  expect(spider.sinceTrick).toBeGreaterThan(98);
});
