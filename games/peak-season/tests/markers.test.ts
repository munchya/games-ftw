import { expect, test } from 'vitest';
import { RACE_KINDS } from '../src/data/race';
import { markersOf } from '../src/sim/markers';
import { closest } from '../src/sim/network';
import { courseOn, spotOn } from '../src/sim/race';
import { Resort } from '../src/sim/resort';
import type { Point } from '../src/sim/terrain';
import { ramp } from './helpers';

/** Two slopes that meet, one of them with a hairpin. */
function open(): Resort {
  const resort = new Resort(ramp(0.25), { x: 2000, z: 3900 }, 3);
  resort.business.money = 1e8;
  expect(resort.addSlope([{ x: 2000, z: 2100 }, { x: 2300, z: 2500 }, { x: 2330, z: 2560 }, { x: 2290, z: 2600 }, { x: 1900, z: 2900 }, { x: 2030, z: 3800 }]).problem).toBeNull();
  expect(resort.addSlope([{ x: 1500, z: 2200 }, { x: 1700, z: 2700 }, { x: 1960, z: 3300 }]).problem).toBeNull();
  return resort;
}
const { slopes } = open();
const [raced] = slopes;
const all = (racing: number | null): Point[] => slopes.flatMap(s => markersOf(s, slopes, 25, racing));
const inside = (spots: Point[], least: number) => spots.filter(p => closest(raced.path, p).away < least);

test('poles stand along both sides of a slope and never in its middle', () => {
  const spots = markersOf(raced, slopes, 25);
  expect(spots.length).toBeGreaterThan(raced.length / 25);
  expect(inside(all(null), raced.width / 2 - 7)).toEqual([]);
});

test('for a race every pole leaves the whole width of the slope free', () => {
  // By day some reach into it, which is fine for everyone else.
  expect(inside(all(null), raced.width / 2).length).toBeGreaterThan(0);
  expect(inside(all(raced.id), raced.width / 2 + 0.9)).toEqual([]);
  expect(markersOf(raced, slopes, 25, raced.id).length).toBeGreaterThan(raced.length / 25);
});

test.each([36, 48, 72])('no pole is in the way between two gates on a slope %i m wide', width => {
  raced.width = width;
  const spots = all(raced.id);
  // Gates move aside for the towers of a lift, up to the edge of the slope.
  const towers = [200, 420, 640, 860, 1080].map(at => spotOn(raced.path, at, 0));
  for (const [kind, way] of RACE_KINDS.flatMap(k => [[k, []], [k, towers]] as const)) {
    const course = courseOn(raced, kind, way);
    for (let at = course.start; at < course.finish; at += 2) {
      const racer = spotOn(course.path, at, course.line(at));
      const reach = kind === 'downhill' ? 5.8 : 3;
      expect(spots.filter(p => Math.hypot(p.x - racer.x, p.z - racer.z) < reach)).toEqual([]);
    }
  }
});

test('poles of other slopes stay where they are', () => {
  const [, other] = slopes;
  const now = markersOf(other, slopes, 25, raced.id);
  const usual = markersOf(other, slopes, 25);
  for (const p of now) expect(usual).toContainEqual(p);
});
