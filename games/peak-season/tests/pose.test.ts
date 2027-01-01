import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ALL_BONES, writeBones } from '../src/people/bones';
import { apartFrom, solve, type Stance } from '../src/people/pose';
import { everyone } from './people';

const SKIS = { gear: 'skis', low: 0.16, lean: 0 } as const;
const BOARD = { gear: 'board', low: 0.2, lean: 0 } as const;
const fallen = { set: 1, at: new THREE.Vector3(0.6, 0.5, 0.9), turn: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 1.4) };
const POSES: Record<string, Stance> = {
  skiing: SKIS, tuck: { ...SKIS, low: 1 }, right: { ...SKIS, lean: 0.8 }, left: { ...SKIS, lean: -0.8 }, wedge: { ...SKIS, wedge: 1 }, air: { ...SKIS, air: 1 }, grab: { ...SKIS, air: 1, grab: 1 },
  chair: { ...SKIS, sit: 1 }, podium: { ...SKIS, cheer: 1, time: 0.4 }, start: { ...SKIS, poling: 1, stroke: 1, push: { phase: 0.9, count: 2, wind: 0, tips: 0.1 } }, crouch: { ...SKIS, poling: 1, push: { phase: 2, count: 0, wind: 1, tips: 0.5 } },
  falling: { ...SKIS, flail: 1, fall: 0.4, legs: fallen }, board: BOARD, toes: { ...BOARD, lean: 0.7 }, boardAir: { ...BOARD, air: 1, grab: 1 }, boardChair: { ...BOARD, sit: 1 }, boardFall: { ...BOARD, flail: 1, legs: fallen },
};
const each = Object.entries(POSES);
const rest = everyone.rest('man');
/** The bones of someone in this pose. */
function bones(stance: Stance): THREE.Matrix4[] {
  const numbers = new Float32Array(ALL_BONES.length * 12);
  writeBones(solve(stance), rest, numbers, 0);
  return ALL_BONES.map((_, i) => {
    const m = [...numbers.subarray(i * 12, i * 12 + 12)] as [number, number, number, number, number, number, number, number, number, number, number, number];
    return new THREE.Matrix4().set(...m, 0, 0, 0, 1);
  });
}

describe('Poses', () => {
  it.each(each)('keep arms and legs as long as they are: %s', (_, stance) => {
    const j = solve(stance);
    for (const i of [0, 1]) {
      expect(j.sockets[i].distanceTo(j.knees[i])).toBeCloseTo(0.45, 1.7);
      expect(j.knees[i].distanceTo(j.ankles[i])).toBeCloseTo(0.32, 1.7);
      expect(j.shoulders[i].distanceTo(j.elbows[i])).toBeCloseTo(0.3, 1.7);
      expect(j.elbows[i].distanceTo(j.hands[i])).toBeCloseTo(0.29, 1.7);
    }
  });

  it.each(each)('never turn a bone inside out: %s', (_, stance) => {
    bones(stance).slice(0, 15).forEach((m, i) => expect(m.determinant(), ALL_BONES[i]).toBeGreaterThan(0.3));
  });

  it.each(each)('hold each fist where the grip is: %s', (_, stance) => {
    const all = bones(stance);
    const { hands } = solve(stance);
    for (const [i, side] of ['R', 'L'].entries()) {
      const fist = rest[`palm${side}`].clone().applyMatrix4(all[ALL_BONES.indexOf(`hand${side}`)]);
      expect(fist.distanceTo(hands[i])).toBeLessThan(0.02);
      const pole = new THREE.Vector3().applyMatrix4(all[ALL_BONES.indexOf(`pole${side}`)]);
      if (solve(stance).grips[i]) expect(pole.distanceTo(hands[i])).toBeLessThan(0.02);
    }
  });

  it('puts away what somebody does not have', () => {
    const size = (stance: Stance, name: string) => bones(stance)[ALL_BONES.indexOf(name)].determinant();
    expect(size(POSES.skiing, 'skiL')).toBeGreaterThan(0.5);
    expect(size(POSES.skiing, 'board')).toBe(0);
    expect(size(POSES.board, 'board')).toBeGreaterThan(0.5);
    expect(size(POSES.board, 'skiL')).toBe(0);
    expect(size(POSES.board, 'poleL')).toBe(0);
    expect(size(POSES.podium, 'skiL')).toBe(0);
    expect(size({ ...SKIS, lost: [true, false] }, 'skiR')).toBe(0);
    expect(size({ ...SKIS, lost: [true, false] }, 'skiL')).toBeGreaterThan(0.5);
  });

  describe('on the snow', () => {
    /** The angle between a ski and the snow, and how far its lower edge is above it, for a hill that rises toward the left by `bank`. */
    const lies = (stance: Stance) => {
      const { bank = 0 } = stance;
      return solve(stance).feet.map(({ at, turn }) => {
        const across = new THREE.Vector3(1, 0, 0).applyQuaternion(turn);
        const edges = [-0.034, 0.034].map(x => new THREE.Vector3(x, 0, 0).applyQuaternion(turn).add(at)).map(p => p.y - bank * p.x);
        return { angle: Math.atan2(across.y, Math.hypot(across.x, across.z)) - Math.atan(bank), low: Math.min(...edges) };
      });
    };
    const turning = (lean: number, bank: number): Stance => ({ ...SKIS, lean, bank, carve: { lean, hips: Math.sin(lean) * 0.5, feet: Math.sin(lean) * 0.28, upright: lean * 0.36, counter: 0, flex: 1, cut: 1, plant: null } });
    it.each([-0.25, -0.1, 0, 0.1, 0.25])('stands on its edges just as much to both sides, on a hill that rises %f to the left', bank => {
      for (const lean of [0.5, 0.9]) {
        const [right, left] = [lies(turning(lean, bank)), lies(turning(-lean, bank))];
        for (const i of [0, 1]) {
          expect(right[i].angle).toBeGreaterThan(lean * 0.95);
          expect(Math.abs(right[i].angle + left[i].angle)).toBeLessThan(0.06);
        }
      }
    });
    it.each([-0.25, 0, 0.25])('cuts into the snow with the lower edge of both skis: %f', bank => {
      for (const lean of [-1, -0.6, -0.2, 0, 0.2, 0.6, 1]) {
        for (const { low } of lies(turning(lean, bank))) {
          expect(low).toBeLessThan(0.01);
          expect(low).toBeGreaterThan(-0.022);
        }
      }
    });
    it.each([-0.2, 0, 0.2])('cuts into the snow with the lower edge of a board: %f', bank => {
      for (const lean of [-1, -0.6, -0.2, 0.2, 0.6, 1]) {
        const { at, turn } = solve({ ...turning(lean, bank), gear: 'board', low: 0.36 }).board!;
        const low = Math.min(...[-0.126, 0.126].map(x => new THREE.Vector3(x, 0, 0).applyQuaternion(turn).add(at)).map(p => p.y - bank * p.x));
        expect(low, `${lean}`).toBeLessThan(0.015);
        expect(low, `${lean}`).toBeGreaterThan(-0.045);
      }
    });
    it('stands on the inside edges in a wedge', () => {
      const [right, left] = lies({ ...SKIS, wedge: 1 });
      expect(right.angle).toBeLessThan(-0.1);
      expect(left.angle).toBeGreaterThan(0.1);
    });
  });

  it('have no broken numbers, however extreme', () => {
    for (const lean of [-1.5, 0, 1.5]) {
      for (const low of [0, 1]) {
        for (const pose of Object.values(POSES)) expect(bones({ ...pose, lean, low }).every(m => m.elements.every(Number.isFinite))).toBe(true);
      }
    }
  });
});

it.each([0, 0.15, 0.3, 0.5])('poles never go through a leg or below the snow while climbing a hill of %s', steep => {
  let before: THREE.Vector3[] = [];
  for (const wide of [0.3, 0.65, 1]) for (const count of [2, 3]) for (let phase = 0; phase <= 2; phase += 0.025) {
    const stroke = phase < 1 ? 1 - (1 - phase) ** 1.7 : (1 + Math.cos((phase - 1) * Math.PI)) / 2;
    const j = solve({ ...SKIS, poling: 1, stroke, push: { phase, count, wind: 0, tips: 0.62 - phase }, climb: { wide, steep } });
    const tips = j.grips.map((grip, i) => j.hands[i].clone().addScaledVector(grip!, -1.13));
    tips.forEach((tip, i) => {
      expect(tip.y).toBeGreaterThan(-0.06);
      for (const k of [0, 1]) {
        expect(apartFrom(j.hands[i], tip, j.sockets[k], j.knees[k])).toBeGreaterThan(0.13);
        expect(apartFrom(j.hands[i], tip, j.knees[k], j.ankles[k])).toBeGreaterThan(0.11);
        expect(apartFrom(j.hands[i], tip, j.ankles[k], j.feet[k].at)).toBeGreaterThan(0.1);
      }
      // And they swing, they don't jump.
      if (phase > 0) expect(tip.distanceTo(before[i])).toBeLessThan(0.25);
    });
    before = tips;
  }
});
