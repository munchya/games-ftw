import type { BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { fir, FORESTS, grove, leaves, spruce, type Tree } from '../src/view/trees';

const triangles = (g: BufferGeometry): number => (g.index ? g.index.count : g.attributes.position.count) / 3;
const kinds: Tree[] = ['spruce', 'pine', 'larch', 'birch'];

it.each([['near', 1800], ['middle', 350], ['map', 90]] as const)('%s trees stay within %i triangles', (detail, most) => {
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
it('makes a forest from groves for far away, whose trees are as tall as the others', () => {
  for (const kind of kinds) {
    expect(triangles(grove(kind, 6, 1))).toBeLessThanOrEqual(30);
    expect(triangles(grove(kind, 6, 4))).toBeLessThanOrEqual(200);
    const g = grove(kind, 6, 4);
    g.computeBoundingBox();
    expect(g.boundingBox!.max.y).toBeGreaterThan(0.12);
    expect(g.boundingBox!.max.y).toBeLessThan(0.25);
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
describe('the picture of the branches', () => {
  const { data, side } = leaves();
  const alpha = (cell: number) => {
    let sum = 0;
    for (let y = 0; y < side / 2; y++) for (let x = 0; x < side / 2; x++) sum += data[(((cell >> 1) * side) / 2 + y) * side * 4 + ((cell & 1) * (side / 2) + x) * 4 + 3];
    return sum / 255 / (side / 2) ** 2;
  };
  it('has gaps between dense needles, and more of them between bare twigs', () => {
    expect(alpha(0)).toBeGreaterThan(0.3);
    expect(alpha(0)).toBeLessThan(0.8);
    expect(alpha(3)).toBeLessThan(alpha(0));
    expect(alpha(3)).toBeGreaterThan(0.05);
  });
});
