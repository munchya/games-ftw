import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { medal } from '../src/view/ceremony';
import { Hanging, hop } from '../src/view/hanging';

const made = () => new Hanging(medal(), new THREE.Material(), new THREE.Material());
const chest = (y: number) => new THREE.Matrix4().makeTranslation(0, 1.3 + y, 0);
const glad = (time: number) => (time > 1 ? 1 : 0);
const height = (time: number) => { const { up, down } = hop(time, glad); return up - down; };

describe('small jumps for joy', () => {
  const all = Array.from({ length: 1200 }, (_, i) => hop(i / 120, glad));

  it('leave the ground a few times and then end', () => {
    expect(Math.max(...all.map(h => h.up))).toBeGreaterThan(0.04);
    expect(all.filter((h, i) => h.up > 0 && !(all[i - 1]?.up > 0))).toHaveLength(5);
    expect(all.at(-1)).toEqual({ up: 0, down: 0 });
  });
  it('have no jerks', () => {
    for (let i = 1; i < 1200; i++) expect(Math.abs(height(i / 120) - height((i - 1) / 120))).toBeLessThan(0.012);
  });
});

describe.each([30, 60, 120])('a medal on its ribbon at %i pictures a second', rate => {
  it('stays still while its owner does', () => {
    const one = made();
    for (let i = 0; i < rate * 3; i++) one.update(1 / rate, chest(0));
    expect(one.ring.distanceTo(new THREE.Vector3(0, 0.053, 0))).toBeLessThan(0.004);
  });

  it('flies up and off the chest in a jump, never through it or off its ribbon, and comes to rest', () => {
    const one = made();
    let [high, out, aside] = [0, 0, 0];
    for (let i = 0; i < rate * 8; i++) {
      one.update(1 / rate, chest(height(i / rate)));
      high = Math.max(high, one.ring.y - 0.053);
      out = Math.max(out, one.ring.z);
      aside = Math.max(aside, Math.abs(one.ring.x));
      expect(one.ring.z).toBeGreaterThan(-0.001);
      expect(one.taut).toBeLessThan(1.02);
    }
    expect(high).toBeGreaterThan(0.015);
    expect(out).toBeGreaterThan(0.015);
    // Not into the face, and not over the shoulder.
    expect(high).toBeLessThan(0.1);
    expect(aside).toBeLessThan(0.1);
    expect(one.ring.distanceTo(new THREE.Vector3(0, 0.053, 0))).toBeLessThan(0.006);
  });
});

it('hangs just as well when some pictures take much longer than others', () => {
  const one = made();
  let time = 0;
  for (let i = 0; time < 9; i++) {
    const seconds = [0.016, 0.05, 0.033, 0.016, 0.09, 0.024, 0.14][(i * 5) % 7];
    time += seconds;
    one.update(seconds, chest(height(time)));
    expect(Math.abs(one.ring.x)).toBeLessThan(0.11);
    expect(one.ring.y - 0.053).toBeLessThan(0.11);
    expect(one.ring.z).toBeLessThan(0.13);
    expect(one.ring.z).toBeGreaterThan(-0.001);
  }
  expect(one.ring.distanceTo(new THREE.Vector3(0, 0.053, 0))).toBeLessThan(0.006);
});
