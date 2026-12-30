import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { smoothLoop } from '../src/sim/slope';
import { strip } from '../src/view/strips';
import { ramp } from './helpers';

describe('a strip along a loop', () => {
  it('has no notch where the loop closes', () => {
    // As sharp a corner at the start as players draw.
    const path = smoothLoop([{ x: 2000, z: 3000 }, { x: 2060, z: 2700 }, { x: 2200, z: 2700 }, { x: 2150, z: 2850 }]);
    const rails = [-4, 4].map(offset => ({ offset: () => offset, color: new THREE.Color(1, 1, 1), opacity: 1 }));
    const { position } = strip(ramp(0.02), path, { rails, above: 0, step: 3 }).attributes;
    const corner = (i: number) => new THREE.Vector3().fromBufferAttribute(position as THREE.BufferAttribute, i);
    const width = corner(0).distanceTo(corner(1));
    for (const side of [0, 1]) expect(corner(side).distanceTo(corner(position.count - 2 + side))).toBeLessThan(width / 100);
  });
});
