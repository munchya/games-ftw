import { PerspectiveCamera, Scene, Sprite } from 'three';
import { expect, test } from 'vitest';
import type { GameEvent } from '../src/sim/game';
import { Effects, MAX_PARTICLES } from '../src/view/effects';

const at = { x: 3, y: 3 };
const kill: GameEvent = { type: 'killed', at, enemy: 'normal', amount: 6 };
const bossLeak: GameEvent = { type: 'leaked', cost: 5 };

function setup(calm = false) {
  const scene = new Scene();
  return { scene, effects: new Effects(scene, new PerspectiveCamera(), { calm, label: () => new Sprite() }) };
}

test('never keeps more than 300 particles', () => {
  const { effects } = setup();
  effects.add(Array(200).fill(kill));
  expect(MAX_PARTICLES).toBe(300);
  expect(effects.liveParticles).toBeGreaterThan(0);
  expect(effects.liveParticles).toBeLessThanOrEqual(300);
});

test('everything it adds goes away again', () => {
  const { scene, effects } = setup();
  const before = scene.children.length;
  effects.add([
    kill,
    { type: 'shot', kind: 'arrow', from: at, to: { x: 4, y: 3 } },
    { type: 'shot', kind: 'cannon', from: at, to: { x: 4, y: 3 } },
    { type: 'shot', kind: 'frost', from: at, to: { x: 4, y: 3 } },
    { type: 'shot', kind: 'sniper', from: at, to: { x: 4, y: 3 } },
  ]);
  expect(scene.children.length).toBeGreaterThan(before);
  for (let i = 0; i < 200; i++) effects.update(1 / 60);
  expect(scene.children.length).toBe(before);
  expect(effects.liveParticles).toBe(0);
});

test('a boss leak shakes the scene and it settles exactly', () => {
  const { scene, effects } = setup();
  effects.add([bossLeak]);
  effects.update(1 / 60);
  expect(scene.position.length()).toBeGreaterThan(0);
  for (let i = 0; i < 120; i++) effects.update(1 / 60);
  expect(scene.position.length()).toBe(0);
});

test('nothing shakes when reduced motion is asked for', () => {
  const { scene, effects } = setup(true);
  effects.add([bossLeak]);
  effects.update(1 / 60);
  expect(scene.position.length()).toBe(0);
});

test('a leak throws crumbs off the cake', () => {
  const { effects } = setup();
  effects.add([{ type: 'leaked', cost: 1 }]);
  expect(effects.liveParticles).toBeGreaterThan(0);
});
