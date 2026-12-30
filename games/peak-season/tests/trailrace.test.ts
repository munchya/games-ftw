import { describe, expect, it } from 'vitest';
import { LEVEL_NAMES, LEVELS, RACES, TRAIL_KINDS } from '../src/data/race';
import { TRAIL } from '../src/data/trail';
import type { MountainId } from '../src/data/mountains';
import { cleanLap, courseOn, gridOf, Race, raceable, standings, trailCourse } from '../src/sim/race';
import { Resort } from '../src/sim/resort';
import { Ride, rideWorld } from '../src/sim/ride';
import { distance } from '../src/sim/terrain';
import { filmOf, isTrack, trackAt } from '../src/sim/track';
import { pace, type StrideInput, Strider } from '../src/sim/stride';
import { ramp, real } from './helpers';
import { LOOPS } from './trails';

const DT = 1 / 60;
const mountains = Object.keys(LOOPS) as MountainId[];
const places = new Map(mountains.map(id => {
  const { mountain, terrain, land } = real(id);
  const resort = new Resort(terrain, mountain.village, 1, 'bluebird', { mountain, land });
  resort.addTrail(LOOPS[id].map(([x, z]) => ({ x, z })));
  return [id, { resort, trail: resort.trails[0], world: rideWorld(resort, () => null) }] as const;
}));
/** Seconds that someone needs who moves like this. */
function race(id: MountainId, kind: 'sprint' | 'distance', way: (s: Strider, time: number) => StrideInput): Race {
  const { trail, world } = places.get(id)!;
  const course = trailCourse(trail, kind);
  const ride = new Ride(world, ...gridOf(course), RACES[kind].skis);
  const strider = new Strider(ride, course.path, course.start);
  const one = new Race(course, ride, () => strider.at);
  for (let i = 0; !one.done && i < 60 * 1500; i++) {
    strider.step(way(strider, i * DT), DT);
    one.step(ride, DT);
  }
  return one;
}

describe('a race on a trail', () => {
  it.each(mountains)('can be raced on %s', id => {
    const { trail, world } = places.get(id)!;
    for (const [kind, low, high] of [['sprint', 80, 240], ['distance', 240, 660]] as const) {
      expect(raceable(trail, kind)).toBe(true);
      const course = trailCourse(trail, kind);
      const { time, gates } = cleanLap(course, world)!;
      expect(time).toBeGreaterThan(low);
      expect(time).toBeLessThan(high);
      expect(gates).toHaveLength(course.gates.length);
      expect(gates).toEqual([...gates].sort((a, b) => a - b));
    }
  });

  it('counts every lap once, with no false miss', () => {
    const { trail } = places.get('kopaonik')!;
    const course = trailCourse(trail, 'distance');
    const laps = Math.ceil(3000 / trail.length);
    expect(laps).toBe(2);
    const one = race('kopaonik', 'distance', pace);
    expect(one).toMatchObject({ done: true, missed: null });
    expect(one.passed).toHaveLength(course.gates.length);
    expect(one.splits).toHaveLength(2);
    // Two laps are twice the meters, so about twice the time.
    expect(one.time / race('kopaonik', 'sprint', pace).time).toBeGreaterThan(((laps * trail.length) / 1200) * 0.8);
  });

  it('knows which lap it is', () => {
    const { trail, world } = places.get('kopaonik')!;
    const course = trailCourse(trail, 'distance');
    expect(course.laps).toBe(2);
    expect(trailCourse(trail, 'sprint').laps).toBe(1);
    const strider = new Strider(new Ride(world, ...gridOf(course), RACES.distance.skis), course.path);
    const one = new Race(course, strider.ride, () => strider.at);
    const seen: number[] = [];
    for (let i = 0; !one.done && i < 60 * 1500; i++) {
      strider.step(pace(strider), DT);
      one.step(strider.ride, DT);
      if (seen.at(-1) !== one.lap) {
        seen.push(one.lap);
        expect(strider.at).toBeCloseTo((one.lap - 1) * trail.length, 0);
      }
    }
    expect(seen).toEqual([1, 2]);
  });

  it('starts in the tracks', () => {
    for (const { trail } of places.values()) {
      const [grid] = gridOf(trailCourse(trail, 'distance'));
      expect(distance(grid, trail.path[0])).toBeCloseTo(TRAIL.tracks, 1);
    }
  });

  it('has the finish where laps end', () => {
    for (const { trail } of places.values()) {
      const [sprint, long] = TRAIL_KINDS.map(kind => trailCourse(trail, kind));
      for (const { gates, finish } of [sprint, long]) {
        const end = gates[gates.length - 1];
        expect(end).toMatchObject({ finish: true, at: finish });
        expect(distance(end, trail.path[0])).toBeLessThan(1);
        expect(gates.filter(g => g.finish)).toHaveLength(1);
        gates.slice(0, -1).forEach((g, i, all) => expect(g.at - (all[i - 1]?.at ?? g.at - 250)).toBeCloseTo(250, 3));
      }
      expect(sprint.finish - sprint.start).toBeLessThanOrEqual(1201);
      expect(long.start).toBe(0);
      expect(long.finish).toBeCloseTo(Math.ceil(3000 / trail.length) * trail.length, 3);
    }
  });

  it('can be won by rhythm and not by hammering', () => {
    const { trail, world } = places.get('niseko')!;
    for (const kind of TRAIL_KINDS) {
      const best = cleanLap(trailCourse(trail, kind), world)!.time;
      const rank = (time: number) => standings(trail.id, best, time, 'village', kind).findIndex(p => p.you);
      // Now and then a leg comes far too late.
      let count = 0;
      let wait = 0;
      const human = race('niseko', kind, (s, time) => {
        const input = pace(s);
        if (time < wait) return { ...input, left: false, right: false };
        if ((input.left || input.right) && ++count % 12 === 0) {
          wait = time + 0.45;
          return { ...input, left: false, right: false };
        }
        return input;
      });
      expect(rank(human.time)).toBeLessThan(3);
      let next = 0;
      const wild = race('niseko', kind, (s, time) => {
        const hit = time >= next;
        if (hit) next += 0.15;
        return { left: hit && s.side > 0, right: hit && s.side < 0, pole: false, brake: false };
      });
      expect(rank(wild.time)).toBeGreaterThanOrEqual(3);
    }
  });

  it('keeps a ghost under 120 kB', () => {
    for (const { trail, world } of places.values()) {
      const track = cleanLap(trailCourse(trail, 'distance'), world)!;
      const text = JSON.stringify(track);
      expect(text.length).toBeLessThan(120_000);
      const again: unknown = JSON.parse(text);
      expect(isTrack(again)).toBe(true);
      expect(track.rate).toBe(4);
      const end = trackAt(track, track.time);
      expect(distance(end, trail.path[0])).toBeLessThan(8);
      const before = trackAt(track, track.time / 2);
      const after = trackAt(track, track.time / 2 + 0.1);
      expect(distance(before, after)).toBeLessThan(2);
      expect(distance(before, after)).toBeGreaterThan(0.05);
    }
  });

  it('keeps the ghost of a slow player small, too, and in the right places', () => {
    const { trail, world } = places.get('stmoritz')!;
    const course = trailCourse(trail, 'distance');
    const ride = new Ride(world, ...gridOf(course), RACES.distance.skis);
    const strider = new Strider(ride, course.path, course.start);
    const film = filmOf('distance');
    const seen: { time: number; x: number; z: number }[] = [];
    for (let i = 0; i < 60 * 1500; i++) {
      const time = i * DT;
      strider.step(pace(strider), DT);
      film.note(ride, time);
      if (i % 6000 === 100) seen.push({ time, x: ride.x, z: ride.z });
    }
    const track = film.done(ride, 1500, []);
    expect(JSON.stringify(track).length).toBeLessThan(120_000);
    for (const { time, x, z } of seen) expect(distance(trackAt(track, time), { x, z })).toBeLessThan(2);
    expect(JSON.stringify(filmOf('downhill').done(ride, 1, []))).not.toContain('rate');
  });

  it('still reads ghosts from before', () => {
    // Without a rate there are 8 samples in a second.
    const spots = Array.from({ length: 17 }, (_, i) => [i, 0, 0, 0, 0, 0.25]).flat();
    const old = { time: 2, gates: [2], spots };
    expect(isTrack(old)).toBe(true);
    expect(trackAt(old, 1).x).toBeCloseTo(8, 3);
    expect(trackAt({ ...old, time: 4, rate: 4 }, 1).x).toBeCloseTo(4, 3);
    for (const rate of [0, -4, 'x', null]) expect(isTrack({ ...old, rate })).toBe(false);
  });

  it('leaves slalom and downhill courses as they were', () => {
    const { trail } = places.get('arosa')!;
    const resort = new Resort(ramp(0.25), { x: 2000, z: 3900 }, 3);
    resort.business.money = 1e8;
    expect(resort.addSlope([{ x: 2000, z: 2100 }, { x: 2300, z: 2600 }, { x: 1900, z: 3100 }, { x: 2030, z: 3800 }]).problem).toBeNull();
    const [slope] = resort.slopes;
    for (const kind of ['slalom', 'downhill'] as const) {
      expect(raceable(slope, kind)).toBe(true);
      expect(raceable(trail, kind)).toBe(false);
      expect(courseOn(slope, kind).gates.length).toBeGreaterThan(5);
    }
    for (const kind of TRAIL_KINDS) {
      expect(raceable(slope, kind)).toBe(false);
      expect(raceable({ ...trail, length: 700 }, kind)).toBe(false);
    }
  });

  it('opens the next race with a medal', () => {
    const { trail, resort } = places.get('arosa')!;
    for (const level of LEVEL_NAMES) expect(TRAIL_KINDS.map(k => LEVELS[level].pace[k])).toEqual(Array(2).fill({ village: 1.2, national: 1.08, world: 1 }[level]));
    expect(resort.unlocked('national')).toBe(false);
    expect(resort.award(trail, 'sprint', 'village', 2)).toBeGreaterThan(5000);
    expect(resort.unlocked('national')).toBe(true);
    expect(resort.award(trail, 'sprint', 'village', 2)).toBe(0);
  });
});
