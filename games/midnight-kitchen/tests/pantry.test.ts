import { expect, test } from 'vitest';
import { EMPTY_STOCK, ITEM_IDS, PANTRY, type Stock } from '../src/data/pantry';
import { POWERS } from '../src/data/powers';
import { WAVES } from '../src/data/waves';
import { Game } from '../src/sim/game';
import type { MapId } from '../src/sim/types';
import { place, run } from './helpers';

const having = (stock: Partial<Stock>, map: MapId = 'kitchen') => new Game(1, { map, stock: { ...EMPTY_STOCK, ...stock } });

/** Kills the last bug of wave 20. */
function win(game: Game): Game {
  game.wave = WAVES.length;
  game.cleared = WAVES.length - 1;
  game.phase = 'wave';
  game.enemies.length = 0;
  place(game, 'normal', 3, 0.1);
  game.gold = 100;
  game.build('arrow', game.track.id === 'kitchen' ? 2 : 3, game.track.id === 'kitchen' ? 2 : 3);
  run(game, 1);
  return game;
}

test('everything in the pantry costs as many stars as there are', () => {
  const total = ITEM_IDS.flatMap(id => PANTRY[id].costs).reduce((a, b) => a + b);
  expect(total).toBe(27);
});

test('a fuller jar gives crumbs to start with', () => {
  expect([0, 1, 2, 3].map(jar => having({ jar }).gold)).toEqual([250, 275, 300, 325]);
});

test('powers get cheaper and come back sooner', () => {
  expect([0, 1, 2].map(bulk => having({ bulk }).powerCost('freeze'))).toEqual([50, 45, 40]);
  const game = having({ bulk: 2, kettle: 2 });
  game.cleared = 6;
  game.startWave();
  game.gold = 100;
  expect(game.usePower('blast', { x: 0, y: 0 })).toBe(true);
  expect(game.gold).toBe(100 - POWERS.blast.cost * 0.8);
  expect(game.powerCooldown.blast).toBeCloseTo(POWERS.blast.cooldown * 0.8);
});

test('selling and starting early pay more', () => {
  const sale = (resale: number) => {
    const game = having({ resale });
    return game.sellValue(game.build('arrow', 2, 2)!.id);
  };
  expect([0, 1, 2].map(sale)).toEqual([35, 40, 45]);
  const bonus = (early: number) => {
    const game = having({ early });
    game.phase = 'countdown';
    game.countdown = 10;
    return game.earlyBonus();
  };
  expect([0, 1, 2].map(bonus)).toEqual([20, 30, 40]);
});

test('towers from the pantry can only be built once bought', () => {
  for (const kind of ['mill', 'coffee'] as const) {
    const without = having({});
    without.gold = 1000;
    expect(without.build(kind, 2, 2)).toBeNull();
    expect(without.gold).toBe(1000);
    const bought = having({ [kind]: 1 });
    bought.gold = 1000;
    expect(bought.build(kind, 2, 2)).not.toBeNull();
  }
});

test('a game keeps what it started with', () => {
  const stock = { ...EMPTY_STOCK, mill: 1 };
  const game = new Game(1, { stock });
  stock.mill = 0;
  game.gold = 1000;
  expect(game.build('mill', 2, 2)).not.toBeNull();
});

test('stars: winning, 15 bites left, and the house rule', () => {
  expect(having({}).stars()).toEqual([]);
  expect(win(having({})).stars()).toEqual(['saved', 'tidy', 'rule']);
  const fifteen = having({});
  fifteen.lives = 15;
  expect(win(fifteen).stars()).toContain('tidy');
  const fourteen = having({});
  fourteen.lives = 14;
  expect(win(fourteen).stars()).toEqual(['saved', 'rule']);
});

test('in the kitchen the house rule breaks with an ice cube tray, even a sold one', () => {
  const game = having({});
  game.gold = 1000;
  game.build('arrow', 2, 3);
  expect(game.ruleKept).toBe(true);
  game.sell(game.build('frost', 2, 4)!.id);
  expect(game.ruleKept).toBe(false);
  expect(win(game).stars()).toEqual(['saved', 'tidy']);
});

test('at the picnic it breaks with a power, not with ice', () => {
  const game = having({}, 'picnic');
  game.gold = 1000;
  expect(game.build('frost', 3, 4)).not.toBeNull();
  expect(game.ruleKept).toBe(true);
  game.cleared = 3;
  game.startWave();
  expect(game.usePower('freeze', { x: 5, y: 5 })).toBe(true);
  expect(game.ruleKept).toBe(false);
});

test('in the fridge it breaks with the 13th tower standing at once', () => {
  const game = having({}, 'fridge');
  game.gold = 10_000;
  const free: [number, number][] = [];
  for (let x = 0; x < 20; x++) for (let y = 0; y < 12; y++) if (game.track.canBuild('arrow', x, y)) free.push([x, y]);
  for (const [x, y] of free.slice(0, 12)) game.build('arrow', x, y);
  game.sell(game.towers[0].id);
  game.build('arrow', ...free[12]);
  expect(game.towers).toHaveLength(12);
  expect(game.ruleKept).toBe(true);
  game.build('arrow', ...free[13]);
  expect(game.ruleKept).toBe(false);
});
