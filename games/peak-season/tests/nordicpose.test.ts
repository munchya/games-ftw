import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { nordic } from '../src/people/looks';
import { ALL_BONES, writeBones } from '../src/people/bones';
import { POLES } from '../src/people/nordic';
import { type Joints, solve, type Stance } from '../src/people/pose';
import { lookFor } from '../src/people/looks';
import { everyone } from './people';

const NORDIC = { gear: 'nordic', low: 0, lean: 0 } as const;
const stride = (phase: number, side: -1 | 1): Stance => ({ ...NORDIC, stride: { phase, side, much: 1 } });
const poling = (phase: number): Stance => ({ ...NORDIC, poling: 1, push: { phase, count: 2, wind: 0, tips: 0 } });
const phases = Array.from({ length: 21 }, (_, i) => i / 10);
/** The legs and arms come right (-x), then left. */
const legOf = (side: -1 | 1) => (side > 0 ? 0 : 1);
/** Where the ends of a foot in a low boot are. */
const toe = (j: Joints, i: number) => new THREE.Vector3(0, 0.035, 0.13).applyQuaternion(j.feet[i].turn).add(j.feet[i].at);
const heel = (j: Joints, i: number) => new THREE.Vector3(0, 0.035, -0.13).applyQuaternion(j.feet[i].turn).add(j.feet[i].at);
const tip = (j: Joints, i: number) => j.hands[i].clone().addScaledVector(j.grips[i]!, -POLES);
const ALL: Record<string, Stance> = {
  gliding: NORDIC, plow: { ...NORDIC, wedge: 1, low: 0.2 }, tuck: { ...NORDIC, low: 1 }, turning: { ...NORDIC, lean: 0.4 }, podium: { ...NORDIC, cheer: 1 }, falling: { ...NORDIC, flail: 1, fall: 0.4 },
  ...Object.fromEntries(phases.flatMap(p => [[`left ${p}`, stride(p, -1)], [`right ${p}`, stride(p, 1)], [`poles ${p}`, poling(p)]])),
};

describe('Cross-country skiers', () => {
  it('swing the opposite arm and leg', () => {
    for (const side of [-1, 1] as const) {
      const j = solve(stride(0.9, side));
      const [pushes, glides] = [legOf(side), legOf(-side as -1 | 1)];
      expect(j.feet[pushes].at.z).toBeLessThan(-0.3);
      expect(j.feet[glides].at.z).toBeGreaterThan(0.15);
      expect(j.hands[pushes].z).toBeGreaterThan(j.hands[glides].z + 0.5);
    }
  });

  it('lift the heel behind, never the toe', () => {
    for (const side of [-1, 1] as const) {
      for (const phase of phases) {
        const j = solve(stride(phase, side));
        for (const i of [0, 1]) expect(toe(j, i).y).toBeLessThan(0.05);
        expect(heel(j, legOf(-side as -1 | 1)).y).toBeLessThan(0.07);
      }
      const back = solve(stride(0.9, side));
      expect(heel(back, legOf(side)).y).toBeGreaterThan(0.12);
      // The ski stays flat under it.
      expect(new THREE.Vector3(0, 0, 1).applyQuaternion(back.planks![legOf(side)].turn).y).toBeCloseTo(0, 1);
    }
  });

  it('keep the hips level through a stride', () => {
    const heights = ([-1, 1] as const).flatMap(side => phases.map(p => solve(stride(p, side)).hip.y));
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(0.02);
    const poles = phases.map(p => solve(poling(p)).hip.y);
    expect(Math.max(...poles) - Math.min(...poles)).toBeLessThan(0.05);
  });

  it('move on smoothly from one stroke to the next', () => {
    const [end, start] = [solve(stride(2, -1)), solve(stride(0, 1))];
    for (const i of [0, 1]) {
      expect(end.feet[i].at.distanceTo(start.feet[i].at)).toBeLessThan(0.02);
      expect(end.hands[i].distanceTo(start.hands[i])).toBeLessThan(0.03);
    }
    for (const make of [(p: number) => stride(p, 1), poling]) {
      for (let p = 0; p < 1.98; p += 0.02) expect(solve(make(p)).hands[0].distanceTo(solve(make(p + 0.02)).hands[0])).toBeLessThan(0.08);
    }
  });

  it('put pole tips in the snow, never below it', () => {
    for (const bank of [-0.12, 0, 0.12]) {
      for (const [name, pose] of Object.entries(ALL)) {
        if (name === 'podium' || name === 'falling') continue;
        const j = solve({ ...pose, bank });
        for (const i of [0, 1]) {
          const at = tip(j, i);
          expect(at.y - bank * at.x, name).toBeGreaterThan(-0.005);
          // Nobody holds them up in the air either.
          if (name !== 'tuck') expect(at.y - bank * at.x, name).toBeLessThan(0.12);
        }
      }
    }
    // While they push, they stand in it.
    for (const p of [0.2, 0.5, 0.9]) for (const i of [0, 1]) expect(Math.abs(tip(solve(poling(p)), i).y)).toBeLessThan(0.02);
  });

  it('push with both poles at once', () => {
    const [front, back] = [solve(poling(0)), solve(poling(1))];
    for (const i of [0, 1]) expect(front.hands[i].z - back.hands[i].z).toBeGreaterThan(0.7);
    expect(Math.abs(back.hands[0].z - back.hands[1].z)).toBeLessThan(0.02);
    // Folded over them.
    expect(back.head.y).toBeLessThan(front.head.y - 0.1);
  });

  it.each(Object.entries(ALL))('keep arms and legs the same length: %s', (_, stance) => {
    const j = solve(stance);
    for (const i of [0, 1]) {
      expect(j.sockets[i].distanceTo(j.knees[i])).toBeCloseTo(0.45, 1.7);
      expect(j.knees[i].distanceTo(j.ankles[i])).toBeCloseTo(0.43, 1.7);
      expect(j.shoulders[i].distanceTo(j.elbows[i])).toBeCloseTo(0.3, 1.7);
      expect(j.elbows[i].distanceTo(j.hands[i])).toBeCloseTo(0.29, 1.7);
    }
  });

  it('brake in a plow, with the tips together', () => {
    const { planks } = solve({ ...NORDIC, wedge: 1 });
    const width = (ahead: number) => {
      const [right, left] = planks!.map(p => new THREE.Vector3(0, 0, ahead).applyQuaternion(p.turn).add(p.at).x);
      return left - right;
    };
    expect(width(0.95)).toBeGreaterThan(-0.12);
    expect(width(0.95)).toBeLessThan(width(-0.95) - 0.6);
  });

  it('have no bone inside out', () => {
    for (const [name, stance] of Object.entries(ALL)) {
      const numbers = new Float32Array(ALL_BONES.length * 12);
      writeBones(solve(stance), everyone.rest('man'), numbers, 0);
      ALL_BONES.slice(0, 15).forEach((bone, i) => {
        const n = numbers.subarray(i * 12, i * 12 + 12);
        const m = new THREE.Matrix4().set(n[0], n[1], n[2], n[3], n[4], n[5], n[6], n[7], n[8], n[9], n[10], n[11], 0, 0, 0, 1);
        expect(m.determinant(), `${name} ${bone}`).toBeGreaterThan(0.3);
      });
    }
  });

  it('dress for it, each in their own colors', () => {
    const [a, b] = [lookFor(3), lookFor(4)].map(nordic);
    expect(a.nordic).toBe(true);
    expect(a.jacket.getHex()).not.toBe(b.jacket.getHex());
    expect(lookFor(3).nordic).toBeUndefined();
  });
});
