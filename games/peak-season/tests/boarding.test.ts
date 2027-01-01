import { type BufferGeometry, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { LIFTS, type LiftType } from '../src/data/lifts';
import { GlideIn, liftPace, pilot, wayIn, wayOut, wayText } from '../src/sim/boarding';
import { planLift } from '../src/sim/lift';
import { LiftLine } from '../src/sim/liftline';
import { Ride, type RideWorld } from '../src/sim/ride';
import { distance, type Point } from '../src/sim/terrain';
import { firstIn, waitingAt } from '../src/sim/waiting';
import { cabin, chair, farCarrier, farStation, farTower, station, tower } from '../src/view/liftshapes';
import { solve } from '../src/people/pose';
import { RealLift } from '../src/view/reallift';
import { aboard, later } from '../src/view/skiers';
import { Swing } from '../src/view/swing';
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
  expect(at(line.size.half + 13, 2)).toBe(true);
  expect(at(line.size.half + 13, 2, 20)).toBe(false);
  // Not from the left, from under the lift, or far away.
  expect(at(-line.size.half, 0)).toBe(false);
  expect(at(0, 0)).toBe(false);
  expect(at(line.size.half, 30)).toBe(false);
  expect(at(line.size.half + 30, 0)).toBe(false);
  // Nor through the map board and the rope.
  expect(at(line.size.half + 11, -12)).toBe(false);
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
  expect(distance({ x: last.at.x / SCALE, z: last.at.z / SCALE }, line.boarding)).toBeLessThan(1.1);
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
  expect(distance({ x: last.at.x / SCALE, z: last.at.z / SCALE }, line.leaving)).toBeLessThan(1.3);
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
  expect(pace(20, 1200, 2)).toBeLessThanOrEqual(14);
  // It waits behind the wheel until they are past it.
  expect(pace(8.5, 1200, 2)).toBeLessThan(0.1);
  expect(pace(6, 1200, 2)).toBeLessThan(0.1);
  expect(pace(8.5, 1200, 0)).toBeLessThan(4);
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
  expect(text(18, -40, line.angle)).toMatch(/^↑ .*40 m|^↑ .*35 m/);
  expect(text(18, -40, line.angle + Math.PI)).toMatch(/behind you$/);
});

test.each(TYPES)('whoever skis to the entrance of a %s is led through the ticket gate, around the corner and onto the carpet', type => {
  const line = lineOf(type);
  const R = line.size.half;
  for (const [right, up, heading, speed] of [[13, 3.5, Math.PI, 12], [16, 0, Math.PI - 0.4, 8], [17, -6, Math.PI / 2, 6], [15, -12, 0.3, 4], [14.5, -11, 1, 0], [12.5, 3, Math.PI, 5]]) {
    const from = { ...line.at(R + right, up), heading: line.angle + heading, speed };
    expect(line.outside(from)).toBe(true);
    expect(line.takes(from)).toBe(true);
    const glide = new GlideIn(from, line.boarding, line.angle, line.gate);
    expect(glide.seconds).toBeLessThan(11);
    let [near, last, t]: [number, Point, number] = [Infinity, from, 0];
    for (; glide.left > 0; t += 1 / 60) {
      const now = { ...glide.step(1 / 60) };
      expect(distance(now, last)).toBeLessThan(Math.max(7, speed + 0.1) / 60);
      near = Math.min(near, distance(now, line.gate));
      const at = line.where(now);
      // Inside they stay in their lane.
      if (near < 0.1 && at.right < R + 10 && at.right > R + 4) expect(Math.abs(at.up + 5.4)).toBeLessThan(0.45);
      last = now;
    }
    expect(near).toBeLessThan(0.1);
    expect(distance(last, line.boarding)).toBeLessThan(0.05);
  }
});

test('nobody skis through the net beside the chairs, and it hurts nobody', () => {
  const line = new LiftLine(flat, planLift(flat, 'chair', low, high));
  const soft = (p: Point) => {
    const out = line.caught(p);
    return out && { ...p, r: 0, nx: out.x, nz: out.z, soft: true };
  };
  const ride = new Ride(world(soft), line.at(line.size.half + 9, 14), line.at(line.size.half + 5, -4));
  for (let i = 0; i < 240; i++) {
    const was = line.where(ride);
    ride.step({ steer: 0, tuck: false, brake: false, jump: false }, 1 / 60);
    const now = line.where(ride);
    if (was.up > -0.4 && now.up < 4) expect(now.right).toBeGreaterThan(line.size.half + 5);
  }
  expect(ride.falls).toBe(0);
});

test('people wait in the lanes beside the one for the player', () => {
  const line = lineOf('fast');
  const spots = Array.from({ length: 24 }, (_, k) => line.where(line.waiting(k)));
  for (const [i, a] of spots.entries()) {
    expect(a.up).toBeLessThan(-6.3);
    for (const b of spots.slice(i + 1)) expect(Math.hypot(a.right - b.right, a.up - b.up)).toBeGreaterThan(1.1);
  }
});

test('the camera keeps its direction when somebody turns around on the way', () => {
  const swing = new Swing();
  const shot = (angle: number) => ({ eye: new Vector3(Math.sin(angle) * 5, 2, Math.cos(angle) * 5), aim: new Vector3(), roll: 0, wide: 60 });
  swing.step(shot(0), new Vector3(), 0);
  swing.begin(2, new Vector3());
  let last = new Vector3(0, 2, 5);
  for (let i = 0; i < 180; i++) {
    const { eye } = swing.step(shot(2.6 + i * 0.01), new Vector3(), 1 / 60);
    expect(eye.distanceTo(last)).toBeLessThan(0.3);
    last = eye.clone();
  }
});

test('whoever skis by itself does not brake and let go in turns', () => {
  const ride = new Ride(world(), low, { x: 2000, z: 3100 });
  let changes = 0;
  let was = false;
  for (let i = 0; i < 360; i++) {
    const go = pilot(ride, { x: 2000, z: 3200 }, 4, () => false);
    if (go.brake !== was) changes++;
    was = go.brake;
    ride.step({ ...go, tuck: false, jump: false }, 1 / 60);
  }
  expect(changes).toBeLessThan(3);
});

test.each(TYPES)('the line in front of a %s moves up smoothly, and each of them ends where the chair comes', type => {
  const real = new RealLift(land, planLift(land, type, low, high), 1);
  const { line } = real;
  const rate = (LIFTS[type].speed * 7) / real.spacing;
  const before = new Map<number, Point>();
  let boarded = 0;
  for (let t = 50; t < 50 + 4 / rate; t += 0.01 / rate) {
    for (const { even, chairs, id } of real.coming(t, 5, 2)) {
      if (chairs <= 0) {
        // They were standing right there a moment ago.
        const was = before.get(id);
        const seat = real.seat(even, false, t, new Map(), () => 0);
        if (was && chairs > -0.011) {
          boarded++;
          expect(distance(was, { x: seat.at.x / SCALE, z: seat.at.z / SCALE })).toBeLessThan(0.7);
        }
        before.delete(id);
        continue;
      }
      const seat = real.seat(even, false, t, new Map(), () => 0);
      const now = waitingAt(line, 1, chairs, 5, { x: seat.at.x / SCALE, z: seat.at.z / SCALE }, real.go);
      const was = before.get(id);
      if (was) expect(distance(was, now)).toBeLessThan(0.75);
      before.set(id, now);
    }
  }
  expect(boarded).toBeGreaterThan(2);
});

test.each([[-6, -32, 0.1], [2, -30, 0], [-20, 30, Math.PI], [20, 30, Math.PI], [35, -3, 1.5], [14, -25, 0]])('from %d meters beside and %d above a lift the skier comes to the gates on a clean way', (right, up, heading) => {
  const line = new LiftLine(flat, planLift(flat, 'gondola', low, high));
  const R = line.size.half;
  const soft = (p: Point) => {
    const out = line.caught(p);
    return out && { ...p, r: 0, nx: out.x, nz: out.z, soft: true };
  };
  const from = line.at(right, up);
  const ride = new Ride(world(soft), from, { x: from.x + Math.sin(line.angle + heading), z: from.z + Math.cos(line.angle + heading) });
  const clean = () => line.takes(ride) && (ride.speed < 1 || !line.outside(ride) || new GlideIn(ride, line.boarding, line.angle, line.gate).winds < 3.9);
  let t = 0;
  for (; t < 60 && !clean(); t += 1 / 60) {
    ride.step({ ...pilot(ride, wayIn(line, ride), 5, () => false), tuck: false, jump: false, climb: true }, 1 / 60);
    const at = line.where(ride);
    // Not between the rope and the gates, where the map board stands.
    expect(at.right > R + 10.2 && at.right < R + 13.6 && at.up > -11 && at.up < -9.9).toBe(false);
  }
  expect(t).toBeLessThan(35);
  expect(line.outside(ride)).toBe(true);
});

/** How deep somebody who stands at a spot is in a chair, in meters. Chairs reach from behind their back to the front edge of the seat. */
const inChair = (real: RealLift, done: number, p: Point): number => {
  const { type } = real.plan;
  const [wide, front] = type === 'fast' ? [1.47, 0.35] : [1.12, 0.22];
  const on = real.line.spot(done);
  const [dx, dz] = [p.x - on.x, p.z - on.z];
  const ahead = dx * Math.sin(on.turn) + dz * Math.cos(on.turn);
  const aside = Math.abs(dx * Math.cos(on.turn) - dz * Math.sin(on.turn));
  // Their legs are this thick.
  return Math.min(wide + 0.13 - aside, front + 0.17 - ahead, ahead + 0.41 + 0.17);
};

test.each((['chair', 'fast'] as const).flatMap(type => [[13, 3.5, Math.PI, 10], [16, 0, Math.PI - 0.4, 8], [17, -6, Math.PI / 2, 6], [15, -12, 0.3, 4]].flatMap(([right, up, turn, speed]) => [0, 0.27, 0.55, 0.8].map(when => [type, right, up, turn, speed, when] as const))))('no chair of a %s goes through the player or those who come along, from %d/%d, %d, %d m/s, %d', (type, right, up, turn, speed, when) => {
  const real = new RealLift(land, planLift(land, type, low, high), 1);
  const { line } = real;
  const own = LIFTS[type].speed;
  let clock = 50 + (when * real.spacing) / (own * 7);
  const begun = clock;
  const from = real.pick(clock);
  const seats = [0, 1, 2].map((_, i, all) => {
    const taken = new Map<string, number>();
    let seat = real.seat(from, false, clock, taken, () => 0);
    for (let k = 0; k < i; k++) seat = real.seat(from, false, clock, taken, () => 0);
    return { x: seat.at.x / SCALE, z: seat.at.z / SCALE, all };
  });
  const me = new GlideIn({ ...line.at(line.size.half + right, up), heading: line.angle + turn, speed }, seats[0], line.angle, line.gate);
  const mates = [1, 2].map(k => ({ glide: new GlideIn(firstIn(line, k), seats[k], line.angle), goes: false }));
  let pace: number = own;
  let t = 0;
  let stood = 0;
  const ends: number[] = [];
  for (; t < 40; t += 1 / 60) {
    const even = from + (clock - begun) * own * 7;
    const { toLoad, toEnd } = real.place(even);
    if (toLoad <= 0) break;
    pace += (liftPace(type, 1000, own, { toLoad, toEnd, wait: me.left, since: 0 }) - pace) * (1 - Math.exp(-6 / 60));
    clock += pace / (own * 7) / 60;
    const people = [me.step(1 / 60), ...mates.map((mate, i) => {
      mate.goes ||= me.left <= mate.glide.seconds - later(i + 1);
      return mate.glide.step(mate.goes ? 1 / 60 : 0);
    })];
    if (me.left === 0) stood += 1 / 60;
    mates.forEach((mate, i) => { if (mate.glide.left === 0) ends[i] ??= t; });
    const now = from + (clock - begun) * own * 7;
    for (let k = -2; k <= 2; k++) {
      const { done } = real.place(now + k * real.spacing);
      if (done > -line.quarter) for (const p of people) expect(inChair(real, done, p)).toBeLessThan(0.04);
    }
    // They don't run into each other either.
    for (const [i, a] of people.entries()) for (const b of people.slice(i + 1)) expect(distance(a, b)).toBeGreaterThan(0.45);
  }
  // Nobody waits for long, and the others are there at about the same time.
  expect(stood).toBeGreaterThan(0.3);
  expect(stood).toBeLessThan(5);
  for (const end of ends) expect(Math.abs(end - (t - stood))).toBeLessThan(1);
  expect(ends).toHaveLength(2);
});
