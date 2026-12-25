import { expect, test } from 'vitest';
import { Loop } from '../src/ui/loop';

function frames(loop: Loop, count: number, gapMs: number): void {
  for (let i = 0; i <= count; i++) loop.frame(1000 + i * gapMs);
}

function counting(): { loop: Loop; steps: () => number } {
  let n = 0;
  return { loop: new Loop(() => n++), steps: () => n };
}

test('runs 60 steps per second at normal speed', () => {
  const { loop, steps } = counting();
  frames(loop, 10, 100);
  expect(Math.abs(steps() - 60)).toBeLessThanOrEqual(1);
});

test('runs twice as many at double speed', () => {
  const { loop, steps } = counting();
  loop.speed = 2;
  frames(loop, 10, 100);
  expect(Math.abs(steps() - 120)).toBeLessThanOrEqual(1);
});

test('does nothing while paused, and does not catch up afterwards', () => {
  const { loop, steps } = counting();
  loop.paused = true;
  frames(loop, 10, 100);
  expect(steps()).toBe(0);
  loop.paused = false;
  loop.frame(2100);
  expect(steps()).toBeLessThanOrEqual(7);
});

test('a five minute gap runs at most a quarter second of game', () => {
  const { loop, steps } = counting();
  loop.frame(0);
  loop.frame(300_000);
  expect(steps()).toBeGreaterThan(0);
  expect(steps()).toBeLessThanOrEqual(15);
});
