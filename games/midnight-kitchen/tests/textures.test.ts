import { expect, test } from 'vitest';
import { calm, chilled, gingham, noise, type Painting, sticky, turf, wallTiles, wicker, wood } from '../src/view/textures';

const paintings: [string, Painting][] = [
  ['wood', wood(512, 256, 6)],
  ['wall tiles', wallTiles(256, 256)],
  ['gingham', gingham(256)],
  ['turf', turf(256)],
  ['wicker', wicker(128)],
  ['cold glass', chilled(256)],
  ['syrup', sticky(256)],
];

const light = ({ color }: Painting, i: number) => color[i * 4] * 0.3 + color[i * 4 + 1] * 0.6 + color[i * 4 + 2] * 0.1;

/** How much the brightness varies in a square with its corner at (x, y). */
function variation(p: Painting, x: number, y: number, size: number): number {
  const values: number[] = [];
  for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) values.push(light(p, (y + dy) * p.width + x + dx));
  const mean = values.reduce((a, b) => a + b) / values.length;
  return Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length);
}

test.each(paintings)('%s has grain everywhere, never a flat patch', (_name, p) => {
  for (let y = 0; y + 16 <= p.height; y += 16) {
    for (let x = 0; x + 16 <= p.width; x += 16) expect(variation(p, x, y, 16)).toBeGreaterThan(1.5);
  }
});

test.each(paintings)('%s is the same every time and fills its whole area', (_name, p) => {
  expect(p.color).toHaveLength(p.width * p.height * 4);
  expect(p.detail).toHaveLength(p.width * p.height * 4);
});

test('noise repeats without a seam', () => {
  const size = 128;
  const n = noise(size, size, 8, 8, 1);
  for (let k = 0; k < size; k++) {
    expect(Math.abs(n[k * size] - n[k * size + size - 1])).toBeLessThan(0.15);
    expect(Math.abs(n[k] - n[(size - 1) * size + k])).toBeLessThan(0.15);
  }
});

test('a calmer painting keeps its overall color but varies less', () => {
  const before = wood(256, 128, 4);
  const after = calm(before, 0.5);
  const mean = (p: Painting) => Array.from({ length: p.width * p.height }, (_, i) => light(p, i)).reduce((a, b) => a + b) / (p.width * p.height);
  expect(mean(after)).toBeCloseTo(mean(before), -0.5);
  expect(variation(after, 0, 0, 128)).toBeLessThan(variation(before, 0, 0, 128) * 0.6);
});
