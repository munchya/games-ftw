import { describe, expect, it } from 'vitest';
import { Legs } from '../src/people/legs';
import { Strokes } from '../src/ui/strokes';

const NONE = { left: false, right: false };

describe('keys that are legs', () => {
  it('counts a key that repeats only once', () => {
    const strokes = new Strokes();
    for (let i = 0; i < 5; i++) strokes.press('left');
    expect(strokes.take()).toEqual({ left: true, right: false });
    strokes.press('left');
    expect(strokes.take()).toEqual(NONE);
  });

  it('counts a side again after it was released', () => {
    const strokes = new Strokes();
    strokes.press('left');
    strokes.take();
    strokes.release('left');
    expect(strokes.take()).toEqual(NONE);
    strokes.press('left');
    expect(strokes.take()).toEqual({ left: true, right: false });
  });

  it('keeps a tap that was shorter than a picture', () => {
    const strokes = new Strokes();
    strokes.press('right');
    strokes.release('right');
    expect(strokes.take()).toEqual({ left: false, right: true });
    expect(strokes.take()).toEqual(NONE);
  });

  it('tells when both came at once, so the skier picks the leg whose turn it is', () => {
    const strokes = new Strokes();
    strokes.press('left');
    strokes.press('right');
    expect(strokes.take()).toEqual({ left: true, right: true });
    expect(strokes.take()).toEqual(NONE);
  });

  it('forgets everything when the window loses the keyboard', () => {
    const strokes = new Strokes();
    strokes.press('left');
    strokes.clear();
    expect(strokes.take()).toEqual(NONE);
    // The key came up somewhere else, so the next press is a new one.
    strokes.press('left');
    expect(strokes.take()).toEqual({ left: true, right: false });
  });
});

describe('fingers on a trail', () => {
  it('tap after a moment, which is known', () => {
    const strokes = new Strokes();
    strokes.touch(1, 'left', 100);
    strokes.step(0.03);
    expect(strokes.take()).toEqual(NONE);
    strokes.step(0.05);
    const tap = strokes.take();
    expect(tap).toMatchObject({ left: true, right: false });
    expect(tap.ago).toBeCloseTo(0.08, 5);
    strokes.step(1);
    strokes.lift(1);
    expect(strokes.take()).toEqual(NONE);
  });

  it('tap at once when they are lifted sooner', () => {
    const strokes = new Strokes();
    strokes.touch(1, 'right', 300);
    strokes.lift(1);
    expect(strokes.take()).toEqual({ left: false, right: true });
  });

  it('change tracks when they swipe, and push no leg', () => {
    const strokes = new Strokes();
    strokes.touch(1, 'right', 300);
    strokes.move(1, 290);
    strokes.move(1, 260);
    strokes.move(1, 200);
    strokes.step(0.2);
    strokes.lift(1);
    expect(strokes.takeSwipes()).toEqual([-1]);
    expect(strokes.takeSwipes()).toEqual([]);
    expect(strokes.take()).toEqual(NONE);
  });
});

describe('legs that follow the strokes', () => {
  it('show the leg that pushes, whichever comes first', () => {
    for (const strokes of [1, 2]) {
      const legs = new Legs();
      for (let i = 0; i < 30; i++) legs.step(0, 2, 1 / 60);
      legs.step(strokes, 0, 1 / 60);
      for (let i = 1; i < 12; i++) {
        legs.step(strokes, i / 15, 1 / 60);
        // Two at once: the other leg let its turn go by.
        expect(legs.side).toBe(strokes === 1 ? -1 : 1);
        expect(legs.phase).toBeLessThan(1);
      }
    }
  });

  it('swing without a jump, even when the next stroke comes early', () => {
    const legs = new Legs();
    let [strokes, phase, last] = [0, 2, 0];
    const swing = () => Math.sin((legs.phase / 2) * Math.PI) * legs.side;
    for (let i = 0; i < 600; i++) {
      phase = Math.min(2, phase + 1 / 60 / 0.275);
      if (i % 26 === 0) [strokes, phase] = [strokes + 1, 0];
      legs.step(strokes, phase, 1 / 60);
      expect(Math.abs(swing() - last)).toBeLessThan(0.3);
      last = swing();
    }
  });

  it('push with the left one first, then with the right one', () => {
    const legs = new Legs();
    const after = (strokes: number) => {
      for (let i = 0; i < 60; i++) legs.step(strokes, 1, 1 / 60);
      return { side: legs.side, phase: Math.round(legs.phase * 10) / 10 };
    };
    expect(after(1)).toEqual({ side: -1, phase: 1 });
    expect(after(2)).toEqual({ side: 1, phase: 1 });
    expect(after(3)).toEqual({ side: -1, phase: 1 });
  });

  it('come to rest together', () => {
    const legs = new Legs();
    for (let i = 0; i < 120; i++) legs.step(3, 2, 1 / 60);
    expect(Math.abs(Math.sin((legs.phase / 2) * Math.PI))).toBeLessThan(0.01);
  });
});
