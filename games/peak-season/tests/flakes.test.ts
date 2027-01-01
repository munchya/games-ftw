import { expect, test } from 'vitest';
import { clearFor, FLAKES, LAYERS, scatter, snowPictures } from '../src/view/flakes';
import { SCALE } from '../src/view/world';

test('light snow has flakes near and far, like heavy snow', () => {
  const { kind } = scatter(FLAKES);
  for (const count of [FLAKES * 0.1, FLAKES]) {
    for (const { room, part } of LAYERS) {
      let found = 0;
      for (let i = 0; i < count; i++) if (Math.abs(kind[i * 4] - room * SCALE) < 1e-6) found++;
      expect(found / count).toBeCloseTo(part, 1);
    }
  }
});

test('no flake is large enough to hide the way ahead', () => {
  const { kind } = scatter(FLAKES);
  for (let i = 0; i < FLAKES; i++) {
    const [room, size] = [kind[i * 4] / SCALE, kind[i * 4 + 1] / SCALE];
    // Part of the height of a view of 60 degrees.
    expect(size / (2 * clearFor(room) * Math.tan(Math.PI / 6))).toBeLessThan(0.025);
  }
});

test('the pictures of snow do not run into each other', () => {
  const { data, width } = snowPictures().image as unknown as { data: Uint8Array; width: number };
  const half = width / 2;
  for (let i = 0; i < width; i++) for (const line of [0, half - 1, half, width - 1]) {
    expect(data[(line * width + i) * 4 + 3]).toBe(0);
    expect(data[(i * width + line) * 4 + 3]).toBe(0);
  }
  for (const [x, y] of [[0.5, 0.5], [1.5, 0.5], [0.5, 1.5], [1.5, 1.5]]) expect(data[(Math.floor(y * half) * width + Math.floor(x * half)) * 4 + 3]).toBeGreaterThan(150);
});
