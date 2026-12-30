import { Color } from 'three';
import { describe, expect, it } from 'vitest';
import { dress, FLASH, flash, outfit } from '../src/view/fame';
import { clothesFor } from '../src/view/riders';

describe('Celebrities on the mountain', () => {
  const star = { id: 12, group: 'star' as const, lane: 0.3 };

  it('all wear the same gold, and everyone else keeps their own clothes', () => {
    expect(dress(star).jacket).toEqual(dress({ id: 77, group: 'star' }).jacket);
    expect(dress(star).jacket).not.toEqual(dress(star, 1).jacket);
    for (const group of [undefined, 'family', 'luxury'] as const) expect(dress({ id: 12, group }, 2)).toEqual(clothesFor(62));
  });

  it('look the same on the map as from close by', () => {
    expect(outfit(star, 0xe63975, new Color(), 12)[0]).toEqual(dress(star).jacket);
    const [jacket, id] = outfit({ id: 12, lane: 0 }, 0xe63975, new Color(), 12);
    expect([jacket.getHex(), id]).toEqual([0xe63975, 12]);
  });

  it('are photographed now and then, never by a camera that flashes all the time', () => {
    for (const id of [1, 61, 62, 4001]) {
      let [bright, starts, last] = [0, 0, 0];
      for (let t = 0; t < 60; t += 0.02) {
        const now = flash(id, t);
        if (now > 0) bright += 0.02;
        if (now > last) starts++;
        last = now;
      }
      expect(starts).toBeGreaterThan(15);
      expect(starts / 60).toBeLessThan(1);
      expect(bright / 60).toBeLessThan((FLASH.lasts / FLASH.every) * 1.2);
    }
  });
});
