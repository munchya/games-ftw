import { describe, expect, it } from 'vitest';
import type { MountainId } from '../src/data/mountains';
import { SURFACES } from '../src/data/ride';
import { STRIDE, TRAIL } from '../src/data/trail';
import { closest } from '../src/sim/network';
import { Resort } from '../src/sim/resort';
import { Ride, type RideWorld, rideWorld } from '../src/sim/ride';
import { along, type PathPoint, smoothPath } from '../src/sim/slope';
import { pace, setOff, type StrideInput, Strider, type Stroke } from '../src/sim/stride';
import { distance } from '../src/sim/terrain';
import { ramp, real } from './helpers';
import { LOOPS } from './trails';

const DT = 1 / 60;
const REST: StrideInput = { left: false, right: false, pole: false, brake: false };
const mountains = Object.keys(LOOPS) as MountainId[];

/** On a straight trail that goes up this steeply, or down if it is below 0. */
function on(grade: number): Strider {
  const world: RideWorld = { terrain: ramp(Math.abs(grade)), surface: () => ({ ...SURFACES.groomed, bumps: 0, soft: 0, onSlope: 1 }), obstacle: () => null, ramp: () => 0 };
  const [from, to] = grade < 0 ? [300, 4700] : [4700, 300];
  const path = smoothPath([{ x: 2500, z: from }, { x: 2500, z: to }]);
  return new Strider(new Ride(world, path[0], path[1], STRIDE.skis), path);
}
type Way = (strider: Strider, time: number) => Partial<StrideInput>;
const rhythm: Way = s => (s.ready ? { [s.side < 0 ? 'right' : 'left']: true } : {});
const every = (seconds: number): Way => {
  let next = 0;
  return (s, time) => {
    if (time < next) return {};
    next += seconds;
    return { [s.side < 0 ? 'right' : 'left']: true };
  };
};
const poling: Way = () => ({ pole: true });
const still: Way = () => ({});
function go(strider: Strider, seconds: number, way: Way): { speed: number; strokes: Stroke[] } {
  const strokes: Stroke[] = [];
  const steps = Math.round(seconds / DT);
  let half = strider.at;
  for (let i = 0; i < steps; i++) {
    if (i === Math.floor(steps / 2)) half = strider.at;
    const stroke = strider.step({ ...REST, ...way(strider, i * DT) }, DT);
    if (stroke) strokes.push(stroke);
  }
  return { speed: (strider.at - half) / ((steps - Math.floor(steps / 2)) * DT), strokes };
}

describe('striding', () => {
  it('flat, in rhythm: 7.5 to 9.5 m/s', () => {
    const strider = on(0);
    const { speed, strokes } = go(strider, 40, rhythm);
    expect(speed).toBeGreaterThan(7.5);
    expect(speed).toBeLessThan(9.5);
    expect(new Set(strokes)).toEqual(new Set(['good']));
    expect(strider.style).toBe('stride');
  });

  it('flat, double poling: 6 to 8 m/s, and more tiring than striding', () => {
    const [stride, pole] = [on(0), on(0)];
    const { speed: fast } = go(stride, 40, rhythm);
    const { speed } = go(pole, 40, poling);
    expect(speed).toBeGreaterThan(6);
    expect(speed).toBeLessThan(Math.min(8, fast));
    expect(pole.energy).toBeLessThan(stride.energy);
    expect(pole.style).toBe('pole');
  });

  it('hammering every 0.15 s is slower than rhythm after 20 s, and empty before 45 s', () => {
    const [steady, wild] = [on(0), on(0)];
    const hammer = every(0.15);
    go(steady, 20, rhythm);
    go(wild, 20, hammer);
    expect(wild.at).toBeLessThan(steady.at);
    let time = 20;
    for (; wild.energy > 0.01 && time < 60; time += DT) wild.step({ ...REST, ...hammer(wild, time) }, DT);
    expect(time).toBeLessThan(45);
  });

  it('an 8% climb in rhythm: 3.5 to 5.5 m/s, and faster than double poling', () => {
    const { speed } = go(on(0.08), 30, rhythm);
    expect(speed).toBeGreaterThan(3.5);
    expect(speed).toBeLessThan(5.5);
    expect(go(on(0.08), 30, poling).speed).toBeLessThan(speed);
  });

  it('climbs 18% with no energy left, at 1.2 m/s or more', () => {
    for (const [way, least] of [[rhythm, 1.2], [poling, 0.5]] as const) {
      const strider = on(TRAIL.steepest);
      strider.energy = 0;
      expect(go(strider, 40, way).speed).toBeGreaterThan(least);
      expect(strider.energy).toBeLessThan(0.05);
    }
  });

  it('tucks down 8% at 12 to 17 m/s, and is rested after 40 s', () => {
    const strider = on(-0.08);
    strider.energy = 0.2;
    const { speed } = go(strider, 40, poling);
    expect(speed).toBeGreaterThan(12);
    expect(speed).toBeLessThan(17);
    expect(strider.style).toBe('tuck');
    expect(strider.energy).toBeGreaterThan(0.9);
  });

  it('stops when nobody does anything, and never slides backwards', () => {
    for (const grade of [0, 0.08, 0.18]) {
      const strider = on(grade);
      go(strider, 10, rhythm);
      let last = strider.at;
      for (let i = 0; i < 90 * 60; i++) {
        strider.step(REST, DT);
        expect(strider.at).toBeGreaterThanOrEqual(last - 1e-6);
        last = strider.at;
      }
      expect(strider.ride.speed).toBeLessThan(0.05);
      expect(strider.style).toBe('glide');
      // And from standing it goes on at once.
      go(strider, 5, rhythm);
      expect(strider.at).toBeGreaterThan(last + 5);
    }
  });

  it('gives nothing for the same side twice, and little for an early stroke', () => {
    const strider = on(0);
    go(strider, 10, rhythm);
    go(strider, STRIDE.together, still);
    const { side } = strider;
    const again = { ...REST, [side < 0 ? 'left' : 'right']: true };
    expect(strider.step(again, DT)).toBe('same');
    expect(strider.side).toBe(side);
    expect(go(strider, STRIDE.beat + 0.3, still).strokes).toEqual([]);
    expect(strider.step({ ...REST, [side < 0 ? 'right' : 'left']: true }, DT)).toBe('late');
    go(strider, STRIDE.together, still);
    expect(strider.step({ ...REST, [side < 0 ? 'left' : 'right']: true }, DT)).toBe('early');
    expect(strider.side).toBe(side);
  });

  it('takes both sides at once as one stroke', () => {
    const strider = on(0);
    const { strokes, speed } = go(strider, 40, s => (s.ready ? { left: true, right: true } : {}));
    expect(new Set(strokes)).toEqual(new Set(['good']));
    expect(speed).toBeGreaterThan(7.5);
  });

  it.each([1, 2, 3, 4])('takes both sides as one stroke when one comes %i pictures after the other', gap => {
    for (const first of ['left', 'right'] as const) {
      const strider = on(0);
      const beat = Math.round(STRIDE.beat / DT);
      const second = first === 'left' ? 'right' : 'left';
      const { strokes, speed } = go(strider, 30, (_, time) => {
        const i = Math.round(time / DT) % beat;
        return i === 0 ? { [first]: true } : i === gap ? { [second]: true } : {};
      });
      expect(strokes).not.toContain('early');
      expect(speed).toBeGreaterThan(7);
      expect(strider.energy).toBeGreaterThan(0.8);
    }
  });

  it('starts with either leg, and goes on with either after a long glide', () => {
    for (const first of ['left', 'right'] as const) {
      const strider = on(0);
      expect(strider.step({ ...REST, [first]: true }, DT)).toBe('good');
      expect(strider.side).toBe(first === 'left' ? -1 : 1);
      go(strider, STRIDE.beat * 3 + 0.1, still);
      expect(strider.step({ ...REST, [first]: true }, DT)).toBe('good');
      expect(strider.side).toBe(first === 'left' ? -1 : 1);
    }
  });

  it('goes around the towers of a lift', () => {
    for (const aside of [-TRAIL.tracks, 0, TRAIL.tracks]) {
      for (const way of [rhythm, poling]) {
        const tower = { x: 2500 + aside, z: 600 };
        const hit = (p: { x: number; z: number }) => (distance(p, tower) < 0.9 ? { ...tower, r: 0.9 } : null);
        const world: RideWorld = { terrain: ramp(way === poling ? 0.08 : 0), surface: () => ({ ...SURFACES.groomed, bumps: 0, soft: 0, onSlope: 1 }), obstacle: hit, ramp: () => 0, towers: [tower] };
        const path = smoothPath([{ x: 2500, z: 300 }, { x: 2500, z: 4700 }]);
        const strider = new Strider(new Ride(world, { x: 2500 - TRAIL.tracks, z: 300 }, { x: 2500 - TRAIL.tracks, z: 310 }, STRIDE.skis), path);
        let near = Infinity;
        for (let i = 0; i < 60 * 60; i++) {
          strider.step({ ...REST, ...way(strider, i * DT) }, DT);
          near = Math.min(near, distance(strider.ride, tower));
        }
        expect(strider.at).toBeGreaterThan(350);
        expect(near).toBeGreaterThan(1.2);
      }
    }
  });

  it('stops soon when braking', () => {
    const strider = on(-0.08);
    go(strider, 20, poling);
    go(strider, 5, () => ({ brake: true }));
    expect(strider.ride.speed).toBeLessThan(0.05);
  });

  describe.each(mountains)('on %s', id => {
    const { mountain, terrain, land } = real(id);
    const resort = new Resort(terrain, mountain.village, 1, 'bluebird', { mountain, land });
    resort.addTrail(LOOPS[id].map(([x, z]) => ({ x, z })));
    const [trail] = resort.trails;
    const start = (at = 0) => new Strider(new Ride(rideWorld(resort, () => null), along(trail.path, at), along(trail.path, at + 5), STRIDE.skis), trail.path, at);

    it('stays within 4 m of the middle, and counts laps', () => {
      const strider = start();
      let [last, far, time] = [0, 0, 0];
      for (; strider.at < trail.length * 2 && time < 1500; time += DT) {
        strider.step(pace(strider), DT);
        expect(Math.abs(strider.at - last)).toBeLessThan(1);
        last = strider.at;
        far = Math.max(far, closest(trail.path, strider.ride).away);
      }
      expect(far).toBeLessThan(4);
      expect(strider.at).toBeGreaterThanOrEqual(trail.length * 2);
      expect(strider.ride.falls).toBe(0);
      // A lap takes a few minutes.
      expect(time / 2).toBeGreaterThan(150);
      expect(time / 2).toBeLessThan(420);
    });
  });

  it('knows its way where a trail crosses itself', () => {
    const world: RideWorld = { terrain: ramp(0), surface: () => ({ ...SURFACES.groomed, bumps: 0, soft: 0, onSlope: 1 }), obstacle: () => null, ramp: () => 0 };
    const eight: PathPoint[] = smoothPath([[2000, 2000], [2500, 2500], [2700, 2250], [2500, 2000], [2000, 2500], [1800, 2250], [2000, 2000]].map(([x, z]) => ({ x, z })));
    const strider = new Strider(new Ride(world, eight[0], eight[1], STRIDE.skis), eight);
    let last = 0;
    const length = eight[eight.length - 1].at;
    for (let time = 0; strider.at < length * 2 && time < 1500; time += DT) {
      strider.step(pace(strider), DT);
      expect(Math.abs(strider.at - last)).toBeLessThan(1);
      last = strider.at;
    }
    expect(strider.at).toBeGreaterThanOrEqual(length * 2);
  });

  describe('and others', () => {
    /** Meters to the right of the middle. The trail runs toward +z, so right is -x. */
    const aside = (s: Strider) => 2500 - s.ride.x;
    const setup = () => {
      const strider = on(-0.0001);
      go(strider, 12, rhythm);
      return strider;
    };

    it('skis in the tracks on the right', () => {
      expect(aside(setup())).toBeCloseTo(TRAIL.tracks, 1);
    });

    it('passes someone slower in the middle, and comes back into the tracks', () => {
      const strider = setup();
      const other = { x: 2500 - TRAIL.tracks, z: strider.ride.z + 40 };
      strider.others = [other];
      let [near, middle] = [Infinity, Infinity];
      for (let i = 0; i < 60 * 20; i++) {
        other.z += 3 * DT;
        strider.step(pace(strider), DT);
        near = Math.min(near, distance(strider.ride, other));
        middle = Math.min(middle, Math.abs(aside(strider)));
      }
      expect(strider.ride.z).toBeGreaterThan(other.z + 20);
      expect(near).toBeGreaterThan(1.8);
      expect(middle).toBeLessThan(0.6);
      expect(aside(strider)).toBeCloseTo(TRAIL.tracks, 1);
    });

    it('takes the tracks on the left when the middle is taken, too', () => {
      const strider = setup();
      const others = [TRAIL.tracks, 0].map(a => ({ x: 2500 - a, z: strider.ride.z + 30 }));
      strider.others = others;
      let near = Infinity;
      for (let i = 0; i < 60 * 12; i++) {
        for (const o of others) o.z += 3 * DT;
        strider.step(pace(strider), DT);
        near = Math.min(near, ...others.map(o => distance(strider.ride, o)));
      }
      expect(near).toBeGreaterThan(1.8);
    });
  });

  it('counts the strokes of legs and of poles', () => {
    const strider = on(0);
    const legs = go(strider, 10, rhythm).strokes.length;
    expect(strider.strokes).toBe(legs);
    const poles = go(strider, 10, poling).strokes.length;
    expect([strider.strokes, strider.polings]).toEqual([legs, poles]);
  });

  it('sets off in the tracks, where nothing stands in the way', () => {
    const { path } = { path: smoothPath([{ x: 2500, z: 300 }, { x: 2500, z: 4700 }]) };
    const [free, ahead, at] = setOff(path);
    expect(at).toBe(0);
    expect(free.x).toBeCloseTo(2500 - TRAIL.tracks, 3);
    expect(ahead.z).toBeGreaterThan(free.z + 5);
    const [, , later] = setOff(path, p => p.z < 320);
    expect(later).toBeGreaterThanOrEqual(20);
    expect(later).toBeLessThan(24);
  });
});
