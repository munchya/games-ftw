import { Scene } from 'three';
import { expect, test } from 'vitest';
import { Game } from '../src/sim/game';
import { type Selection, World } from '../src/view/world';
import { place } from './helpers';

const nothing: Selection = { tile: null, preview: null };

function setup() {
  const scene = new Scene();
  const world = new World(scene);
  const game = new Game();
  game.gold = 1000;
  const models = () => {
    const found = scene.getObjectsByProperty('name', 'model');
    return found;
  };
  return { world, game, models };
}

test('models come and go with the game', () => {
  const { world, game, models } = setup();
  game.build('arrow', 0, 0);
  place(game, 'normal', 3);
  place(game, 'swarm', 5);
  world.sync(game, nothing, 0);
  expect(models()).toHaveLength(3);
  game.enemies.length = 0;
  world.sync(game, nothing, 0.1);
  expect(models()).toHaveLength(1);
});

test('an upgraded tower is replaced, not duplicated', () => {
  const { world, game, models } = setup();
  const { id } = game.build('cannon', 0, 0)!;
  world.sync(game, nothing, 0);
  const before = models()[0];
  game.upgrade(id);
  world.sync(game, nothing, 0.1);
  expect(models()).toHaveLength(1);
  expect(models()[0]).not.toBe(before);
});

test('enemies stand where the game says they are', () => {
  const { world, game, models } = setup();
  place(game, 'armored', 7);
  world.sync(game, nothing, 0);
  expect(models()[0].position.x).toBeCloseTo(4);
  expect(models()[0].position.z).toBeCloseTo(4);
});

test('a new game starts with an empty counter', () => {
  const { world, game, models } = setup();
  game.build('arrow', 0, 0);
  place(game, 'boss', 3);
  world.sync(game, nothing, 0);
  world.sync(new Game(), nothing, 0.1);
  expect(models()).toHaveLength(0);
});

test('upgrading right after a shot does not squash the tower', () => {
  const { world, game, models } = setup();
  const { id } = game.build('arrow', 2, 3)!;
  game.phase = 'wave';
  place(game, 'boss', 3);
  game.step();
  game.upgrade(id);
  world.sync(game, nothing, 0);
  const tower = models().find(m => m.getObjectByName('head'))!;
  expect(tower.getObjectByName('head')!.scale.z).toBeGreaterThanOrEqual(0.77);
});
