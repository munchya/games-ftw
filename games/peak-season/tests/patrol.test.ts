import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { ACCIDENT, CLOSURE, FAVOR, type FavorKind, PATROL } from '../src/data/patrol';
import { NIGHT } from '../src/data/weather';
import { Night } from '../src/sim/night';
import { asideOf, keepClear } from '../src/sim/patrol';
import { type Guest, Resort, type SlopeState, STEP } from '../src/sim/resort';
import { findSpot } from './bot';
import { ramp } from './helpers';

const village = { x: 2000, z: 3000 };
const calm = { sky: 'cloudy', left: 1e6, snow: 100, luck: 1 } as const;
const { perKm } = ACCIDENT;
const { perKm: perKmSmall } = FAVOR;
beforeEach(() => void (ACCIDENT.perKm = FAVOR.perKm = 0));
afterEach(() => void ([ACCIDENT.perKm, FAVOR.perKm] = [perKm, perKmSmall]));
const run = (resort: Resort, seconds: number, each?: () => void) => {
  for (let i = 0; i < seconds / STEP; i++) {
    resort.step();
    each?.();
  }
};
const until = (resort: Resort, done: () => boolean, most = 200): number => {
  let i = 0;
  for (; i < most / STEP && !done(); i++) {
    // The evening never comes.
    resort.business.weeks = 0;
    resort.step();
  }
  expect(done()).toBe(true);
  return i * STEP;
};
const station = (resort: Resort) => resort.addBuilding('patrol', findSpot(resort, 'patrol')!);
/** One lift with two slopes down to it. Accidents only happen when a test wants them. */
function open(): Resort {
  const resort = new Resort(ramp(0.18), village, 3);
  resort.business.money = 1e9;
  resort.weather.restore(calm);
  expect(resort.addLift('chair', { x: 2000, z: 2900 }, { x: 2000, z: 1900 }).problem).toBeNull();
  expect(resort.addSlope([{ x: 2000, z: 1900 }, { x: 2600, z: 2400 }, { x: 2030, z: 2900 }]).problem).toBeNull();
  expect(resort.addSlope([{ x: 1980, z: 1900 }, { x: 1700, z: 2400 }, { x: 1980, z: 2900 }]).problem).toBeNull();
  return resort;
}
/** Somebody in the middle of a slope gets hurt. */
function fall(resort: Resort, slope: SlopeState = resort.slopes[0], from = 0.3, to = 0.7): Guest {
  const find = () => resort.guests.find(g => g.doing === 'skiing' && !g.hurt && g.edge?.kind === 'ski' && g.edge.slope.id === slope.id && g.edge.start + g.done > slope.length * from && g.edge.start + g.done < slope.length * to);
  until(resort, () => find() !== undefined);
  const guest = find()!;
  resort.patrol.hurt(guest, slope, (guest.edge as { start: number }).start + guest.done, 1);
  return guest;
}

describe('a normal day', () => {
  test('two more pairs come with each station, and go when it is removed', () => {
    const resort = open();
    run(resort, 1);
    expect(resort.patrol.pairs).toHaveLength(PATROL.pairs);
    expect(station(resort).problem).toBeNull();
    run(resort, 1);
    expect(resort.patrol.pairs).toHaveLength(PATROL.pairs + PATROL.perStation);
    resort.remove(resort.buildings[0].id);
    run(resort, 1);
    expect(resort.patrol.pairs).toHaveLength(PATROL.pairs);
  });

  test('without any accident they ski all slopes and ride the lifts, and nobody jumps', () => {
    const resort = open();
    run(resort, 2);
    const [pair] = resort.patrol.pairs;
    const [slopes, doing] = [new Set<number>(), new Set<string>()];
    let last = pair.at;
    run(resort, 150, () => {
      doing.add(pair.doing);
      if (pair.doing === 'skiing' && pair.edge?.kind === 'ski') slopes.add(pair.edge.slope.id);
      expect(Math.hypot(pair.at.x - last.x, pair.at.z - last.z)).toBeLessThan(6);
      last = pair.at;
    });
    expect(slopes.size).toBe(2);
    expect(doing).toContain('riding');
  });
});

describe('an accident', () => {
  test('a pair comes from above, helps, takes the guest down, and the spot opens again', () => {
    const resort = open();
    run(resort, 30);
    const guest = fall(resort);
    const [slope] = resort.slopes;
    const at = { ...guest.at };
    expect(resort.patrol.closuresOn(slope.id)).toHaveLength(1);
    until(resort, () => guest.hurt === 'helped');
    const pair = resort.patrol.pairs.find(p => p.doing === 'helping')!;
    expect(Math.hypot(pair.at.x - at.x, pair.at.z - at.z)).toBeLessThan(1);
    expect(guest.at).toEqual(at);
    // The slope itself is never closed.
    expect(slope.closed).toBe(0);
    until(resort, () => guest.hurt === 'sled');
    expect(resort.patrol.closuresOn(slope.id)).toHaveLength(0);
    until(resort, () => !guest.hurt);
    expect(guest.place).toBe(resort.network.village);
    expect(guest.exit).toBeDefined();
    until(resort, () => !resort.guests.includes(guest));
    expect(resort.patrol.accidents).toHaveLength(0);
  });

  test('others ski past meanwhile, slower than usual', () => {
    const resort = open();
    run(resort, 40);
    const guest = fall(resort, resort.slopes[0], 0.4, 0.6);
    const { at } = resort.patrol.accidents[0];
    const passed = new Set<number>();
    until(resort, () => {
      for (const g of resort.guests) if (g !== guest && g.edge?.kind === 'ski' && g.edge.slope === resort.slopes[0] && g.edge.start + g.done > at - 40 && g.edge.start + g.done < at + 40) passed.add(g.id);
      return !guest.hurt;
    });
    expect(passed.size).toBeGreaterThan(2);
  });

  test('more pairs are there sooner, and quick help costs no mood', () => {
    const wait = (stations: number): number => {
      let sum = 0;
      for (const from of [0.2, 0.35, 0.5]) {
        const resort = open();
        for (let k = 0; k < stations; k++) expect(station(resort).problem).toBeNull();
        run(resort, 50);
        const guest = fall(resort, resort.slopes[0], from, from + 0.3);
        const { mood } = guest;
        const [accident] = resort.patrol.accidents;
        until(resort, () => guest.hurt === 'helped');
        sum += accident.waited;
        if (accident.waited <= ACCIDENT.patience) expect(guest.mood).toBeGreaterThanOrEqual(mood);
      }
      return sum / 3;
    };
    const [one, many] = [wait(0), wait(3)];
    expect(many).toBeLessThan(one);
    expect(many).toBeLessThan(ACCIDENT.patience);
  });

  test('when every pair is busy the next one waits, and the game says so', () => {
    const resort = open();
    run(resort, 40);
    const [first, second] = [fall(resort, resort.slopes[0]), fall(resort, resort.slopes[1])];
    until(resort, () => first.hurt === 'sled' || second.hurt === 'sled');
    expect([first.hurt, second.hurt]).toContain('waiting');
    until(resort, () => resort.worries.some(w => w.complaint.kind === 'accident'));
    until(resort, () => !first.hurt && !second.hurt);
  });

  test('the mountain doctor is faster', () => {
    const help = (id: string | null): number => {
      const resort = open();
      resort.hire('patrol', id);
      run(resort, 30);
      const guest = fall(resort);
      until(resort, () => guest.hurt === 'helped');
      return until(resort, () => guest.hurt === 'sled');
    };
    expect(help('medic')).toBeLessThan(help(null) * 0.6);
  });

  test('they are rare, happen with full patrol, too, and never on a trail or in a race', () => {
    const resort = open();
    for (let k = 0; k < 2; k++) station(resort);
    ACCIDENT.perKm = perKm;
    expect(resort.patrolled).toBe(1);
    resort.patrol.race(resort.slopes[0].id);
    const seen = new Map<number, number>();
    const look = () => resort.patrol.accidents.forEach(a => seen.set(a.guest, a.slope));
    run(resort, 1200, look);
    expect(seen.size).toBeGreaterThan(0);
    expect(seen.size).toBeLessThan(40);
    expect([...seen.values()]).not.toContain(resort.slopes[0].id);
    resort.patrol.race(null);
    const guest = fall(resort);
    resort.patrol.race(resort.slopes[0].id);
    expect(guest.hurt).toBeUndefined();
  });
});

describe('what can go wrong', () => {
  test.each(['waiting', 'helped', 'sled'] as const)('the slope or the lift is removed while somebody is %s', state => {
    for (const what of ['slope', 'lift'] as const) {
      const resort = open();
      run(resort, 30);
      const guest = fall(resort);
      until(resort, () => guest.hurt === state);
      resort.remove(what === 'slope' ? resort.slopes[0].id : resort.lifts[0].id);
      run(resort, ACCIDENT.enough + 60);
      expect(guest.hurt).toBeUndefined();
      expect(resort.patrol.accidents.some(a => a.guest === guest.id)).toBe(false);
    }
  });

  test('building something else changes nothing for them', () => {
    const resort = open();
    run(resort, 30);
    const guest = fall(resort);
    until(resort, () => guest.hurt === 'helped');
    station(resort);
    expect(guest.hurt).toBe('helped');
    until(resort, () => guest.hurt === 'sled');
    station(resort);
    expect(guest.hurt).toBe('sled');
    until(resort, () => !guest.hurt);
    expect(guest.exit).toBeDefined();
  });

  test('after loading they still wait for help, and old saves open, too', () => {
    const resort = open();
    run(resort, 30);
    const { id } = fall(resort);
    const saved = JSON.parse(JSON.stringify(resort.save()));
    const again = Resort.load(ramp(0.18), village, 3, saved);
    const guest = again.guests.find(g => g.id === id)!;
    expect(guest.hurt).toBe('waiting');
    until(again, () => guest.hurt === 'sled');
    const later = JSON.parse(JSON.stringify(again.save()));
    expect(Resort.load(ramp(0.18), village, 3, later).guests.every(g => !g.hurt)).toBe(true);
    delete saved.live.hurt;
    const old = Resort.load(ramp(0.18), village, 3, saved);
    run(old, 20);
    expect(old.patrol.pairs).toHaveLength(1);
  });

  test('in the evening everybody gets down, and in the morning they are back', () => {
    const resort = open();
    run(resort, 40);
    fall(resort);
    resort.nightDue = true;
    const night = new Night(resort);
    for (let i = 0; i < (NIGHT.closing + 2) / STEP && !night.active; i++) night.step(STEP);
    expect(night.active).toBe(true);
    expect(resort.guests).toHaveLength(0);
    expect(resort.patrol.accidents).toHaveLength(0);
    expect(resort.patrol.pairs.every(p => p.doing === 'in')).toBe(true);
    for (let i = 0; i < 60 / STEP && resort.closing; i++) night.step(STEP);
    run(resort, 20);
    expect(resort.patrol.pairs.some(p => p.doing !== 'in')).toBe(true);
  });

  test('in the evening nobody waits long for a pair that has to come twice', () => {
    const resort = open();
    run(resort, 40);
    const all = [fall(resort, resort.slopes[0]), fall(resort, resort.slopes[1])];
    resort.nightDue = true;
    const night = new Night(resort);
    let alone = 0;
    for (let i = 0; i < (NIGHT.closing + 2) / STEP && !night.active; i++) {
      night.step(STEP);
      for (const a of resort.patrol.accidents) if (a.pair === null) alone = Math.max(alone, a.waited);
    }
    expect(all.every(g => !g.hurt)).toBe(true);
    expect(alone).toBeLessThanOrEqual(ACCIDENT.evening + 1);
    expect(resort.guests).toHaveLength(0);
  });
});

describe('the closed spot', () => {
  test.each([36, 48, 72])('on a slope of %i m everyone passes on the open side and keeps the order', width => {
    for (const side of [1, -1]) {
      const closure = { at: 300, side };
      const edge = width / 2 - 3;
      const lies = asideOf(closure, width);
      for (let at = 300 - CLOSURE.above; at <= 300 + CLOSURE.below; at += 2) {
        const all = Array.from({ length: 21 }, (_, i) => keepClear([closure], at, -edge + (i * edge) / 10, width));
        for (const s of all) {
          expect(Math.abs(s)).toBeLessThanOrEqual(width / 2);
          expect((lies - s) * side).toBeGreaterThan(3.9);
        }
        for (let i = 1; i < all.length; i++) expect(all[i]).toBeGreaterThan(all[i - 1]);
      }
      expect(keepClear([closure], 300 - CLOSURE.before, 7, width)).toBe(7);
      expect(keepClear([closure], 300 + CLOSURE.after, 7, width)).toBe(7);
    }
  });
});

describe('small things', () => {
  const stop = (resort: Resort, kind: FavorKind): Guest => {
    const find = () => {
      for (const pair of resort.patrol.pairs) {
        if (pair.doing !== 'skiing' || pair.edge?.kind !== 'ski') continue;
        const { edge, done } = pair;
        const guest = resort.guests.find(g => g.doing === 'skiing' && !g.stopped && g.edge?.kind === 'ski' && g.edge.slope === edge.slope && g.done > done + 60 && g.done < edge.end - edge.start - 250);
        if (guest) return { guest, slope: edge.slope as SlopeState };
      }
      return null;
    };
    until(resort, () => find() !== null, 600);
    const { guest, slope } = find()!;
    resort.patrol.ask(guest, slope, (guest.edge as { start: number }).start + guest.done, kind, 1);
    return guest;
  };

  test.each(['ski', 'binding', 'way', 'fast', 'tired'] as const)('patrol stops for it (%s), nothing is closed, and the guest skis on', kind => {
    const resort = open();
    run(resort, 40);
    const guest = stop(resort, kind);
    const { mood } = guest;
    expect(resort.slopes.flatMap(o => resort.patrol.closuresOn(o.id))).toHaveLength(0);
    until(resort, () => resort.patrol.favorFor(guest.id)?.pair != null);
    if (kind === 'tired') until(resort, () => resort.patrol.favorFor(guest.id)?.along === true);
    const done = guest.done;
    until(resort, () => !guest.stopped);
    if (kind === 'tired') expect(guest.done).toBeGreaterThan(done + 50);
    if (kind !== 'fast') expect(guest.mood).toBeGreaterThan(mood);
    until(resort, () => guest.doing !== 'skiing');
    expect(resort.worries.some(w => w.complaint.kind === 'accident')).toBe(false);
  });

  test('without patrol nearby they get along, and a real accident goes first', () => {
    const resort = open();
    run(resort, 40);
    const guest = stop(resort, 'binding');
    until(resort, () => resort.patrol.favorFor(guest.id)?.pair != null);
    fall(resort, resort.slopes[1]);
    until(resort, () => !guest.stopped, ACCIDENT.heard.far + 1);
    resort.patrol.pairs.length = 0;
    const alone = resort.guests.find(g => g.doing === 'skiing' && !g.hurt && g.edge?.kind === 'ski')!;
    const slope = (alone.edge as { slope: unknown }).slope as SlopeState;
    resort.patrol.ask(alone, slope, alone.done, 'way');
    until(resort, () => !alone.stopped, FAVOR.alone * 2 + 1);
  });

  test('on a normal day there is something to do, loose markers, too, and nobody stays at the edge', () => {
    const resort = open();
    FAVOR.perKm = perKmSmall;
    const [kinds, stopped] = [new Map<object, FavorKind>(), new Map<number, number>()];
    run(resort, 1000, () => {
      for (const f of resort.patrol.favors) kinds.set(f, f.kind);
      for (const g of resort.guests) {
        const time = g.stopped ? (stopped.get(g.id) ?? 0) + STEP : 0;
        expect(time).toBeLessThan(90);
        stopped.set(g.id, time);
      }
    });
    expect(kinds.size).toBeGreaterThan(8);
    expect(new Set(kinds.values()).size).toBeGreaterThan(3);
    expect([...kinds.values()]).toContain('pole');
  });

  test('building, loading and the evening send everyone on', () => {
    const resort = open();
    run(resort, 40);
    const guest = stop(resort, 'ski');
    const again = Resort.load(ramp(0.18), village, 3, JSON.parse(JSON.stringify(resort.save())));
    expect(again.guests.every(g => !g.stopped)).toBe(true);
    station(resort);
    expect(guest.stopped).toBeUndefined();
    const other = stop(resort, 'tired');
    resort.close();
    run(resort, 1);
    expect(other.stopped).toBeUndefined();
  });
});
