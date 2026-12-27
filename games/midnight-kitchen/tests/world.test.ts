import { Scene } from 'three';
import { expect, test } from 'vitest';
import { Game } from '../src/sim/game';
import { type Selection, World } from '../src/view/world';
import { place } from './helpers';

const nothing: Selection = { tile: null, preview: null, build: null, power: null, aim: null };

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
  place(game, 'armored', 9);
  world.sync(game, nothing, 0);
  expect(models()[0].position.x).toBeCloseTo(6);
  expect(models()[0].position.z).toBeCloseTo(3);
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
  const { id } = game.build('arrow', 2, 2)!;
  game.phase = 'wave';
  place(game, 'boss', 3);
  game.step();
  game.upgrade(id);
  world.sync(game, nothing, 0);
  const gun = models().find(m => m.getObjectByName('head'))!.getObjectByName('gun')!;
  expect(gun.scale.y).toBeGreaterThanOrEqual(0.75);
  expect(Math.abs(gun.position.z)).toBeLessThan(0.3);
});

test('a bug climbs out of the goo at the start of its trail', () => {
  const { world, game, models } = setup();
  const enemy = place(game, 'normal', 0);
  world.sync(game, nothing, 0);
  const model = models()[0];
  const small = model.scale.x;
  const low = model.position.y;
  enemy.distance = 6;
  world.sync(game, nothing, 0.1);
  expect(small).toBeLessThan(0.6);
  expect(model.scale.x).toBe(1);
  expect(model.position.y).toBeGreaterThan(low + 0.2);
});

test('a killed bug tumbles for a moment, one that leaks is gone at once', () => {
  const { world, game, models } = setup();
  const killed = place(game, 'normal', 5);
  world.sync(game, nothing, 0);
  killed.hp = 0;
  game.enemies.length = 0;
  world.sync(game, nothing, 0.1);
  expect(models()).toHaveLength(1);
  world.sync(game, nothing, 1);
  expect(models()).toHaveLength(0);
});

test('a frozen bug sits in an ice cube until it thaws', () => {
  const { world, game, models } = setup();
  const enemy = place(game, 'fast', 5);
  const cube = () => models()[0].getObjectByName('ice')!.visible;
  world.sync(game, nothing, 0);
  expect(cube()).toBe(false);
  enemy.frozenLeft = 2;
  world.sync(game, nothing, 0.1);
  expect(cube()).toBe(true);
  enemy.frozenLeft = 0;
  world.sync(game, nothing, 0.2);
  expect(cube()).toBe(false);
});

test('a tower turns to a bug before it fires', () => {
  const { world, game, models } = setup();
  game.build('sniper', 2, 2);
  place(game, 'normal', 3);
  for (let i = 0; i <= 60; i++) world.sync(game, nothing, i / 60);
  // The bug is straight up the map, which is -z.
  const { y } = models().find(m => m.getObjectByName('head'))!.getObjectByName('head')!.rotation;
  expect(Math.abs(y)).toBeCloseTo(Math.PI, 1);
});

test('a tower chosen from the bar shows on the tile under the pointer, only where it can go', () => {
  const { world, game, models } = setup();
  const at = (x: number, y: number): Selection => ({ ...nothing, build: 'frost', aim: { x, y } });
  const shown = () => models().filter(m => m.visible);
  world.sync(game, at(2.3, 1.8), 0);
  expect(shown()).toHaveLength(1);
  expect([shown()[0].position.x, shown()[0].position.z]).toEqual([2, 2]);
  // On the trail, on the stove where ice melts, off the grid, and on another tower.
  game.build('arrow', 8, 8);
  world.sync(game, nothing, 0.1);
  const standing = shown().length;
  for (const [x, y] of [[2, 1], [15, 4], [-4, 3], [8, 8]]) {
    world.sync(game, at(x, y), 0.2);
    expect(shown()).toHaveLength(standing);
  }
  world.sync(game, nothing, 0.3);
  expect(models()).toHaveLength(standing);
});
