import { describe, expect, it } from 'vitest';
import type { MountainId } from '../src/data/mountains';
import { TRAIL } from '../src/data/trail';
import { workAlong } from '../src/sim/land';
import { distance, type Point } from '../src/sim/terrain';
import { planTrail } from '../src/sim/trail';
import { ramp, real } from './helpers';
import { LOOPS } from './trails';

const mountains = Object.keys(LOOPS) as MountainId[];
const points = (list: [number, number][]): Point[] => list.map(([x, z]) => ({ x, z }));
const anywhere = () => true;
/** Corners of a loop, `wide` meters from west to east and `tall` from south to north. */
const around = (wide: number, tall: number, x = 2000, z = 3000): Point[] => [{ x, z }, { x: x + wide, z }, { x: x + wide, z: z - tall }, { x, z: z - tall }];

describe('planning a trail', () => {
  it('ends where it starts', () => {
    const { path } = planTrail(ramp(0.02), around(500, 500), anywhere);
    expect(distance(path[0], path[path.length - 1])).toBeLessThan(1);
    expect(planTrail(ramp(0.02), [...around(500, 500), around(500, 500)[0]], anywhere).length).toBeCloseTo(path[path.length - 1].at, 3);
  });

  it('may go up and down', () => {
    const plan = planTrail(ramp(0.05), around(500, 500), anywhere);
    expect(plan).toMatchObject({ problem: null, width: TRAIL.width });
    expect(plan.climb).toBeGreaterThan(24);
    expect(plan.drop).toBeCloseTo(plan.climb, 0);
  });

  it.each(mountains)('has room for a trail on %s', id => {
    const { terrain, land } = real(id);
    const plan = planTrail(terrain, points(LOOPS[id]), anywhere, land);
    expect(plan.problem).toBeNull();
    expect(plan.length).toBeGreaterThan(1600);
    expect(plan.length).toBeLessThan(2000);
  });

  it.each([
    [0.02, 500, 500, 'blue'],
    [0.05, 900, 200, 'blue'],
    // Never steep, but up half of the way.
    [0.058, 60, 900, 'red'],
    [0.08, 500, 500, 'red'],
    [0.15, 500, 500, 'black'],
  ])('on a hill of %s, %s m wide and %s m tall, it is %s', (grade, wide, tall, color) => {
    expect(planTrail(ramp(grade), around(wide, tall), anywhere)).toMatchObject({ color, problem: null });
  });

  it('is as steep where it closes as anywhere else', () => {
    const { colors } = planTrail(ramp(0.08), around(500, 500), anywhere);
    expect(colors[0]).toBe(colors[colors.length - 1]);
  });

  it('says what is wrong', () => {
    const problem = (grade: number, clicked: Point[], inVillage = anywhere as (p: Point) => boolean) => planTrail(ramp(grade), clicked, inVillage).problem;
    const outside = 'Start it inside the orange line around the village';
    expect(problem(0.02, around(500, 500), () => false)).toBe(outside);
    expect(problem(0.02, around(500, 500).slice(0, 1), () => false)).toBe(outside);
    // Only the start has to be there.
    expect(problem(0.02, around(500, 500), p => p.z > 2900)).toBeNull();
    expect(problem(0.3, around(500, 500))).toBe('Too steep, try going around');
    expect(problem(0.02, around(100, 100))).toBe('Too short: needs at least 800 m');
    expect(problem(0.02, around(1600, 1700))).toBe('Too long: 6 km at most');
    const thereAndBack = [2000, 2200, 2400, 2600, 2400, 2200].map((x, i) => ({ x, z: i > 3 ? 2992 : 3000 }));
    expect(problem(0.02, thereAndBack)).toBe('Part of it runs along itself');
    expect(problem(0.02, around(500, 500, 4800))).toBe('That is off the map');
    expect(problem(0.02, [])).toBeTruthy();
    expect(problem(0.02, around(500, 500).slice(0, 1))).toBeTruthy();
    expect(problem(0.02, around(700, 500).slice(0, 2))).toBe('A loop needs at least 3 points');
    const { terrain, land } = real('stmoritz');
    const house = land.houses.find(h => land.at(h) === 'open' && h.x > 1000 && h.z > 1000)!;
    expect(planTrail(terrain, around(1, 60, house.x, house.z), anywhere, land).problem).toBe('Houses are in the way');
  });

  it('may cross itself', () => {
    const eight = [[2000, 3000], [2500, 2500], [2500, 3000], [2000, 2500]].map(([x, z]) => ({ x, z }));
    expect(planTrail(ramp(0.02), eight, anywhere).problem).toBeNull();
  });

  it('crosses a frozen lake, which a slope may not', () => {
    const { terrain, land } = real('stmoritz');
    const plan = planTrail(terrain, around(260, 200, 4820, 4900), anywhere, land);
    expect(plan.problem).toBeNull();
    expect(workAlong(land, plan.path, plan.width).problem).toBe('A lake is in the way');
  });
});
