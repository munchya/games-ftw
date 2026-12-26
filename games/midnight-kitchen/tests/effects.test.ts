import { Mesh, PerspectiveCamera, Scene, Sprite } from 'three';
import { expect, test } from 'vitest';
import type { GameEvent } from '../src/sim/game';
import { Effects } from '../src/view/effects';

const at = { x: 3, y: 3 };
const kill: GameEvent = { type: 'killed', at, enemy: 'normal', amount: 6 };
const bossLeak: GameEvent = { type: 'leaked', cost: 5 };

function setup(calm = false) {
  const scene = new Scene();
  return { scene, effects: new Effects(scene, new PerspectiveCamera(), { calm, label: () => new Sprite() }) };
}

test('a huge fight does not pile up particles without end', () => {
  const { effects } = setup();
  effects.add(Array(200).fill(kill));
  const many = effects.liveParticles;
  effects.add(Array(2000).fill(kill));
  expect(many).toBeGreaterThan(0);
  expect(effects.liveParticles).toBeLessThanOrEqual(2200);
});

test('everything it adds goes away again', () => {
  const { scene, effects } = setup();
  const before = scene.children.length;
  effects.add([
    kill,
    { type: 'shot', kind: 'arrow', level: 2, from: at, to: { x: 4, y: 3 } },
    { type: 'shot', kind: 'cannon', level: 2, from: at, to: { x: 4, y: 3 } },
    { type: 'shot', kind: 'frost', level: 2, from: at, to: { x: 4, y: 3 } },
    { type: 'shot', kind: 'sniper', level: 2, from: at, to: { x: 4, y: 3 } },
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

test('powers clean up after themselves', () => {
  const { scene, effects } = setup();
  const before = scene.children.length;
  effects.add([{ type: 'power', power: 'freeze', at }, { type: 'power', power: 'blast', at }, { type: 'power', power: 'rush', towers: [at] }]);
  expect(scene.children.length).toBeGreaterThan(before);
  for (let i = 0; i < 300; i++) effects.update(1 / 60);
  expect(scene.children.length).toBe(before);
  expect(effects.liveParticles).toBe(0);
});

test('restarting drops shots that were still in the air', () => {
  const { scene, effects } = setup();
  const before = scene.children.length;
  effects.add([{ type: 'shot', kind: 'cannon', level: 0, from: at, to: { x: 5, y: 3 } }]);
  effects.update(1 / 60);
  effects.clear();
  expect(scene.children.length).toBe(before);
  expect(effects.liveParticles).toBe(0);
});

/** A single bad number spreads over the whole screen through the glow. */
test('nothing it draws holds a number that is not finite', () => {
  const { scene, effects } = setup();
  const shots = (['arrow', 'cannon', 'frost', 'sniper'] as const).map((kind): GameEvent => ({ type: 'shot', kind, level: 2, from: at, to: { x: 5, y: 3 } }));
  effects.add([kill, ...shots, { type: 'upgraded', kind: 'frost', at }, { type: 'power', power: 'freeze', at }, { type: 'power', power: 'blast', at }, { type: 'power', power: 'rush', towers: [at] }]);
  const seen = new Set<string>();
  for (let i = 0; i < 60; i++) {
    effects.update(1 / 60);
    scene.traverse(object => {
      expect(object.matrix.elements.every(Number.isFinite)).toBe(true);
      if (!(object instanceof Mesh) || seen.has(object.geometry.uuid)) return;
      seen.add(object.geometry.uuid);
      for (const name in object.geometry.attributes) {
        expect([...object.geometry.attributes[name].array].every(Number.isFinite), name).toBe(true);
      }
    });
    scene.updateMatrixWorld();
  }
  expect(seen.size).toBeGreaterThan(8);
});
