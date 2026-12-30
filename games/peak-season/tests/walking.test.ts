import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BONE_NUMBERS, writeBones } from '../src/people/bones';
import { STOOL, STRIDE, walk } from '../src/people/walking';
import { everyone } from './people';

/** The ball of a foot, which touches the ground longest. */
const ball = (doing: 'walking' | 'running', meters: number, i: number) => {
  const { at, turn } = walk(doing, 0, meters, 0.3).feet[i];
  return new THREE.Vector3(0, 0, 0.12).applyQuaternion(turn).add(at);
};
const steps = (doing: 'walking' | 'running') => Array.from({ length: 100 }, (_, i) => (i / 100) * STRIDE[doing]);

describe('people in the village', () => {
  it.each(['walking', 'running'] as const)('do not slide while %s: the foot on the ground stays where it is', doing => {
    for (const i of [0, 1]) {
      let down = 0;
      let start: number | null = null;
      for (const meters of [...steps(doing), ...steps(doing).map(m => m + STRIDE[doing])]) {
        const p = ball(doing, meters, i);
        if (p.y > 0.012) {
          start = null;
          continue;
        }
        down++;
        start ??= p.z + meters;
        expect(Math.abs(p.z + meters - start)).toBeLessThan(0.03);
      }
      expect(down).toBeGreaterThan(doing === 'walking' ? 80 : 40);
    }
  });

  it('always have a foot on the ground when they walk, and none now and then when they run', () => {
    const lowest = (doing: 'walking' | 'running') => steps(doing).map(m => Math.min(ball(doing, m, 0).y, ball(doing, m, 1).y));
    expect(Math.max(...lowest('walking'))).toBeLessThan(0.03);
    expect(Math.max(...lowest('running'))).toBeGreaterThan(0.03);
  });

  it('swing their arms against their legs', () => {
    for (const meters of steps('walking')) {
      const j = walk('walking', 0, meters, 0.3);
      const legs = j.feet[1].at.z - j.feet[0].at.z;
      const arms = j.hands[1].z - j.hands[0].z;
      if (Math.abs(legs) > 0.3) expect(Math.sign(arms)).toBe(-Math.sign(legs));
    }
  });

  it('do not jump from one step to the next', () => {
    for (const doing of ['walking', 'running'] as const) {
      const all = [...steps(doing), STRIDE[doing]].map(m => walk(doing, 0, m, 0.7));
      all.slice(1).forEach((j, k) => [...j.hands, ...j.knees, ...j.elbows, j.head, j.hip].forEach((p, i) => expect(p.distanceTo([...all[k].hands, ...all[k].knees, ...all[k].elbows, all[k].head, all[k].hip][i])).toBeLessThan(0.12)));
    }
  });

  it('sit on the stool, not in it', () => {
    const j = walk('sitting', 3, 0, 0.5);
    // Their bones end a hand above what they sit with.
    expect(j.sockets[0].y - 0.1).toBeCloseTo(STOOL, 1);
    for (const foot of j.feet) expect(foot.at.y).toBeCloseTo(0, 2);
  });

  it('keep the length of their arms and legs', () => {
    for (const doing of ['walking', 'running', 'skating', 'sitting', 'standing'] as const) {
      for (let k = 0; k < 40; k++) {
        const j = walk(doing, k * 0.37, k * 0.21, (k * 0.618) % 1);
        for (const i of [0, 1]) {
          expect(j.shoulders[i].distanceTo(j.elbows[i])).toBeCloseTo(0.3, 1);
          expect(j.elbows[i].distanceTo(j.hands[i])).toBeLessThan(0.32);
          expect(j.sockets[i].distanceTo(j.ankles[i])).toBeLessThan(0.88);
          expect(j.skis[i]).toBe(false);
        }
      }
    }
  });

  it('keep their legs inside their coats', () => {
    for (const body of ['man', 'woman'] as const) for (const [doing, most] of [['standing', 0.03], ['walking', 0.08]] as const) {
      const [coat, legs] = (['coat', 'winterTrousers'] as const).map(garment => everyone.shape(body, garment, 'near').attributes);
      let [out, all] = [0, 0];
      for (const meters of [0, 0.3, 0.6, 0.9]) {
        const bones = new Float32Array(BONE_NUMBERS);
        writeBones(walk(doing, 4, meters, 0.3), everyone.rest(body), bones, 0);
        const moved = ({ position, skinIndex, skinWeight }: typeof coat, i: number) => {
          const p = new THREE.Vector3();
          for (let k = 0; k < 4; k++) {
            const [o, w] = [skinIndex.getComponent(i, k) * 12, skinWeight.getComponent(i, k)];
            const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
            p.x += w * (bones[o] * x + bones[o + 1] * y + bones[o + 2] * z + bones[o + 3]);
            p.y += w * (bones[o + 4] * x + bones[o + 5] * y + bones[o + 6] * z + bones[o + 7]);
            p.z += w * (bones[o + 8] * x + bones[o + 9] * y + bones[o + 10] * z + bones[o + 11]);
          }
          return p;
        };
        // The front of the skirt against the front of the thighs at the same place.
        const skirt = Array.from({ length: coat.position.count }, (_, i) => i).filter(i => coat.position.getY(i) < -0.14).map(i => moved(coat, i));
        for (let i = 0; i < legs.position.count; i++) {
          if (legs.position.getY(i) > -0.16 || legs.position.getY(i) < -0.4 || legs.normal.getZ(i) < 0.6) continue;
          const p = moved(legs, i);
          const cloth = skirt.filter(c => Math.hypot(c.x - p.x, c.y - p.y) < 0.05 && Math.abs(c.z - p.z) < 0.12);
          if (!cloth.length) continue;
          all++;
          if (Math.max(...cloth.map(c => c.z)) < p.z - 0.004) out++;
        }
      }
      expect(all).toBeGreaterThan(30);
      expect(out / all).toBeLessThan(most);
    }
  });
});
