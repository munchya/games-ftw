import type { BufferGeometry } from 'three';
import { expect, it } from 'vitest';
import { portraits } from '../src/view/portraits';
import { fir, FORESTS, spruce, type Tree } from '../src/view/trees';

const triangles = (g: BufferGeometry): number => (g.index ? g.index.count : g.attributes.position.count) / 3;
const kinds: Tree[] = ['spruce', 'pine', 'larch', 'birch'];

it.each([['near', 2600], ['middle', 350], ['map', 90]] as const)('%s trees stay within %i triangles', (detail, most) => {
  for (const kind of kinds) for (const shape of [0, 1, 2]) expect(triangles(fir(kind, detail, shape))).toBeLessThanOrEqual(most);
});
it('keeps the trees as tall and wide as they were', () => {
  for (const kind of kinds) {
    for (const detail of ['near', 'middle', 'map'] as const) {
      const g = fir(kind, detail);
      g.computeBoundingBox();
      const { min, max } = g.boundingBox!;
      expect(max.y).toBeGreaterThan(0.36);
      expect(max.y).toBeLessThan(0.47);
      expect(Math.max(max.x, -min.x, max.z, -min.z)).toBeLessThan(0.15);
      expect([...g.attributes.position.array].every(Number.isFinite)).toBe(true);
    }
  }
});
it('grows three different shapes of each', () => {
  for (const kind of kinds) {
    const [a, b, c] = [0, 1, 2].map(shape => [...fir(kind, 'middle', shape).attributes.position.array.slice(0, 900)].join());
    expect(new Set([a, b, c]).size).toBe(3);
  }
});
it('covers the dark inside of a spruce with branches, also seen from the side', () => {
  for (const detail of ['near', 'middle'] as const) for (const shape of [0, 1, 2]) {
    const { position, uv } = fir('spruce', detail, shape).attributes;
    let [branches, inside] = [0, 0];
    for (let i = 0; i < position.count; i += 3) {
      const [ax, ay, bx, by] = [position.getX(i + 1) - position.getX(i), position.getY(i + 1) - position.getY(i), position.getX(i + 2) - position.getX(i), position.getY(i + 2) - position.getY(i)];
      const seen = Math.abs(ax * by - ay * bx) / 2;
      if (uv.getX(i) || uv.getY(i)) branches += seen;
      else inside += seen;
    }
    expect(branches / inside, `${detail} ${shape}`).toBeGreaterThan(7);
  }
});
it('draws far away trees as pictures of two triangles, as tall as the others', () => {
  for (const kind of kinds) {
    const g = portraits(kind, [{ x: 0, z: 0, size: 1 }, { x: 0.3, z: 0, size: 0.5 }]);
    expect(triangles(g)).toBe(4);
    const { corner } = g.attributes;
    const tops = Array.from({ length: corner.count }, (_, i) => corner.getY(i));
    expect(Math.max(...tops.slice(0, 4))).toBeCloseTo(0.456);
    expect(Math.max(...tops.slice(4))).toBeCloseTo(0.228);
    // Taller than the tree itself, or its tip would be cut off.
    for (const shape of [0, 1, 2]) {
      const tree = fir(kind, 'near', shape);
      tree.computeBoundingBox();
      expect(tree.boundingBox!.max.y, `${kind} ${shape}`).toBeLessThan(0.456);
      expect(Math.max(tree.boundingBox!.max.x, -tree.boundingBox!.min.x), `${kind} ${shape}`).toBeLessThan(0.146);
    }
  }
});
it('never hides a grove of pictures whose trees can still be seen', () => {
  const { center, radius } = portraits('spruce', [{ x: 0.3, z: 0, size: 1 }, { x: -0.1, z: 0.2, size: 0.7 }]).boundingSphere!;
  for (const [x, z, size] of [[0.3, 0, 1], [-0.1, 0.2, 0.7]]) for (const side of [-0.146, 0.146]) for (const y of [-0.03, 0.45]) {
    expect(Math.hypot(x + side * size - center.x, y * size - center.y, z - center.z)).toBeLessThan(radius);
    expect(Math.hypot(x - center.x, y * size - center.y, z + side * size - center.z)).toBeLessThan(radius);
  }
});
it('still makes a spruce of any size', () => expect(triangles(spruce(3, 4))).toBeLessThan(triangles(spruce(11, 11))));
it('plants what grows on each mountain', () => {
  const grows = (id: keyof typeof FORESTS) => FORESTS[id].map(f => f.kind).sort();
  expect(grows('kopaonik')).toEqual(['pine', 'spruce']);
  expect(grows('stmoritz')).toContain('larch');
  expect(grows('arosa')).toContain('larch');
  expect(grows('niseko')).toContain('birch');
  for (const forest of Object.values(FORESTS)) expect(forest.reduce((sum, f) => sum + f.part, 0)).toBeCloseTo(1);
});
