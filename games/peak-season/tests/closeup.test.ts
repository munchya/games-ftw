import { describe, expect, it } from 'vitest';
import { gather, REAL } from '../src/view/closeup';

describe('Places in the village next to someone on skis', () => {
  const spot = { at: { x: 100, z: 50 }, reach: 10 };

  it('brings people closer to a place that got smaller, on the same side of it', () => {
    const near = gather({ x: 106, z: 50 }, [spot]);
    expect(near.x).toBeCloseTo(100 + 6 * REAL.thing);
    expect(near.z).toBeCloseTo(50);
  });

  it('leaves everybody further away where they are', () => {
    expect(gather({ x: 130, z: 50 }, [spot])).toMatchObject({ x: 130, z: 50 });
    expect(gather({ x: 106, z: 50 }, [])).toMatchObject({ x: 106, z: 50 });
  });

  it('never lets anybody jump or overtake on the way to it', () => {
    let last = 100;
    for (let x = 100; x < 125; x += 0.25) {
      const now = gather({ x, z: 50 }, [spot]).x;
      expect(now).toBeGreaterThanOrEqual(last);
      expect(now - last).toBeLessThan(1);
      last = now;
    }
  });
});
