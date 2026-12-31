import type * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Detail } from '../src/people/bodies';
import { binding, board, boardBinding, boardBoot, boot, gearFor, nordicBinding, nordicBoot, nordicPole, nordicSki, bentPole, pole, ski } from '../src/people/gear';

type P = [x: number, y: number, z: number];
const corners = (g: THREE.BufferGeometry): P[] => Array.from({ length: g.attributes.position.count }, (_, i) => [g.attributes.position.getX(i), g.attributes.position.getY(i), g.attributes.position.getZ(i)]);
const wide = (list: P[]) => Math.max(...list.map(p => p[0])) - Math.min(...list.map(p => p[0]));
const highest = (list: P[]) => Math.max(...list.map(p => p[1]));
const triangles = (g: THREE.BufferGeometry) => (g.index?.count ?? g.attributes.position.count) / 3;
const kit = (name: 'skis' | 'board' | 'nordic', detail: Detail) => gearFor(name, detail).reduce((sum, { shape }) => sum + triangles(shape), 0);

describe('Gear', () => {
  it('has skis with a waist, camber and raised tips', () => {
    const all = corners(ski('you'));
    expect(wide(all.filter(p => Math.abs(p[2] - 0.05) < 0.04))).toBeCloseTo(0.068, 2);
    expect(wide(all.filter(p => p[2] > 0.6))).toBeCloseTo(0.122, 2);
    expect(wide(all.filter(p => p[2] < -0.6))).toBeCloseTo(0.105, 2);
    expect(highest(all.filter(p => p[2] > 0.85))).toBeGreaterThan(0.06);
    // Under the foot the base is a little off the snow.
    expect(Math.min(...all.filter(p => Math.abs(p[2] - 0.05) < 0.04).map(p => p[1]))).toBeGreaterThan(0.001);
  });

  it('has boots that fit into the binding and under the trousers', () => {
    const all = corners(boot('you'));
    const sole = all.filter(p => p[1] < 0.06).map(p => p[2]);
    expect(Math.max(...sole) - Math.min(...sole)).toBeCloseTo(0.315, 2);
    expect(highest(all)).toBeGreaterThan(0.32);
    // The binding holds it in front and behind.
    const held = corners(binding('you')).filter(p => p[1] > 0.06).map(p => p[2]);
    expect(Math.max(...held)).toBeGreaterThan(Math.max(...sole));
    expect(Math.min(...held)).toBeLessThan(Math.min(...sole));
    expect(highest(corners(boardBoot('you')))).toBeGreaterThan(0.28);
  });

  it('has thin poles', () => {
    const all = corners(pole('you'));
    const at = (y: number) => wide(all.filter(p => Math.abs(p[1] - y) < 0.03));
    expect(at(-0.15)).toBeCloseTo(0.018, 3);
    expect(at(-0.98)).toBeCloseTo(0.01, 3);
  });

  it('has poles for a race that go around the body, and are held and set as usual', () => {
    const [bent, straight] = [corners(bentPole('you')), corners(pole('you', 7))];
    const off = bent.map((p, i) => Math.hypot(p[0] - straight[i][0], p[2] - straight[i][2]));
    expect(Math.max(...off)).toBeGreaterThan(0.05);
    straight.forEach((p, i) => { if (p[1] > -0.1 || p[1] < -1.05) expect(off[i]).toBeLessThan(0.001); });
  });

  it('has narrower, longer skis than for slopes', () => {
    const [long, usual] = [corners(nordicSki('you')), corners(ski('you'))];
    const length = (list: P[]) => Math.max(...list.map(p => p[2])) - Math.min(...list.map(p => p[2]));
    expect(length(long)).toBeCloseTo(1.95, 2);
    expect(length(long)).toBeGreaterThan(length(usual) + 0.15);
    expect(wide(long)).toBeCloseTo(0.044, 3);
    // Low boots, that the binding holds only at the toe, and tall poles.
    expect(highest(corners(nordicBoot('you')))).toBeLessThan(0.24);
    expect(Math.min(...corners(nordicBinding('you')).filter(p => p[1] > 0.045).map(p => p[2]))).toBeGreaterThan(0.08);
    expect(Math.min(...corners(nordicPole('you')).map(p => p[1]))).toBeCloseTo(-1.42, 2);
  });

  it('stays within what can be drawn for many people', () => {
    for (const name of ['skis', 'board', 'nordic'] as const) {
      expect(kit(name, 'near')).toBeLessThanOrEqual(1750);
      expect(kit(name, 'middle')).toBeLessThanOrEqual(600);
      expect(kit(name, 'map')).toBeLessThanOrEqual(200);
    }
  });

  it('has a smooth surface everywhere', () => {
    for (const make of [boot, boardBoot, ski, binding, board, boardBinding, pole, nordicBoot, nordicSki, nordicBinding, nordicPole, bentPole]) {
      for (const detail of ['you', 'near', 'middle', 'map'] as const) {
        const { normal, position } = make(detail).attributes;
        expect([...position.array].every(Number.isFinite)).toBe(true);
        for (let i = 0; i < normal.count; i++) expect(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i))).toBeCloseTo(1, 2);
      }
    }
  });
});
