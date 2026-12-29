import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { mark, Solids } from '../src/view/solids';
import { made } from './helpers';

const S = 0.01;
const terrain = made(() => 1000);
const paint = new THREE.MeshBasicMaterial();
/** Sizes and places in meters; `y` is where its lower side is above the ground. */
function block(w: number, h: number, d: number, x: number, y: number, z: number, material: THREE.Material = paint): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w * S, h * S, d * S), material);
  mesh.position.set(x * S, (1000 + y + h / 2) * S, z * S);
  return mesh;
}
const around = (...things: THREE.Object3D[]): Solids => {
  const group = new THREE.Group();
  group.add(...things);
  return new Solids(terrain, () => [group]);
};

describe('solid things', () => {
  it('are where they are drawn, and point to the way out', () => {
    const solids = around(block(4, 3, 0.1, 1000, 0, 1000));
    expect(solids.hit({ x: 1000, z: 997 })).toBeNull();
    expect(solids.hit({ x: 1003, z: 1000 })).toBeNull();
    const hit = solids.hit({ x: 1000, z: 999.8 })!;
    expect(hit.nz).toBeLessThan(-0.9);
    // Even a thin post can't be missed.
    expect(around(block(0.05, 2, 0.05, 1000, 0, 1000)).hit({ x: 1000.1, z: 1000 })).not.toBeNull();
  });

  it('can be jumped over or gone under', () => {
    const [low, high] = [around(block(4, 1, 1, 1000, 0, 1000)), around(block(4, 1, 1, 1000, 3, 1000))];
    expect([low.hit({ x: 1000, z: 1000.45 }), low.hit({ x: 1000, z: 1000.45, y: 1001.2 })].map(Boolean)).toEqual([true, false]);
    expect([high.hit({ x: 1000, z: 1000.45 }), high.hit({ x: 1000, z: 1000.45, y: 1002 })].map(Boolean)).toEqual([false, true]);
  });

  it('are solid inside as well, unless they have no bottom', () => {
    // The base of a lift station on a slope: large, open to nobody, and deeper than the ground.
    const base = around(block(30, 10, 36, 1000, -4, 1000));
    for (const [x, z] of [[1000, 1000], [1006, 990], [987, 1012]]) expect(base.hit({ x, z }), `${x} ${z}`).not.toBeNull();
    expect(base.hit({ x: 1000, z: 1019 })).toBeNull();
    // Under a roof and inside an open ring there is room.
    expect(around(block(30, 1, 36, 1000, 4, 1000)).hit({ x: 1000, z: 1000 })).toBeNull();
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(8 * S, 8 * S, 5 * S, 24, 1, true), paint);
    ring.position.set(1000 * S, 1002 * S, 1000 * S);
    expect(around(ring).hit({ x: 1000, z: 1000 })).toBeNull();
  });

  it('leave out snow, smoke, hidden things and what is marked soft', () => {
    const at = [4, 3, 1, 1000, 0, 1000] as const;
    const smoke = new THREE.MeshBasicMaterial({ depthWrite: false });
    const hidden = block(...at);
    hidden.visible = false;
    expect(around(block(...at, smoke), hidden, mark(block(...at), 'soft')).hit({ x: 1000, z: 1000.4 })).toBeNull();
  });

  it('that move are found where they are now', () => {
    const car = mark(block(2, 1.5, 4, 1000, 0, 1000), 'moving');
    const solids = around(car);
    solids.look({ x: 1000, z: 1000 });
    expect(solids.hit({ x: 1001.2, z: 1000 })!.nx).toBeCloseTo(1);
    car.position.x = 1010 * S;
    solids.look({ x: 1000, z: 1000 });
    expect(solids.hit({ x: 1001.2, z: 1000 })).toBeNull();
    expect(solids.hit({ x: 1010, z: 1000 })).not.toBeNull();
  });
});
