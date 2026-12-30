import { describe, expect, it } from 'vitest';
import { ALL_GROUPS, GROUP_IDS } from '../src/data/groups';
import { boards, CROWD } from '../src/data/guests';
import { WEEK } from '../src/data/money';
import { NORDIC, TRAIL } from '../src/data/trail';
import { PARKING } from '../src/data/travel';
import { Night, NIGHT } from '../src/sim/night';
import { type Guest, Resort, type Saved, STEP } from '../src/sim/resort';
import { doing } from '../src/ui/words';
import { distance, type Point } from '../src/sim/terrain';
import { findSpot } from './bot';
import { made, ramp } from './helpers';

const village = { x: 2000, z: 3000 };
/** A mountain in the north, and gentle ground around the village and south of it. */
const valley = (grade = 0.03) => made((_x, z) => 1000 + (5000 - z) * grade + Math.max(0, 3000 - z) * 0.17);
const loop: Point[] = [[2060, 3060], [2460, 3060], [2460, 3460], [2060, 3460]].map(([x, z]) => ({ x, z }));

function run(resort: Resort, seconds: number, each?: () => void): void {
  for (let i = 0; i < seconds / STEP; i++) {
    resort.step();
    each?.();
  }
}
const nordic = (g: Guest): boolean => g.group === 'nordic';

/** A resort with a trail. */
function open(terrain = valley(), lift = false): Resort {
  const resort = new Resort(terrain, village, 6);
  resort.business.money = 1e8;
  expect(resort.addTrail(loop).problem).toBeNull();
  if (lift) {
    expect(resort.addLift('chair', { x: 2000, z: 2900 }, { x: 2000, z: 1900 }).problem).toBeNull();
    expect(resort.addSlope([{ x: 2040, z: 1900 }, { x: 2400, z: 2500 }, { x: 2100, z: 2950 }]).problem).toBeNull();
  }
  return resort;
}
function serve(resort: Resort): Resort {
  for (const type of ['rental', 'restaurant'] as const) expect(resort.addBuilding(type, findSpot(resort, type)!).problem).toBeNull();
  return resort;
}

describe('cross-country skiers', () => {
  it('stand outside the ladder of groups', () => {
    expect(ALL_GROUPS).toEqual([...GROUP_IDS, 'nordic']);
    const resort = new Resort(valley(), village, 6);
    expect(resort.groups.has('nordic')).toBe(false);
    expect(resort.nordicDemand).toBe(0);
    resort.addTrail(loop);
    expect(resort.groups.has('nordic')).toBe(true);
    expect(resort.groups.here).toEqual(['weekend']);
    expect(resort.groups.needs('nordic').map(n => [n.text, n.ok])).toEqual([['Cross-country trail', true], ['Ski rental', false], ['Restaurant', false]]);
    const before = resort.nordicDemand;
    expect(serve(resort).nordicDemand).toBeGreaterThan(before * 1.5);
  });

  it('come with only a trail and no lift, and the groomers go out at night', () => {
    const resort = open();
    run(resort, 60);
    expect(resort.nordics).toBeGreaterThan(0);
    expect(resort.nordics).toBe(resort.guests.length);
    const [trail] = resort.trails;
    const night = new Night(resort);
    let worn = 0;
    let groomed = false;
    for (let i = 0; i < (WEEK * (NIGHT.every + 1) + NIGHT.closing + NIGHT.seconds) / STEP && !(groomed && !night.active); i++) {
      if (!night.step(STEP)) resort.step();
      // Fresh snow may cover the tracks again before the evening.
      if (!night.active && !groomed) worn = Math.max(worn, trail.worn);
      groomed ||= night.groomers.some(g => g.slope === trail);
    }
    expect(worn).toBeGreaterThan(0);
    expect(groomed).toBe(true);
    expect(trail.worn).toBe(0);
  });

  it('never ride a lift or ski a slope, and never have a snowboard', () => {
    const resort = open(valley(), true);
    let seen = 0;
    run(resort, 200, () => {
      for (const g of resort.guests.filter(nordic)) {
        seen++;
        expect(g.doing === 'riding' || g.doing === 'queuing').toBe(false);
        if (g.edge) expect(g.edge.kind === 'ski' && g.edge.slope.use).toBe('trail');
        expect(boards(g)).toBe(false);
      }
      for (const g of resort.guests) if (!nordic(g) && g.edge?.kind === 'ski') expect(g.edge.slope.use).not.toBe('trail');
    });
    expect(seen).toBeGreaterThan(0);
  });

  it('pay 40% of a ski pass', () => {
    const earned = (group?: 'nordic') => {
      const resort = open();
      run(resort, 40);
      const [guest] = resort.guests;
      resort.guests = [{ ...guest, group }];
      const before = resort.business.now.passes;
      (resort as unknown as { bill(s: number): void }).bill(1);
      return resort.business.now.passes - before;
    };
    expect(earned('nordic') / earned()).toBeCloseTo(0.4, 6);
    expect(NORDIC.pass).toBe(0.4);
  });

  it('ski one to three laps, eat, and go home', () => {
    const resort = serve(open(valley(), true));
    const laps = new Map<number, Guest>();
    const ate = new Set<number>();
    let [counted, last] = [0, 0];
    run(resort, 400, () => {
      const [now] = resort.trails[0].runs;
      if (now > last) counted += now - last;
      last = now;
      for (const g of resort.guests) {
        if (!nordic(g)) continue;
        laps.set(g.id, g);
        if (g.doing === 'eating') ate.add(g.id);
        if (g.doing === 'skiing') expect(doing(g)).toBe('cross-country skiing');
      }
    });
    const home = [...laps.values()].filter(g => !resort.guests.includes(g));
    expect(home.length).toBeGreaterThan(5);
    expect(Math.max(...home.map(g => g.runs))).toBeLessThanOrEqual(3);
    expect(new Set(home.map(g => g.runsWanted))).toEqual(new Set([1, 2, 3]));
    expect(home.some(g => g.runs === g.runsWanted)).toBe(true);
    expect(ate.size).toBeGreaterThan(0);
    // Every lap counts once.
    expect(counted).toBe([...laps.values()].reduce((sum, g) => sum + g.runs, 0));
    // They are day guests.
    expect(resort.sleepers.some(nordic)).toBe(false);
  });

  it('come less when the tracks are worn or the snow is thin', () => {
    const resort = open();
    const fresh = resort.nordicDemand;
    resort.ruin(resort.trails[0], 1);
    expect(resort.nordicDemand).toBeCloseTo(fresh / 2, 1);
    resort.ruin(resort.trails[0], 0);
    resort.weather.snow = 5;
    expect(resort.nordicDemand).toBeLessThan(fresh * 0.8);
  });

  it('never come in greater numbers than the trails have room for', () => {
    const resort = serve(open());
    const [trail] = resort.trails;
    (trail as { length: number }).length = 90;
    expect(resort.nordicDemand).toBeLessThanOrEqual(2);
  });

  it('park at the trail when the car park is full, and take no place from the others', () => {
    const resort = open(valley(), true);
    expect(resort.rooms.car).toBe(PARKING.village + TRAIL.parking);
    Object.defineProperty(resort, 'rooms', { get: () => ({ car: 12 + TRAIL.parking, bus: 0, train: 0, plane: 0 }) });
    let [most, others] = [0, 0];
    run(resort, 90, () => {
      most = Math.max(most, resort.nordics);
      others = Math.max(others, resort.guests.length - resort.nordics);
    });
    expect(most).toBeGreaterThan(2);
    expect(most).toBeLessThanOrEqual(TRAIL.parking);
    expect(others).toBe(12);
  });

  it('do not make a car park that is too small look big enough', () => {
    const [plain, trail] = [new Resort(valley(), village, 6), open()];
    for (const resort of [plain, trail]) Object.defineProperty(resort, 'demand', { get: () => 200 });
    expect(trail.stranded).toBe(plain.stranded);
  });

  it('climb slower and glide faster', () => {
    const resort = open(valley(0.08));
    const speeds: Record<'up' | 'flat' | 'down', number[]> = { up: [], flat: [], down: [] };
    run(resort, 200, () => {
      for (const g of resort.guests) {
        if (g.doing !== 'skiing' || g.edge?.kind !== 'ski' || g.kind !== 'regular') continue;
        const { length } = g.edge.slope;
        const part = g.done / length;
        // East, south and down, west, north and up.
        const where = part > 0.15 && part < 0.22 ? 'flat' : part > 0.4 && part < 0.47 ? 'down' : part > 0.9 && part < 0.96 ? 'up' : null;
        if (where) speeds[where].push(g.speed);
      }
    });
    const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;
    expect(mean(speeds.up)).toBeLessThan(mean(speeds.flat) * 0.8);
    expect(mean(speeds.down)).toBeGreaterThan(mean(speeds.flat) * 1.3);
    expect(mean(speeds.flat)).toBeCloseTo(NORDIC.speed.regular, 0);
  });

  it('go home when their trail is removed', () => {
    const resort = open(valley(), true);
    run(resort, 90);
    expect(resort.guests.some(g => nordic(g) && g.doing === 'skiing')).toBe(true);
    const [{ id }] = resort.trails;
    resort.remove(id);
    expect(resort.guests.some(g => g.edge?.kind === 'ski' && g.edge.slope.id === id)).toBe(false);
    run(resort, 60);
    expect(resort.nordics).toBe(0);
  });

  it('go on when something else is built', () => {
    const resort = open(valley(), true);
    run(resort, 90);
    const look = () => JSON.stringify(resort.guests.filter(nordic).map(g => [g.id, g.at, g.doing, g.done, g.runs]));
    const before = look();
    expect(resort.nordics).toBeGreaterThan(2);
    serve(resort);
    expect(look()).toBe(before);
  });

  it('go on after a reload', () => {
    const resort = open(valley(), true);
    run(resort, 90);
    const again = Resort.load(valley(), village, 6, JSON.parse(JSON.stringify(resort.save())) as Saved);
    const [then, now] = [resort, again].map(r => r.guests.filter(nordic));
    expect(now.length).toBe(then.length);
    expect(now.length).toBeGreaterThan(2);
    now.forEach((g, i) => {
      expect([g.runs, g.runsWanted, g.doing]).toEqual([then[i].runs, then[i].runsWanted, then[i].doing]);
      expect(distance(g.at, then[i].at)).toBeLessThan(1);
    });
    run(again, 200);
    expect(now.every(g => !again.guests.includes(g) || g.runs > 0)).toBe(true);
  });

  it('change no number in a resort without trails', () => {
    const resort = new Resort(ramp(0.2), village, 11);
    resort.addLift('chair', { x: 2000, z: 2900 }, { x: 2000, z: 1900 });
    resort.addSlope([{ x: 2040, z: 1900 }, { x: 2400, z: 2500 }, { x: 2100, z: 2950 }]);
    run(resort, 120);
    // As it was before anyone came for the trails.
    expect([resort.business.money, resort.mood, resort.guests.length, resort.arrived.car]).toEqual(BEFORE);
    expect(CROWD.max).toBe(600);
  });
});

const BEFORE = [11895537.232412636, null, 36, 36];
