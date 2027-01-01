import * as THREE from 'three';
import { afterEach, expect, test, vi } from 'vitest';
import { everyone } from './people';

vi.mock('../src/people/bodies', async load => ({ ...(await load<object>()), bodies: () => everyone }));
const { People } = await import('../src/view/people');
const { everyNth, sight } = await import('../src/view/sight');
const walking = await import('../src/people/walking');
const { made } = await import('./helpers');

const flat = made(() => 0);
const camera = new THREE.PerspectiveCamera(38, 1.6, 0.2, 400);
/** Looks down at a spot in the village, in meters. */
const over = (x: number, z: number, away: number, all = false) => {
  camera.position.set(x / 100, away * 0.75, z / 100 + away * 0.66);
  camera.lookAt(x / 100, 0, z / 100);
  sight.look(camera, all);
};
const pose = (x: number, z: number) => ({ x, z, face: 0, doing: 'walking' as const, meeting: null, inside: false });
const drawn = (people: InstanceType<typeof People>) => {
  let count = 0;
  people.group.traverse(o => {
    if (o instanceof THREE.Mesh && o.geometry instanceof THREE.InstancedBufferGeometry && o.visible) count += o.geometry.instanceCount;
  });
  return count;
};
const picture = (people: InstanceType<typeof People>, time: number, spots: [number, number][]) => {
  people.begin();
  spots.forEach(([x, z], i) => people.add(flat, pose(x + time * 3, z), { luck: 0.1 + i * 0.07, child: false }, time, 1.2));
  people.end();
};
afterEach(() => vi.restoreAllMocks());

test('only people in the picture are worked out, but all of them for new shadows', () => {
  const people = new People(20);
  const spots: [number, number][] = [[1000, 1000], [1020, 1010], [4000, 4000], [1000, 4500]];
  over(1000, 1000, 8);
  picture(people, 0, spots);
  expect(drawn(people)).toBe(2);
  over(1000, 1000, 8, true);
  picture(people, 0.02, spots);
  expect(drawn(people)).toBe(4);
  over(4000, 4000, 8);
  picture(people, 0.04, spots);
  expect(drawn(people)).toBe(1);
});

test('people far away move in every few pictures, and nobody misses one', () => {
  expect([20, 169, 200, 500].map(everyNth)).toEqual([1, 1, 2, 4]);
  const walk = vi.spyOn(walking, 'walk');
  const spots = Array.from({ length: 12 }, (_, i): [number, number] => [1000 + i * 5, 1000]);
  const count = (away: number) => {
    const people = new People(20);
    over(1000, 1000, away);
    picture(people, 0, spots);
    walk.mockClear();
    for (let i = 1; i <= 8; i++) {
      picture(people, i / 60, spots);
      expect(drawn(people)).toBe(12);
    }
    return walk.mock.calls.length;
  };
  expect(count(4)).toBe(96);
  expect(count(20)).toBe(48);
  expect(count(45)).toBe(24);
});

test('only houses in the picture are drawn, with their own colors, and all of them for new shadows', async () => {
  const { TownView } = await import('../src/view/town');
  const { Resort } = await import('../src/sim/resort');
  const { real } = await import('./helpers');
  const { mountain, terrain, land } = real('arosa');
  const town = new TownView(terrain, land);
  town.sync(new Resort(terrain, mountain.village, 1, 'bluebird', { mountain, land }));
  const [walls] = town.group.children as THREE.InstancedMesh[];
  /** The color of each house, by where it stands. */
  const colors = () => new Map(Array.from({ length: walls.count }, (_, i) => {
    const [matrix, color] = [new THREE.Matrix4(), new THREE.Color()];
    walls.getMatrixAt(i, matrix);
    walls.getColorAt(i, color);
    return [[matrix.elements[12], matrix.elements[14]].join(), color.getHex()] as const;
  }));
  const all = colors();
  const { x, z } = mountain.village;
  const y = terrain.height(x, z) / 100;
  const look = (shadows: boolean) => {
    camera.position.set(x / 100, y + 4, z / 100 + 3);
    camera.lookAt(x / 100, y, z / 100);
    sight.look(camera, shadows);
    town.cull();
  };
  look(false);
  const few = colors();
  expect(few.size).toBeGreaterThan(0);
  expect(few.size).toBeLessThan(all.size / 2);
  for (const [at, color] of few) expect(color).toBe(all.get(at));
  look(true);
  expect(colors()).toEqual(all);
});
