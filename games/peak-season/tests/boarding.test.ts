import { type BufferGeometry, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { LIFTS, type LiftType } from '../src/data/lifts';
import { GlideIn, liftPace, pilot, wayIn, wayOut, wayText } from '../src/sim/boarding';
import { planLift } from '../src/sim/lift';
import { LiftLine } from '../src/sim/liftline';
import { Ride, type RideWorld } from '../src/sim/ride';
import { distance, type Point } from '../src/sim/terrain';
import { cabin, chair, farCarrier, farStation, farTower, station, tower } from '../src/view/liftshapes';
import { solve } from '../src/people/pose';
import { RealLift } from '../src/view/reallift';
import { aboard } from '../src/view/skiers';
import { SCALE } from '../src/view/world';
import { kopaonik, ramp } from './helpers';

const low = { x: 2000, z: 3000 };
const high = { x: 2300, z: 2200 };
const TYPES: LiftType[] = ['button', 'chair', 'fast', 'gondola'];
const land = ramp(0.2);
const lineOf = (type: LiftType) => new LiftLine(land, planLift(land, type, low, high));

test.each(TYPES)('the cable of a %s runs in one piece around both wheels', type => {
  for (const line of [lineOf(type), new LiftLine(kopaonik(), planLift(kopaonik(), type, { x: 2003, z: 3005 }, { x: 2700, z: 3100 }))]) {
    const { length } = line.plan;
    for (const down of [false, true]) {
      let last = line.spot(0, down);
      for (let s = 0.5; s <= length; s += 0.5) {
        const now = line.spot(s, down);
        expect(distance(now, last)).toBeLessThan(0.62);
        expect(Math.abs(now.y - last.y)).toBeLessThan(1.1);
        expect(Math.cos(now.turn - last.turn)).toBeGreaterThan(0.9);
        last = now;
      }
      const other = line.spot(0, !down);
      expect(distance(other, last)).toBeLessThan(0.6);
      expect(other.y).toBeCloseTo(last.y, 0);
    }
  }
});

test.each(TYPES)('nobody who rides a %s touches the snow', type => {
  const line = new LiftLine(kopaonik(), planLift(kopaonik(), type, { x: 2003, z: 3005 }, { x: 2700, z: 3100 }));
  for (let s = 0; s <= line.plan.length; s += 2) {
    const at = line.spot(s);
    expect(at.y - line.size.drop - kopaonik().height(at.x, at.z)).toBeGreaterThan(0.2);
  }
});

test.each(TYPES)('chairs of a %s never stand still or go back', type => {
  const line = lineOf(type);
  const { length } = line.plan;
  let last = line.pass(0);
  expect(last).toBeCloseTo(0);
  for (let s = 0.5; s <= length; s += 0.5) {
    const now = line.pass(s);
    expect(now - last).toBeGreaterThan(0.1);
    expect(now - last).toBeLessThan(0.7);
    last = now;
  }
  expect(line.pass(length)).toBeCloseTo(length);
});

test('a lift takes whoever skis in slowly from its right side', () => {
  const line = lineOf('chair');
  const at = (right: number, up: number, speed = 6) => line.takes({ ...line.at(right, up), speed });
  expect(at(line.size.half, 0)).toBe(true);
  expect(at(line.size.half + 5, 2)).toBe(true);
  expect(at(line.size.half + 5, 2, 20)).toBe(false);
  // Not from the left, from under the lift, or far away.
  expect(at(-line.size.half, 0)).toBe(false);
  expect(at(0, 0)).toBe(false);
  expect(at(line.size.half, 30)).toBe(false);
  expect(at(line.size.half + 30, 0)).toBe(false);
  const { right, up } = line.where(line.at(4, 50));
  expect([right, up]).toEqual([expect.closeTo(4), expect.closeTo(50)]);
});

test.each(TYPES)('the seat of a %s is where the player waits, and lets them off at the top', type => {
  const plan = planLift(land, type, low, high);
  const real = new RealLift(land, plan, 1);
  const { line } = real;
  const still = () => 0;
  const even = real.next(50);
  expect(real.place(even).toLoad).toBeGreaterThan(0);
  let last = real.seat(even, false, 50, new Map(), still);
  expect(last.sit).toBe(0);
  expect(distance({ x: last.at.x / SCALE, z: last.at.z / SCALE }, line.boarding)).toBeLessThan(0.5);
  const { speed } = LIFTS[type];
  let sat = 0;
  for (let t = 50; ; t += 0.002) {
    const now = even + (t - 50) * speed * 7;
    if (real.place(now).toEnd <= 0) break;
    const seat = real.seat(now, false, t, new Map(), still);
    // Nobody jumps to another chair, or from the snow to their seat.
    expect(Math.hypot(seat.at.x - last.at.x, seat.at.z - last.at.z) / SCALE).toBeLessThan(0.35);
    sat = Math.max(sat, seat.sit ?? 0);
    last = seat;
  }
  expect(sat).toBe(type === 'button' ? 0 : 1);
  expect(last.sit).toBeLessThan(0.1);
  expect(distance({ x: last.at.x / SCALE, z: last.at.z / SCALE }, line.leaving)).toBeLessThan(0.8);
});

test('the glide to the chair ends on the spot and looks up the lift, wherever it began', () => {
  const line = lineOf('chair');
  for (const [right, up, heading, speed] of [[6, 4, line.angle + Math.PI, 8], [9, -6, line.angle - 1, 3], [2, -1, line.angle, 0]]) {
    const from = { ...line.at(right, up), heading, speed };
    const glide = new GlideIn(from, line.boarding, line.angle);
    let last: Point = from;
    while (glide.left > 0) {
      const now = glide.step(1 / 60);
      expect(distance(now, last)).toBeLessThan(0.35);
      last = now;
    }
    for (let i = 0; i < 30; i++) glide.step(1 / 60);
    expect(distance(last, line.boarding)).toBeLessThan(0.05);
    expect(Math.cos(glide.turn - line.angle)).toBeGreaterThan(0.95);
  }
});

/** Around most stations the ground is almost flat. */
const flat = ramp(0.08);
const world = (obstacle: RideWorld['obstacle'] = () => null): RideWorld => ({ terrain: flat, surface: () => ({ friction: 0.04, grip: 7, bumps: 0, soft: 0, onSlope: 1 }), obstacle, ramp: () => 0 }) as unknown as RideWorld;

test.each([[-60, 90], [5, 90], [60, 60], [-30, 10], [-30, -40]])('skis to the lift without help from %d meters beside and %d above it', (right, up) => {
  const line = new LiftLine(flat, planLift(flat, 'chair', low, high));
  const from = line.at(right, up);
  // A tree on the way.
  const middle = { x: (from.x + line.entry.x) / 2, z: (from.z + line.entry.z) / 2 };
  const tree = (p: Point) => (distance(p, middle) < 2 ? { ...middle, r: 2 } : null);
  const ride = new Ride(world(tree), from, line.at(right, up - 10));
  let t = 0;
  for (; t < 60 && !line.takes(ride); t += 1 / 60) {
    const go = pilot(ride, wayIn(line, ride), 5, p => tree(p) !== null);
    ride.step({ ...go, tuck: false, jump: false }, 1 / 60);
  }
  expect(t).toBeLessThan(40);
  expect(ride.falls).toBe(0);
});

test('the last meters to a chair are skied in a clean curve, never sideways, on the spot or faster than it allows', () => {
  for (const type of ['chair', 'gondola'] as const) for (const [right, up, heading, speed] of [[9, 6.5, Math.PI, 9], [7, 6, Math.PI - 0.6, 12], [11, 1, 1.5, 6], [3, -7, 0.1, 5], [5, -6, 0.8, 0], [8, 0, -0.5, 3]]) {
    const line = lineOf(type);
    const from = { ...line.at(right, up), heading: line.angle + heading, speed };
    const glide = new GlideIn(from, line.boarding, line.angle);
    expect(glide.seconds).toBeLessThan(7.5);
    let last: Point & { turn: number } = { x: from.x, z: from.z, turn: from.heading };
    while (glide.left > 0) {
      const { x, z } = glide.step(1 / 60);
      const now = { x, z, turn: glide.turn };
      const far = distance(now, last);
      if (far > 0.005) expect(Math.cos(Math.atan2(x - last.x, z - last.z) - (now.turn + last.turn) / 2)).toBeGreaterThan(0.999);
      expect(Math.abs(now.turn - last.turn)).toBeLessThan(0.15);
      expect(far * 60).toBeLessThan(Math.max(5, speed + 0.1));
      // Away from the big wheel and what it stands on.
      const at = line.where(now);
      expect(at.right).toBeGreaterThan(0.8);
      last = now;
    }
  }
});

test('the lift hurries for the player, but not before they are there, and is gentle at both ends', () => {
  const pace = (toLoad: number, toEnd: number, wait = 0, since = 0) => liftPace('chair', 1200, 2.5, { toLoad, toEnd, wait, since });
  expect(pace(20, 1200, 2)).toBeLessThanOrEqual(10);
  expect(pace(2, 1200, 2)).toBeLessThanOrEqual(1);
  expect(pace(0.5, 1200)).toBeLessThan(3);
  expect(pace(0, 1200, 0, 1)).toBeCloseTo(2.5);
  expect(pace(-400, 700, 0, 30)).toBeGreaterThan(30);
  expect(pace(-1190, 5, 0, 60)).toBeCloseTo(2.5);
});

test.each([[-1, 0.08], [1, 0.08], [-1, 0.25], [1, 0.25]])('skis around the station at the top to a slope on either side (%d), however steep it is (%d)', (side, steep) => {
  const hill = ramp(steep);
  const line = new LiftLine(hill, planLift(hill, 'chair', low, high));
  const { length } = line.plan;
  const ride = new Ride({ ...world(), terrain: hill }, line.leaving, line.at(0, 0));
  ride.from(line.leaving, line.angle, 3.5);
  const goal = line.at(side * 20, length - 40);
  let t = 0;
  for (; t < 40 && distance(ride, goal) > 10; t += 1 / 60) {
    ride.step({ ...pilot(ride, wayOut(line, ride, goal), 7, () => false), tuck: false, jump: false }, 1 / 60);
    const { right, up } = line.where(ride);
    // Chairs hang low here, and the wheel turns.
    if (t > 2.5) expect(Math.abs(right) < line.size.half + 1 && up > length - 15 && up < length + line.size.half + 0.5).toBe(false);
  }
  expect(t).toBeLessThan(20);
});

test.each(['fast', 'gondola'] as const)('the cable of a %s lift stays level until it is out of the station', type => {
  const terrain = ramp(0.2);
  const line = new LiftLine(terrain, planLift(terrain, type, { x: 2000, z: 3000 }, { x: 2000, z: 2000 }));
  for (let done = line.quarter; line.where(line.spot(done)).up < 12.9; done += 0.5) {
    const at = line.spot(done);
    expect(at.y - terrain.height(at.x, at.z)).toBeCloseTo(line.size.high, 3);
  }
});

test('draws lifts far away from fewer pieces', () => {
  const count = (shape: BufferGeometry) => shape.getAttribute('position').count;
  for (const type of ['chair', 'fast', 'gondola'] as const) {
    expect(count(farCarrier(type))).toBeLessThan(count(type === 'gondola' ? cabin() : chair(type)) / 4);
    expect(count(farTower(type))).toBeLessThan(count(tower(type)) / 4);
    expect(count(farStation(type))).toBeLessThan(count(station(type).solid) / 4);
  }
});

test.each((['chair', 'fast'] as const).flatMap(type => [0.05, 0.2, 0.35, 0.5].flatMap(steep => [0, 0.24].map(snow => [type, steep, snow] as const))))('skis of people on a %s stay on top of the snow, on a hill that rises %s with %s m of snow', (type, steep, snow) => {
  const hill = ramp(steep);
  const real = new RealLift(hill, planLift(hill, type, { x: 2000, z: 3000 }, { x: 2000, z: 2400 }), 1);
  real.lay(() => snow);
  let lowest = Infinity;
  for (const gear of ['skis', 'board'] as const) for (let done = real.line.load - 1; done < real.line.unload + 1; done += done < 60 || done > 540 ? 0.4 : 15) {
    // At a time when a chair is right here.
    const even = done;
    const time = (((even % real.spacing) / LIFTS[type].speed) / 7);
    const seat = real.seat(even, false, time, new Map(), () => 0);
    const at = { x: seat.at.x / SCALE, z: seat.at.z / SCALE };
    const root = aboard(seat, seat.floor ?? real.floor(at), Math.atan(steep));
    const pose = solve({ gear, low: 0.05, lean: 0, sit: seat.sit, rest: seat.rest });
    for (const { at: foot, turn } of gear === 'board' ? [pose.board!] : pose.feet) for (const along of [-0.75, 0, 0.9]) {
      const tip = new Vector3(0, 0, along * (gear === 'board' ? 0.8 : 1)).applyQuaternion(turn).add(foot).applyMatrix4(root);
      const ground = hill.height(tip.x / SCALE, tip.z / SCALE) + snow;
      lowest = Math.min(lowest, tip.y / SCALE - ground);
    }
  }
  expect(lowest).toBeGreaterThan(-0.03);
});

test('tells the way to the entrance as the skier sees it', () => {
  const line = lineOf('chair');
  const text = (right: number, up: number, heading: number) => wayText(line, { ...line.at(right, up), heading, speed: 5 });
  // Coming down above the entrance but too close to the lift, it is on the left.
  expect(text(5, 14, line.angle + Math.PI - 0.6)).toMatch(/^← Lift entrance/);
  expect(text(25, -3, line.angle)).toMatch(/^← /);
  expect(text(25, -3, line.angle + Math.PI)).toMatch(/→$/);
  expect(text(6, -40, line.angle)).toMatch(/^↑ .*40 m|^↑ .*35 m/);
  expect(text(6, -40, line.angle + Math.PI)).toMatch(/behind you$/);
});

test.each(TYPES)('the marked ways to a %s end where it takes the player', type => {
  const line = lineOf(type);
  for (const lane of line.lanes) {
    expect(line.takes({ ...lane[lane.length - 1], speed: 6 })).toBe(true);
    expect(line.takes({ ...lane[0], speed: 6 })).toBe(false);
  }
});
