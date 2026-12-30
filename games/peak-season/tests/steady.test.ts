import { describe, expect, it } from 'vitest';
import { standBehind, Steady } from '../src/view/steady';

/** Skis for some seconds over ground that suddenly gets steeper, and says where the skier is in the picture: meters below the eye. */
function shown(times: number[]): number[] {
  const steady = new Steady();
  let [t, y] = [0, 100];
  return times.map(seconds => {
    const fall = t < 1 ? -4 : -7;
    [t, y] = [t + seconds, y + fall * seconds];
    const { eye } = steady.step({ y, vy: fall, above: 2.4 }, seconds);
    return eye - y;
  });
}
const span = (list: number[]) => Math.max(...list) - Math.min(...list);

describe('The view of someone skiing', () => {
  it('keeps them at the same height in the picture over a fold in the ground', () => {
    expect(span(shown(Array.from({ length: 180 }, () => 1 / 60)))).toBeLessThan(0.02);
  });
  it('does so when some pictures take longer than others', () => {
    expect(span(shown(Array.from({ length: 180 }, (_, i) => (i % 3 ? 0.008 : 0.028))))).toBeLessThan(0.02);
  });
  it('looks further down only slowly', () => {
    const steady = new Steady();
    const downs = Array.from({ length: 180 }, (_, i) => steady.step({ y: 0, vy: i < 60 ? -4 : -7, above: 2.4 }, 1 / 60).down);
    for (let i = 1; i < downs.length; i++) expect(Math.abs(downs[i] - downs[i - 1])).toBeLessThan(0.035);
    expect(downs.at(-1)).toBeCloseTo(1.4, 1);
  });
  it('rises softly over a ridge behind them', () => {
    const steady = new Steady();
    const eyes = Array.from({ length: 120 }, (_, i) => steady.step({ y: 0, vy: 0, above: i < 60 ? 2.4 : 3.4 }, 1 / 60).eye);
    for (let i = 1; i < eyes.length; i++) expect(eyes[i] - eyes[i - 1]).toBeLessThan(0.16);
    expect(eyes.at(-1)).toBeGreaterThan(3.3);
  });
});

describe('Where the view of someone skiing is from', () => {
  /** Meters ahead of a standing skier where the snow shows again over their head. */
  const hidden = (grade: number, speed: number, press: number) => {
    const { back, above, clear } = standBehind(speed, press, 0);
    const eye = Math.max(above - back * grade, clear);
    const head = 1.75;
    return eye > head ? (head * back) / (eye - head) : Infinity;
  };
  it('shows the course over their head, on gentle and steep slopes, and in hard turns too', () => {
    for (const grade of [0.1, 0.25, 0.45, 0.7]) for (const speed of [12, 22, 38]) for (const press of [0, 1]) expect(hidden(grade, speed, press)).toBeLessThan(12);
  });
  it('stays under the roof of the start house until they are off', () => {
    expect(standBehind(0, 0, 0).above).toBeLessThan(2.5);
  });
  it('comes closer in a hard turn', () => {
    expect(standBehind(25, 1, 0).back).toBeLessThan(standBehind(25, 0, 0).back);
  });
});
