import { expect, test } from 'vitest';
import { MAP_IDS } from '../src/data/maps';
import { Game, type Saved } from '../src/sim/game';
import { loadGame, storeGame } from '../src/ui/save';
import { run, runUntil } from './helpers';

function memory(initial: string | null = null) {
  const box = { value: initial };
  const store = () => ({
    getItem: () => box.value,
    setItem: (_key: string, next: string) => void (box.value = next),
    removeItem: () => void (box.value = null),
  });
  return { box, store };
}

const broken = (): never => {
  throw new Error('blocked');
};

/** A game with two towers, just after its first wave. */
function played(map: 'kitchen' | 'picnic' | 'fridge' = 'kitchen'): Game {
  const game = new Game(77, { map, difficulty: 'easy' });
  const spots: [number, number][] = map === 'fridge' ? [[4, 2], [4, 4]] : map === 'picnic' ? [[3, 3], [3, 9]] : [[2, 2], [2, 9]];
  for (const [x, y] of spots) game.build('arrow', x, y);
  game.startWave();
  runUntil(game, () => game.phase === 'countdown');
  return game;
}

test.each(MAP_IDS)('a game on %s goes through the store and carries on just the same', map => {
  const game = played(map);
  const { store } = memory();
  storeGame(store, game.save());
  const again = Game.restore(loadGame(store)!);
  expect(again.save()).toEqual(game.save());
  for (const g of [game, again]) {
    g.startWave();
    run(g, 12);
  }
  expect(again.entrances).toEqual(game.entrances);
  expect(again.enemies.map(e => [e.kind, e.route, e.distance])).toEqual(game.enemies.map(e => [e.kind, e.route, e.distance]));
  expect([again.gold, again.lives]).toEqual([game.gold, game.lives]);
});

test('there is nothing to save before the first wave, during one or after the end', () => {
  const game = new Game();
  expect(game.save()).toBeNull();
  game.startWave();
  expect(game.save()).toBeNull();
  game.phase = 'lost';
  expect(game.save()).toBeNull();
});

test('storing null deletes the save', () => {
  const { box, store } = memory();
  storeGame(store, played().save());
  expect(box.value).not.toBeNull();
  storeGame(store, null);
  expect(loadGame(store)).toBeNull();
});

const good = played().save()!;
const tower = good.towers[0];
const bad: [string, unknown][] = [
  ['another version', { ...good, version: 3 }],
  ['an unknown map', { ...good, map: 'attic' }],
  ['no cake left', { ...good, lives: 0 }],
  ['too much cake', { ...good, lives: 99 }],
  ['a tower on the trail', { ...good, towers: [{ ...tower, x: 0, y: 1 }] }],
  ['two towers on one tile', { ...good, towers: [tower, tower] }],
  ['an unknown tower', { ...good, towers: [{ ...tower, kind: 'laser' }] }],
  ['a level that does not exist', { ...good, towers: [{ ...tower, level: 3 }] }],
  ['gold that is not a number', { ...good, gold: 'lots' }],
  ['no cooldowns', { ...good, powerCooldown: undefined } satisfies Partial<Record<keyof Saved, unknown>>],
  ['a tower that was never bought', { ...good, towers: [{ ...tower, kind: 'mill' }] }],
  ['more of an item than there is', { ...good, stock: { ...good.stock, jar: 9 } }],
  ['no stock', { ...good, stock: undefined }],
  ['an unknown recipe', { ...good, recipes: ['soup'] }],
  ['garbled seen recipes', { ...good, seen: ['soup'] }],
  ['nothing on offer', { ...good, offer: [] }],
  ['something else', 7],
];

test.each(bad)('ignores a save with %s', (_name, value) => {
  expect(loadGame(memory(JSON.stringify(value)).store)).toBeNull();
});

test('a save from before the pantry carries on, without the house rule', () => {
  const { stock: _s, ruleKept: _r, recipes: _c, offer: _o, seen: _n, ...old } = good;
  const loaded = loadGame(memory(JSON.stringify({ ...old, version: 1 })).store)!;
  expect(loaded).toMatchObject({ version: 2, gold: good.gold, towers: good.towers, recipes: [], offer: null, ruleKept: false });
  const game = Game.restore(loaded);
  expect(game.startWave()).toBe(true);
});

test('ignores garbage and survives blocked storage', () => {
  expect(loadGame(memory('{oops').store)).toBeNull();
  expect(loadGame(broken)).toBeNull();
  expect(() => storeGame(broken, good)).not.toThrow();
  expect(() => storeGame(broken, null)).not.toThrow();
});
