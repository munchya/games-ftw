import { describe, expect, it } from 'vitest';
import { SURFACES } from '../src/data/ride';
import { STRIDE, TRAIL } from '../src/data/trail';
import { Ride, type RideWorld } from '../src/sim/ride';
import { smoothPath } from '../src/sim/slope';
import { type Other, pace, type Stroke, type StrideInput, Strider } from '../src/sim/stride';
import { ramp } from './helpers';

const DT = 1 / 60;
const REST: StrideInput = { left: false, right: false, pole: false, brake: false };
const worldOf = (grade: number): RideWorld => ({ terrain: ramp(Math.abs(grade)), surface: () => ({ ...SURFACES.groomed, bumps: 0, soft: 0, onSlope: 1 }), obstacle: () => null, ramp: () => 0 });

/** On a straight trail that goes up this steeply, or down if it is below 0. */
function on(grade: number): Strider {
  const [from, to] = grade < 0 ? [300, 4700] : [4700, 300];
  const path = smoothPath([{ x: 2500, z: from }, { x: 2500, z: to }]);
  return new Strider(new Ride(worldOf(grade), path[0], path[1], STRIDE.skis), path);
}
type Way = (s: Strider, time: number) => StrideInput;
/** Runs, and keeps `other` going at their own speed. */
function go(s: Strider, seconds: number, way: Way = pace, others: (Other & { at: number; speed: number })[] = []): Stroke[] {
  const strokes: Stroke[] = [];
  for (let i = 0; i < seconds / DT; i++) {
    for (const o of others) o.at += o.speed * DT;
    s.others = others;
    const stroke = s.step(way(s, i * DT), DT);
    if (stroke) strokes.push(stroke);
  }
  return strokes;
}
const someone = (at: number, aside: number, speed: number) => ({ x: 0, z: 0, at, aside, speed });
/** Taps the other leg each so many seconds. */
const each = (beat: number): Way => {
  let next = 0;
  return (s, time) => {
    if (time < next) return REST;
    next += beat;
    return { ...REST, left: s.side > 0, right: s.side < 0 };
  };
};

describe('flow', () => {
  it('grows with good strokes, makes them faster, and goes with a bad one', () => {
    const strider = on(0);
    go(strider, 20);
    expect(strider.flow).toBeGreaterThan(0.95);
    strider.step({ ...REST, left: strider.side > 0, right: strider.side < 0 }, STRIDE.together + 0.01);
    go(strider, 0.1, () => REST);
    strider.step({ ...REST, left: strider.side > 0, right: strider.side < 0 }, DT);
    expect(strider.flow).toBeLessThan(0.6);
  });
});

describe('uphill', () => {
  it('the rhythm is quicker, and keeping the slow one costs speed', () => {
    const [quick, slow] = [on(0.1), on(0.1)];
    go(quick, 30);
    go(slow, 30, each(STRIDE.beat));
    expect(quick.beat).toBeLessThan(STRIDE.beat * 0.8);
    expect(on(0).beat).toBe(STRIDE.beat);
    expect(quick.at).toBeGreaterThan(slow.at * 1.05);
  });
});

describe('changing tracks', () => {
  it('moves one pair of tracks at a time, up to the outer ones, and stays there', () => {
    const strider = on(0);
    go(strider, 5);
    for (const want of [1, 0, -1, -2]) {
      expect(strider.shift(-1)).toBe(true);
      go(strider, 3);
      expect(strider.aside).toBeCloseTo(want * TRAIL.pairs, 1);
    }
    expect(strider.shift(-1)).toBe(false);
    go(strider, 5);
    expect(strider.aside).toBeCloseTo(-TRAIL.tracks, 1);
  });

  it('is no longer done for the player once they did it', () => {
    const strider = on(0);
    go(strider, 10);
    strider.shift(-1);
    const other = someone(strider.at + 40, TRAIL.pairs, 4);
    go(strider, 20, pace, [other]);
    expect(strider.aside).toBeCloseTo(TRAIL.pairs, 1);
    expect(strider.at).toBeLessThan(other.at);
    expect(strider.bumps).toBeGreaterThan(0);
    // Out of the way they go past.
    strider.shift(-1);
    go(strider, 15, pace, [other]);
    expect(strider.at).toBeGreaterThan(other.at);
  });

  it('bumps into someone who is right there, and stays', () => {
    const strider = on(0);
    go(strider, 10);
    const { speed } = strider.ride;
    strider.others = [someone(strider.at + 0.5, TRAIL.pairs, speed)];
    expect(strider.shift(-1)).toBe(false);
    expect(strider.ride.speed).toBeLessThan(speed);
    expect(strider.bumps).toBe(1);
  });
});

describe('behind somebody', () => {
  it('is out of the wind, which saves energy', () => {
    const [alone, behind] = [on(0), on(0)];
    for (const s of [alone, behind]) go(s, 10);
    // As fast as the one behind, so the gap stays.
    behind.shift(-1);
    for (let i = 0; i < 40 / DT; i++) {
      behind.others = [someone(behind.at + 4, behind.aside, behind.ride.speed)];
      behind.step(pace(behind), DT);
      alone.step(pace(alone), DT);
    }
    expect(behind.drafting).toBe(true);
    expect(behind.shelter).toBe(1);
    expect(behind.energy).toBeGreaterThan(alone.energy + 0.05);
    expect(behind.ride.speed).toBeGreaterThan(alone.ride.speed + 0.3);
  });

  it('can stay there without touching anybody', () => {
    const strider = on(0);
    go(strider, 15);
    strider.shift(-1);
    const other = someone(strider.at + 9, TRAIL.pairs, strider.ride.speed - 0.8);
    go(strider, 60, pace, [other]);
    expect(strider.bumps).toBe(0);
    expect(other.at - strider.at).toBeGreaterThan(1);
    expect(other.at - strider.at).toBeLessThan(6);
    expect(strider.flow).toBeGreaterThan(0.9);
  });

  it('shoots past downhill after swinging out', () => {
    const [alone, behind] = [on(-0.06), on(-0.06)];
    go(alone, 25);
    go(behind, 15);
    const other = someone(behind.at + 6, TRAIL.tracks, behind.ride.speed);
    behind.shift(-1);
    behind.shift(1);
    go(behind, 4, pace, [other]);
    expect(behind.shelter).toBeGreaterThan(0.9);
    behind.shift(-1);
    go(behind, 6, pace, [other]);
    expect(behind.at).toBeGreaterThan(other.at);
    expect(behind.bumps).toBe(0);
  });
});

describe('a sprint', () => {
  it('is faster for a few seconds, tires, and needs some energy', () => {
    const [calm, wild] = [on(0), on(0)];
    for (const s of [calm, wild]) go(s, 20);
    expect(wild.sprint()).toBe(true);
    expect(wild.sprint()).toBe(false);
    for (const s of [calm, wild]) go(s, STRIDE.sprint.seconds);
    expect(wild.ride.speed).toBeGreaterThan(calm.ride.speed * 1.1);
    expect(wild.energy).toBeLessThan(calm.energy - 0.08);
    expect(wild.sprinting).toBeLessThan(0.05);
    wild.energy = 0.1;
    expect(wild.sprint()).toBe(false);
  });

  it('is no way to ski a whole race', () => {
    const [calm, wild] = [on(0), on(0)];
    go(calm, 200);
    let last = 0;
    go(wild, 200, s => {
      if (s.sprint()) last = s.energy;
      return pace(s);
    });
    expect(last).toBeLessThan(0.3);
    expect(wild.energy).toBeLessThan(calm.energy - 0.4);
    expect(wild.at).toBeLessThan(calm.at * 1.08);
  });
});

describe('a sharp bend', () => {
  /** Flat, 200 m straight, a quarter turn to the left or right in 14 m, and 200 m on. One point each meter. */
  const around = (side: -1 | 1) => {
    const path = [{ x: 2500, z: 2500, at: 0 }];
    for (let at = 1; at <= 414; at++) {
      const angle = -side * (Math.PI / 2) * Math.min(1, Math.max(0, (at - 200) / 14));
      const last = path[at - 1];
      path.push({ x: last.x + Math.sin(angle), z: last.z + Math.cos(angle), at });
    }
    return new Strider(new Ride(worldOf(0), path[0], path[1], STRIDE.skis), path);
  };
  const lap = (side: -1 | 1, way: Way) => {
    const strider = around(side);
    let [time, wide, steps] = [0, 0, 0];
    const seen = new Set<number>();
    for (; strider.at < 330 && time < 120; time += DT) {
      if (strider.step(way(strider, time), DT) === 'step') steps++;
      if (strider.bend) seen.add(strider.bend.side);
      if (strider.sliding) wide += DT;
    }
    return { time, wide, steps, seen: [...seen], falls: strider.ride.falls };
  };
  const deaf: Way = s => ({ ...REST, left: !s.bend && s.ready && s.side > 0, right: !s.bend && s.ready && s.side < 0 });

  it.each([-1, 1] as const)('to side %i is faster with steps of the inside leg', side => {
    const [good, bad] = [lap(side, pace), lap(side, deaf)];
    expect(good.seen).toEqual([side]);
    expect(good.steps).toBeGreaterThan(1);
    expect(good.wide).toBeLessThan(0.2);
    expect(bad.wide).toBeGreaterThan(0.2);
    expect(good.time).toBeLessThan(bad.time - 0.5);
    expect(bad.falls + good.falls).toBe(0);
  });
});
