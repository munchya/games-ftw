import { expect, it } from 'vitest';
import { STRIDE } from '../src/data/trail';
import { type Lesson, lessonFor } from '../src/ui/lesson';

const skier = (climb: number, energy = 1) => ({ energy, ride: { climb } });

it('tells skiers to use their legs on the flat and uphill', () => {
  expect(lessonFor(skier(0), null)).toBe('legs');
  expect(lessonFor(skier(0.1), null)).toBe('hill');
});

it('tells them to step around a sharp bend, whatever else there is', () => {
  expect(lessonFor({ ...skier(-0.05, 0), bend: { side: 1 } }, 'tuck')).toBe('bend');
});

it('tells them to tuck downhill, even when they are tired', () => {
  expect(lessonFor(skier(-0.05), 'legs')).toBe('tuck');
  expect(lessonFor(skier(-0.05, 0), 'legs')).toBe('tuck');
});

it('tells them to save energy as soon as the bar turns orange, until some is back', () => {
  expect(lessonFor(skier(0.02, STRIDE.tired - 0.01), 'legs')).toBe('tired');
  expect(lessonFor(skier(0.02, STRIDE.tired + 0.02), 'tired')).toBe('tired');
  expect(lessonFor(skier(0.02, STRIDE.tired + 0.02), 'legs')).toBe('legs');
  expect(lessonFor(skier(0.02, STRIDE.tired + 0.1), 'tired')).toBe('legs');
});

it('does not flicker where the ground is almost flat', () => {
  let [now, changes]: [Lesson | null, number] = ['legs', 0];
  for (let i = 0; i < 100; i++) {
    const next = lessonFor(skier(i % 2 ? -0.017 : -0.012), now);
    if (next !== now) changes++;
    now = next;
  }
  expect(changes).toBeLessThan(2);
});
