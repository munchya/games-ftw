import { expect, it } from 'vitest';
import { NORDIC, ski } from '../src/people/gear';
import { LIFE } from '../src/view/skiers';
import { behind } from '../src/view/ride';
import { SCALE } from '../src/view/world';

it('begins tracks behind the tails of skis of any length, and not on top of them', () => {
  const shape = ski('you');
  shape.computeBoundingBox();
  const { min, max } = shape.boundingBox!;
  for (const long of [1.65, 1.72, NORDIC, 2.15]) {
    const tail = ((-min.z / (max.z - min.z)) * long * LIFE) / SCALE;
    expect(behind(long)).toBeGreaterThan(tail);
    expect(behind(long)).toBeLessThan(tail + 0.12);
  }
});
