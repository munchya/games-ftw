import { expect, test } from 'vitest';
import { POWERS } from '../src/data/powers';
import { RECIPE_IDS, RECIPES, type RecipeId } from '../src/data/recipes';
import { TOWERS } from '../src/data/towers';
import { Game } from '../src/sim/game';
import { place, run, runUntil, volley } from './helpers';

const dropPending = (game: Game) => void ((game as unknown as { pending: unknown[] }).pending = []);

/** Clears the next wave without a fight. */
function clear(game: Game): void {
  if (game.offer) game.pick(game.offer[0]);
  game.startWave();
  dropPending(game);
  game.enemies.length = 0;
  game.step();
}

function clearedTo(wave: number, game = new Game(5)): Game {
  while (game.cleared < wave) {
    if (game.phase === 'won') game.goOn();
    clear(game);
  }
  return game;
}

/** In a wave with only what the test puts there, with these recipes picked. */
function cooking(...recipes: RecipeId[]): Game {
  const game = new Game(1);
  game.startWave();
  dropPending(game);
  game.gold = 10_000;
  game.recipes.push(...recipes);
  return game;
}

test('recipes are offered after every fifth wave, three different ones', () => {
  const game = new Game(5);
  game.gold = 1000;
  // Without towers there would soon be too few recipes of use.
  (['arrow', 'cannon', 'frost', 'sniper'] as const).forEach((kind, i) => game.build(kind, 2 + i, 2));
  const offered: number[] = [];
  while (game.cleared < 25) {
    if (game.phase === 'won') {
      expect(game.offer).toBeNull();
      game.goOn();
      expect(new Set(game.offer).size).toBe(3);
      offered.push(game.cleared);
    }
    clear(game);
    if (game.offer) offered.push(game.cleared);
  }
  expect(offered).toEqual([5, 10, 15, 20, 25]);
});

test('the countdown stands still until one of the offered is picked', () => {
  const game = clearedTo(5);
  const { countdown } = game;
  run(game, 20);
  expect(game.phase).toBe('countdown');
  expect(game.countdown).toBe(countdown);
  expect(game.startWave()).toBe(false);
  const other = RECIPE_IDS.find(id => !game.offer!.includes(id))!;
  expect(game.pick(other)).toBe(false);
  const [first] = game.offer!;
  expect(game.pick(first)).toBe(true);
  expect(game.recipes).toEqual([first]);
  expect(game.pick(first)).toBe(false);
  run(game, 1);
  expect(game.countdown).toBeLessThan(countdown);
});

test('a restored game offers the same, whatever was sold before', () => {
  const game = clearedTo(5);
  const again = Game.restore(game.save()!);
  expect(again.offer).toEqual(game.offer);
  again.pick(again.offer![1]);
  expect(Game.restore(again.save()!).recipes).toEqual(again.recipes);
});

test('only what is of use is offered', () => {
  for (let seed = 1; seed < 40; seed++) {
    const offer = clearedTo(5, new Game(seed)).offer!;
    for (const id of offer) {
      expect(RECIPES[id].tower).toBeUndefined();
      expect(['tooth', 'slice']).not.toContain(id);
    }
  }
  const seen = new Set<RecipeId>();
  for (let seed = 1; seed < 40; seed++) {
    const game = new Game(seed);
    game.build('cannon', 2, 2);
    game.lives = 10;
    clearedTo(5, game).offer!.forEach(id => seen.add(id));
  }
  expect(seen).toContain('butter');
  expect(seen).toContain('slice');
  expect(seen).not.toContain('split');
});

test('a picked recipe never comes back, and one passed over only when nothing new is left', () => {
  for (let seed = 1; seed < 30; seed++) {
    const game = new Game(seed);
    for (const [i, kind] of (['arrow', 'cannon', 'frost'] as const).entries()) {
      game.gold = 1000;
      game.build(kind, 2 + i, 2);
    }
    const before = new Set<RecipeId>();
    for (const wave of [5, 10]) {
      clearedTo(wave, game);
      for (const id of game.offer!) expect(before).not.toContain(id);
      game.offer!.forEach(id => before.add(id));
      game.pick(game.offer![0]);
    }
    clearedTo(60, game);
    expect(new Set(game.recipes).size).toBe(game.recipes.length);
  }
});

test('when all are picked, endless goes on without a choice', () => {
  const game = new Game(3);
  game.recipes.push(...RECIPE_IDS);
  clearedTo(5, game);
  expect(game.offer).toBeNull();
  expect(game.startWave()).toBe(true);
});

test('long arms and sharp knives change what towers can do', () => {
  const stats = cooking('arms', 'arms', 'knives').statsOf('arrow', 0, 2, 2);
  expect(stats.range).toBeCloseTo(TOWERS.arrow[0].range * 1.16);
  expect(stats.damage).toBeCloseTo(TOWERS.arrow[0].damage * 1.1);
});

test('another slice gives four bites back, up to 20', () => {
  for (const [before, after] of [[10, 14], [18, 20]]) {
    const game = new Game();
    game.phase = 'countdown';
    game.lives = before;
    game.offer = ['slice'];
    game.pick('slice');
    expect(game.lives).toBe(after);
  }
});

test('tip jar pays 20% more', () => {
  const game = cooking('tips');
  game.gold = 100;
  game.build('arrow', 2, 2);
  // An ant pays 6, and half more before the trails meet.
  place(game, 'normal', 3, 0.1);
  volley(game);
  expect(game.gold).toBe(50 + Math.round(6 * 1.5 * 1.2));
});

test('split toothpicks also hit one bug nearby, a little weaker', () => {
  const game = cooking('split');
  game.build('arrow', 2, 2);
  const first = place(game, 'normal', 3.2, 500);
  const second = place(game, 'normal', 3, 500);
  const third = place(game, 'normal', 2.6, 500);
  volley(game);
  expect(500 - first.hp).toBeCloseTo(6);
  expect(500 - second.hp).toBeGreaterThan(0);
  expect(500 - second.hp).toBeLessThan(6);
  expect(third.hp).toBe(500);
});

test('brittle makes slowed bugs take 20% more', () => {
  const game = cooking('brittle');
  game.build('arrow', 2, 2);
  const bug = place(game, 'normal', 3, 500);
  Object.assign(bug, { slowFactor: 0.5, slowLeft: 5 });
  volley(game);
  expect(500 - bug.hp).toBeCloseTo(7.2);
});

test('burning butter goes on hurting where popcorn landed', () => {
  const lost = (...recipes: RecipeId[]) => {
    const game = cooking(...recipes);
    const { id } = game.build('cannon', 2, 2)!;
    const bug = place(game, 'normal', 3, 500);
    Object.assign(bug, { frozenLeft: 10 });
    volley(game);
    game.sell(id);
    run(game, 4);
    return 500 - bug.hp;
  };
  expect(lost('butter')).toBeGreaterThan(lost());
  expect(lost('butter', 'butter')).toBeGreaterThan(lost('butter'));
});

test('slow burn hurts for three seconds after a chili, and then stops', () => {
  const game = cooking('burn');
  const { id } = game.build('sniper', 2, 2)!;
  const bug = place(game, 'armored', 3, 500);
  Object.assign(bug, { frozenLeft: 20 });
  volley(game);
  game.sell(id);
  const right = bug.hp;
  run(game, 3.5);
  const after = bug.hp;
  expect(after).toBeLessThan(right);
  run(game, 2);
  expect(bug.hp).toBe(after);
});

test('a bug killed by burning pays like any other', () => {
  const game = cooking('burn');
  game.build('sniper', 2, 2);
  game.gold = 0;
  place(game, 'normal', 3, 48);
  runUntil(game, () => game.enemies.length === 0, 3);
  expect(game.gold).toBe(9);
});

test('a bigger kettle and a sweet tooth', () => {
  const game = cooking('kettle', 'tooth');
  game.cleared = 10;
  expect(game.powerRadius('blast')).toBeCloseTo(POWERS.blast.radius * 1.25);
  const bug = place(game, 'normal', 3, 1e6);
  const at = game.placeOf(bug);
  game.usePower('blast', { x: at.x + POWERS.blast.radius * 1.2, y: at.y });
  expect(bug.hp).toBeLessThan(1e6);
  game.usePower('rush');
  expect(game.rushLeft).toBe(POWERS.rush.rush! + 3);
});
