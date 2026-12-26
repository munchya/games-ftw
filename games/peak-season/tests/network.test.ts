import { expect, test } from 'vitest';
import type { LiftType } from '../src/data/lifts';
import { planLift } from '../src/sim/lift';
import { buildNetwork, type Edge, type Lift, type Slope } from '../src/sim/network';
import { planSlope } from '../src/sim/slope';
import type { Point } from '../src/sim/terrain';
import { ramp } from './helpers';

const village = { x: 2000, z: 3000 };
const at = (x: number, z: number): Point => ({ x, z });
const terrain = ramp(0.2);
let id = 1;
const lift = (a: Point, b: Point, type: LiftType = 'chair'): Lift => ({ ...planLift(terrain, type, a, b), id: id++ });
const slope = (...points: Point[]): Slope => ({ ...planSlope(terrain, points), id: id++ });
const names = (edges: Edge[]) => edges.map(e => `${e.kind} ${e.kind === 'ski' ? e.slope.id : e.lift.id}`);

test('a lift and a slope back make a loop from the village', () => {
  const up = lift(at(2000, 2900), at(2000, 2000));
  const back = slope(at(2040, 2000), at(2300, 2500), at(2100, 2950));
  const net = buildNetwork(village, [up], [back]);
  expect(net.problems.size).toBe(0);
  const { from, home } = net.routes.beginner;
  const [ride] = from[net.village];
  expect(names([ride])).toEqual([`ride ${up.id}`]);
  expect(names(from[ride.to])).toEqual([`ski ${back.id}`]);
  expect(home[ride.to]).toMatchObject({ kind: 'ski', to: net.village });
});

test('guests do not take a lift with no way down, and the player is told', () => {
  const up = lift(at(2000, 2900), at(2000, 2000));
  const net = buildNetwork(village, [up], []);
  expect(net.routes.expert.from.flat()).toEqual([]);
  expect(net.problems.get(up.id)).toMatch(/No way down/);
});

test('a gondola works without a slope, because it also goes down', () => {
  const up = lift(at(2000, 2900), at(2000, 2000), 'gondola');
  const net = buildNetwork(village, [up], []);
  expect(names(net.routes.beginner.from.flat()).sort()).toEqual([`down ${up.id}`, `ride ${up.id}`]);
});

test('explains what is wrong with parts nobody can use', () => {
  const far = lift(at(4000, 2900), at(4000, 2000));
  const unreachable = slope(at(3000, 2000), at(2100, 2950));
  const up = lift(at(2000, 2900), at(2000, 2000));
  const nowhere = slope(at(2000, 2000), at(1000, 2900));
  const net = buildNetwork(village, [far, up], [unreachable, nowhere]);
  expect(net.problems.get(far.id)).toMatch(/get to the bottom/);
  expect(net.problems.get(unreachable.id)).toMatch(/get to the top/);
  expect(net.problems.get(nowhere.id)).toMatch(/leads nowhere/);
  expect(net.problems.get(up.id)).toMatch(/No way down/);
});

test('a slope can end on, start from, or cross another one', () => {
  const up = lift(at(2000, 2900), at(2000, 1500));
  const main = slope(at(2000, 1500), at(2400, 2200), at(2100, 2950));
  const middle = main.path[Math.floor(main.path.length / 2)];
  const joining = slope(at(1990, 1500), at(2150, 1800), middle);
  const leaving = slope(middle, at(2700, 2700), at(2150, 3000));
  const net = buildNetwork(village, [up], [main, joining, leaving]);
  expect(net.problems.size).toBe(0);
  const junction = net.routes.expert.from.find(edges => names(edges).includes(`ski ${leaving.id}`))!;
  expect(names(junction)).toContain(`ski ${main.id}`);

  const a = slope(at(2000, 1500), at(2500, 2500));
  const b = slope(at(2500, 1500), at(2050, 2950));
  const crossed = buildNetwork(village, [up], [a, b]);
  expect(crossed.problems.size).toBe(0);
});

test('beginners stay away from a black slope and from the lift that only leads to it', () => {
  const steep = ramp(0.5);
  const up = { ...planLift(steep, 'chair', at(2000, 2900), at(2000, 2000)), id: 1 };
  const black = { ...planSlope(steep, [at(2000, 2000), at(2050, 2950)]), id: 2 };
  expect(black.color).toBe('black');
  const net = buildNetwork(village, [up], [black]);
  expect(net.routes.beginner.from.flat()).toEqual([]);
  expect(net.routes.expert.from.flat()).toHaveLength(2);
});
