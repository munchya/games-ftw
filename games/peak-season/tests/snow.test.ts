import { expect, it } from 'vitest';
import { covered, groove, tracksAt, rough } from '../src/view/snow';

it('cuts deeper on the edge and piles snow outside', () => {
  expect(groove(0, 0.9)).toBeLessThan(groove(0, 0.1));
  expect(groove(0.09, 0.9)).toBeGreaterThan(0);
  expect(groove(0.4, 0.9)).toBe(0);
});
it('leaves the snow between and beside two skis as it was, and one wide track behind a board', () => {
  expect(tracksAt(0.15, 0.5, false)).toBeLessThan(-0.015);
  expect(tracksAt(-0.15, 0.5, false)).toBeLessThan(-0.015);
  expect(Math.abs(tracksAt(0, 0.5, false))).toBeLessThan(0.006);
  expect(tracksAt(0.36, 0.5, false)).toBe(0);
  // A board that lies flat presses down its whole width.
  expect(tracksAt(0.1, 0, true)).toBeLessThan(-0.01);
  expect(tracksAt(-0.1, 0, true)).toBeLessThan(-0.01);
  expect(tracksAt(0.36, 1, true)).toBe(0);
});
it('leaves steep faces bare', () => {
  expect(covered(0.2, 0.5)).toBe(1);
  expect(covered(1.6, 0.5)).toBeLessThan(0.2);
  // High up it is colder, and snow holds on to steeper ground.
  expect(covered(1.2, 1)).toBeGreaterThan(covered(1.2, 0));
});

it('has bumps as high as a knee on snow that nobody grooms, and ruts before that', () => {
  const heights = (worn: number) => Array.from({ length: 80 * 80 }, (_, i) => rough((i % 80) / 80, Math.floor(i / 80) / 80, worn));
  const span = (list: number[]) => Math.max(...list) - Math.min(...list);
  const [ruts, bumps] = [heights(0), heights(1)];
  expect(span(bumps)).toBeGreaterThan(0.35);
  expect(span(bumps)).toBeLessThanOrEqual(0.6);
  expect(span(ruts)).toBeGreaterThan(0.08);
  expect(span(ruts)).toBeLessThan(span(bumps) / 2);
  // Pictures of it repeat along the slope, so there must not be a step.
  for (const worn of [0, 1]) for (let i = 0; i < 40; i++) expect(Math.abs(rough(i / 40, 0, worn) - rough(i / 40, 0.9999, worn))).toBeLessThan(0.01);
});
