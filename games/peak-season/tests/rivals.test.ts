import { describe, expect, it } from 'vitest';
import type { MountainId } from '../src/data/mountains';
import { LEVEL_NAMES, RACES, TRAIL_KINDS, type LevelName, type TrailRace } from '../src/data/race';
import { cleanLap, type Course, gridOf, type Pacing, Race, standings, trailCourse } from '../src/sim/race';
import { Resort } from '../src/sim/resort';
import { Ride, type RideWorld, rideWorld } from '../src/sim/ride';
import { type Rival, Rivals } from '../src/sim/rivals';
import { pace, type StrideInput, Strider } from '../src/sim/stride';
import { real } from './helpers';
import { LOOPS } from './trails';

const DT = 1 / 60;
const mountains = Object.keys(LOOPS) as MountainId[];
const places = new Map(mountains.map(id => {
  const { mountain, terrain, land } = real(id);
  const resort = new Resort(terrain, mountain.village, 1, 'bluebird', { mountain, land });
  resort.addTrail(LOOPS[id].map(([x, z]) => ({ x, z })));
  return [id, { trail: resort.trails[0], world: rideWorld(resort, () => null) }] as const;
}));
const cache = new Map<string, { course: Course; world: RideWorld; pacing: Pacing; best: number }>();
function setting(id: MountainId, kind: TrailRace) {
  const key = id + kind;
  if (!cache.has(key)) {
    const { trail, world } = places.get(id)!;
    const course = trailCourse(trail, kind);
    const pacing: Pacing = { speed: [], climb: [] };
    cache.set(key, { course, world, pacing, best: cleanLap(course, world, pacing)!.time });
  }
  return cache.get(key)!;
}
type Way = (s: Strider, time: number, rivals: Rivals) => StrideInput;
/** The whole race, with someone who moves like this. */
function race(id: MountainId, kind: TrailRace, level: LevelName, way: Way, watch: (rivals: Rivals, s: Strider) => void = () => undefined) {
  const { course, world, pacing, best } = setting(id, kind);
  const strider = new Strider(new Ride(world, ...gridOf(course), RACES[kind].skis), course.path, course.start);
  const one = new Race(course, strider.ride, () => strider.at);
  const field = standings(7, best, null, level, kind);
  const rivals = new Rivals(course, pacing, field, best);
  for (let i = 0; !one.done && i < 60 * 1500; i++) {
    strider.others = rivals.all.map(r => ({ ...r, ...at(course, r) }));
    strider.step(way(strider, i * DT, rivals), DT);
    rivals.step(DT, { at: strider.at, aside: strider.aside, goal: strider.track, speed: strider.ride.speed });
    one.step(strider.ride, DT);
    watch(rivals, strider);
  }
  return { rivals, strider, time: one.time, table: rivals.table(one.time), field, best };
}
const at = ({ path }: Course, { at, aside }: Rival) => {
  const i = Math.min(path.length - 2, Math.max(0, Math.floor(at / path[1].at)));
  const [a, b] = [path[i], path[i + 1]];
  const run = Math.hypot(b.x - a.x, b.z - a.z);
  return { x: a.x - ((b.z - a.z) / run) * aside, z: a.z + ((b.x - a.x) / run) * aside };
};
const idle: Way = () => ({ left: false, right: false, pole: false, brake: false });

describe('rivals in a race on a trail', () => {
  it('start together, in rows, with room for everyone', () => {
    const { course, pacing, best } = setting('niseko', 'sprint');
    const { all } = new Rivals(course, pacing, standings(7, best, null), best);
    expect(all).toHaveLength(8);
    const me = { at: course.start, aside: course.line(course.start) };
    for (const a of all) for (const b of [me, ...all]) if (a !== b) expect(Math.hypot(a.at - b.at, a.aside - b.aside)).toBeGreaterThan(2);
  });

  it.each(mountains)('need about as long as they are good in %s, whatever they plan', id => {
    for (const kind of TRAIL_KINDS) {
      const { course, pacing, best } = setting(id, kind);
      const field = standings(7, best, null, 'national', kind);
      const rivals = new Rivals(course, pacing, field, best);
      const far = { at: course.start - 1000, aside: 0, goal: 0, speed: 0 };
      for (let i = 0; i < 60 * 1500 && rivals.all.some(r => r.time === null); i++) rivals.step(DT, far);
      for (const [i, r] of rivals.all.entries()) {
        expect(r.time! / field[i].time).toBeGreaterThan(0.93);
        expect(r.time! / field[i].time).toBeLessThan(1.06);
      }
    }
  });

  it('never ski through each other or jump, and end up standing apart', () => {
    let [close, side] = [Infinity, 0];
    const last = new Map<number, number>();
    const { rivals } = race('kopaonik', 'distance', 'national', pace, rivals => {
      for (const a of rivals.all) {
        side = Math.max(side, Math.abs(a.aside - (last.get(a.id) ?? a.aside)));
        last.set(a.id, a.aside);
        for (const b of rivals.all) if (a.id < b.id) close = Math.min(close, Math.hypot(a.at - b.at, (a.aside - b.aside) * 1.4));
      }
    });
    expect(close).toBeGreaterThan(1.2);
    expect(side).toBeLessThan(0.05);
    for (let i = 0; i < 60 * 240; i++) rivals.step(DT, { at: 0, aside: 0, goal: 0, speed: 0 });
    for (const a of rivals.all) {
      expect(a.speed).toBeLessThan(0.3);
      for (const b of rivals.all) if (a !== b) expect(Math.abs(a.at - b.at)).toBeGreaterThan(2);
    }
  });

  it('do not swing from side to side', () => {
    const turns = new Map<number, number>();
    const goals = new Map<number, number>();
    const { time } = race('niseko', 'distance', 'national', pace, rivals => {
      for (const r of rivals.all) {
        if (goals.get(r.id) !== undefined && goals.get(r.id) !== r.goal) turns.set(r.id, (turns.get(r.id) ?? 0) + 1);
        goals.set(r.id, r.goal);
      }
    });
    for (const n of turns.values()) expect(n / (time / 60)).toBeLessThan(5);
  });

  it('are ranked as they come in, and the player with them', () => {
    const { table, time, rivals } = race('arosa', 'sprint', 'village', pace);
    expect(table).toHaveLength(9);
    const mine = table.findIndex(p => p.you);
    expect(table[mine].time).toBe(time);
    expect(rivals.all.filter(r => r.time !== null && r.time < time)).toHaveLength(mine);
    expect(table.map(p => p.time)).toEqual(table.map(p => p.time).sort((a, b) => a - b));
    // Whoever does nothing is last.
    const { course, pacing, best } = setting('arosa', 'sprint');
    const lone = new Rivals(course, pacing, standings(7, best, null, 'village', 'sprint'), best);
    for (let i = 0; i < 60 * 5; i++) lone.step(DT, { at: course.start, aside: 2.9, goal: 2.9, speed: 0 });
    expect(lone.place(course.start)).toBe(9);
  });

  it('stay right behind the player if that is their plan', () => {
    let after = 0;
    race('niseko', 'distance', 'world', pace, (rivals, s) => {
      if (rivals.all.some(r => r.plan === 'follow' && s.at - r.at > 5 && s.at - r.at < 10 && Math.abs(r.aside - s.aside) < 0.5)) after += DT;
    });
    expect(after).toBeGreaterThan(5);
  });

  it('can be beaten by good tactics, and get harder', () => {
    const rank = (id: MountainId, level: LevelName, way: Way) => race(id, 'sprint', level, way).table.findIndex(p => p.you) + 1;
    /** Now and then a leg comes far too late, as with people. */
    const human = (): Way => {
      let [count, wait] = [0, 0];
      return (s, time) => {
        const input = pace(s);
        if (time < wait) return { ...input, left: false, right: false };
        if ((input.left || input.right) && ++count % 12 === 0) {
          wait = time + 0.45;
          return { ...input, left: false, right: false };
        }
        return input;
      };
    };
    const wise = (): Way => {
      const way = human();
      return (s, time, rivals) => {
        if (s.energy > 0.45 && s.ride.climb > -0.01 && time > 12) s.sprint();
        return way(s, time, rivals);
      };
    };
    const all = mountains.map(id => ({ id, village: rank(id, 'village', human()), wise: rank(id, 'world', wise()), plain: rank(id, 'world', human()) }));
    for (const { village, wise, plain } of all) {
      expect(village).toBeLessThan(4);
      expect(wise).toBeLessThanOrEqual(plain);
    }
    expect(LEVEL_NAMES).toHaveLength(3);
    expect(race('niseko', 'sprint', 'village', idle).table.at(-1)?.you).toBe(true);
  });
});
