import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FALL_KINDS, FALLS, fallPose, pickFall, shapeOf } from '../src/view/falls';

const UP = new THREE.Vector3(0, 1, 0);

describe('falls', () => {
  it('start and end on both feet, facing the same way', () => {
    for (const kind of FALL_KINDS) {
      for (const at of [0, 1]) {
        const { turn, offset } = fallPose(kind, at, 1, 0.7, UP, 1);
        const wanted = new THREE.Quaternion().setFromAxisAngle(UP, 0.7);
        expect(Math.abs(turn.dot(wanted))).toBeCloseTo(1, 4);
        expect(offset.length()).toBeLessThan(0.15);
      }
    }
  });

  it('go smoothly, and nobody sinks into the snow', () => {
    for (const kind of FALL_KINDS) {
      let before = fallPose(kind, 0, 1, 0, UP, 1);
      for (let at = 0.004; at <= 1; at += 0.004) {
        const pose = fallPose(kind, at, 1, 0, UP, 1);
        expect(pose.turn.angleTo(before.turn)).toBeLessThan(0.45);
        expect(pose.offset.distanceTo(before.offset)).toBeLessThan(0.2);
        // Hips, chest and head.
        for (const [y, z, room] of [[0.9, -0.1, 0.12], [1.25, 0.05, 0.11], [1.5, 0.2, 0.08]]) {
          const p = new THREE.Vector3(0, y, z).applyQuaternion(pose.turn).add(pose.offset);
          expect(p.y, `${kind} ${at.toFixed(2)} ${y}`).toBeGreaterThan(room);
        }
        before = pose;
      }
    }
  });

  it('are never the same twice in a row, and use all kinds', () => {
    const seen = new Set<string>();
    let last = null;
    for (let i = 0; i < 400; i++) {
      const kind = pickFall((['thing', 'person', 'landing'] as const)[i % 3], (i * 7) % 35, false, (i * 0.618) % 1, last);
      expect(kind).not.toBe(last);
      seen.add((last = kind));
    }
    expect(seen.size).toBe(FALL_KINDS.length);
  });

  it('throw nobody over what they hit, and a board stays on', () => {
    for (let luck = 0; luck < 1; luck += 0.05) {
      expect(['sit', 'side', 'back', 'spin']).toContain(pickFall('thing', 30, false, luck, null));
      expect(FALLS[pickFall('landing', 30, true, luck, null)].board).toBe(true);
    }
    expect(shapeOf('back', 0.3).pitch).toBeLessThan(0);
  });
});
