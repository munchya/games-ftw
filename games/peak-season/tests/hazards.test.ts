import { describe, expect, test } from 'vitest';
import { AVALANCHE, REPAIR } from '../src/data/hazards';
import type { MountainId } from '../src/data/mountains';
import { WEEK, WEEKS_IN_WINTER } from '../src/data/money';
import { NIGHT } from '../src/data/weather';
import { Night } from '../src/sim/night';
import { slideFrom } from '../src/sim/powder';
import { Weather } from '../src/sim/weather';
import { Resort, type Saved, STEP } from '../src/sim/resort';
import { distance } from '../src/sim/terrain';
import { play, sensible } from './bot';
import { ramp } from './helpers';

const village = { x: 2000, z: 3000 };
const calm = { sky: 'cloudy', left: 1e6, snow: 100, luck: 1 } as const;
const run = (resort: Resort, seconds: number, each?: () => void) => {
  for (let i = 0; i < seconds / STEP; i++) {
    resort.step();
    each?.();
  }
};
/** Money and weather that stay the same; the second slope is steep. */
function open(grade = 0.36): Resort {
  const resort = new Resort(ramp(grade), village, 3);
  resort.business.money = 1e8;
  resort.weather.restore(calm);
  expect(resort.addLift('button', { x: 2000, z: 2900 }, { x: 2000, z: 2100 }).problem).toBeNull();
  expect(resort.addSlope([{ x: 2000, z: 2100 }, { x: 2700, z: 2430 }, { x: 2030, z: 2900 }]).problem).toBeNull();
  expect(resort.addSlope([{ x: 1980, z: 2100 }, { x: 1940, z: 2500 }, { x: 1980, z: 2900 }]).problem).toBeNull();
  return resort;
}

describe('lifts', () => {
  test('a lift that stops holds everyone where they are, until it runs again by itself', () => {
    const resort = open();
    run(resort, 60);
    const [lift] = resort.lifts;
    resort.breakLift(lift);
    const { carried, clock } = lift;
    const riding = resort.guests.filter(g => g.doing === 'riding').map(g => ({ g, at: { ...g.at }, mood: g.mood }));
    expect(riding.length).toBeGreaterThan(3);
    run(resort, 5);
    expect([lift.carried, lift.clock]).toEqual([carried, clock]);
    for (const { g, at, mood } of riding) {
      expect(g.at).toEqual(at);
      expect(g.mood).toBeLessThan(mood);
      expect(g.diary.some(m => m.feel === -1)).toBe(true);
    }
    expect(resort.serviceLift(lift.id)).not.toBeNull();
    run(resort, REPAIR.slow);
    expect(lift.broken).toBeNull();
    expect(lift.carried).toBeGreaterThan(carried);
  });

  test('the repair crew costs money and is much faster', () => {
    const resort = open();
    const [lift] = resort.lifts;
    expect(resort.sendCrew(lift.id)).not.toBeNull();
    resort.breakLift(lift);
    const { money } = resort.business;
    expect(resort.sendCrew(lift.id)).toBeNull();
    expect(resort.business.money).toBe(money - resort.crewCost);
    expect(resort.sendCrew(lift.id)).not.toBeNull();
    run(resort, REPAIR.crew.seconds + 1);
    expect(lift.broken).toBeNull();
  });

  test('old lifts stop far more often than serviced ones', () => {
    const count = (care: boolean): number => {
      let stops = 0;
      for (const seed of [1, 2, 3, 4]) {
        const resort = new Resort(ramp(0.2), village, seed);
        resort.business.money = 1e9;
        resort.business.weeks = REPAIR.calmWeeks;
        resort.addLift('chair', { x: 2000, z: 2900 }, { x: 2000, z: 2100 });
        const [lift] = resort.lifts;
        let was = false;
        for (let i = 0; i < 1500 / STEP; i++) {
          if (i % 1800 === 0) {
            lift.age = care ? 0 : 1;
          }
          resort.step();
          if (lift.broken !== null && !was) stops++;
          was = lift.broken !== null;
        }
      }
      return stops;
    };
    const [good, bad] = [count(true), count(false)];
    expect(bad).toBeGreaterThan(good + 5);
  });

  test('nobody has to spend the night on a chair', () => {
    const resort = open();
    run(resort, 60);
    resort.breakLift(resort.lifts[0]);
    resort.nightDue = true;
    const night = new Night(resort);
    let last = Infinity;
    for (let i = 0; i < (NIGHT.closing + 2) / STEP && !night.active; i++) {
      last = resort.guests.length;
      night.step(STEP);
    }
    expect(last).toBeLessThanOrEqual(2);
  });

  test('a lift gets better where it stands, and guests stay on it', () => {
    const resort = open();
    run(resort, 60);
    const [lift] = resort.lifts;
    const { bottom, top, id } = lift;
    const riding = resort.guests.filter(g => g.doing === 'riding').length;
    const { money } = resort.business;
    const cost = resort.upgradeCost(lift, 'fast');
    expect(cost).toBeLessThan(resort.liftCost({ ...lift, type: 'fast', work: null }));
    expect(resort.upgradeLift(id, 'fast')).toBeNull();
    expect(resort.business.money).toBe(money - cost);
    expect(resort.lifts[0]).toMatchObject({ id, bottom, top, type: 'fast', age: 0 });
    expect(resort.guests.filter(g => g.doing === 'riding').length).toBe(riding);
    // Never back to a worse one, and not without money.
    expect(resort.upgradeLift(id, 'chair')).not.toBeNull();
    resort.business.money = 1000;
    expect(resort.upgradeLift(id, 'gondola')).toBe('Not enough money');
    expect(resort.lifts[0].type).toBe('fast');
  });
});

describe('avalanches', () => {
  const danger = (resort: Resort) => resort.weather.restore({ ...calm, loose: 40, fresh: 24 });

  test('danger rises with new snow, and falls when it settles', () => {
    const { weather } = open();
    weather.restore({ ...calm, sky: 'storm' });
    for (let i = 0; i < 30; i++) weather.step(1);
    expect(weather.danger).toBeGreaterThanOrEqual(AVALANCHE.closes);
    weather.restore({ ...weather.save(), sky: 'cloudy' });
    for (let i = 0; i < 90; i++) weather.step(1);
    expect(weather.danger).toBe(1);
  });

  test.each(['bluebird', 'boss'] as const)('slopes close about once a winter in %s', mode => {
    let closures = 0;
    for (let seed = 0; seed < 200; seed++) {
      const weather = new Weather(mode, seed * 131, 1500);
      let calmed = true;
      for (let t = 0; t < WEEK * WEEKS_IN_WINTER; t++) {
        weather.step(1);
        if (weather.danger < AVALANCHE.closes - 1) calmed = true;
        else if (weather.danger >= AVALANCHE.closes && calmed) {
          closures++;
          calmed = false;
        }
      }
    }
    expect(closures / 200).toBeGreaterThan(0.7);
    expect(closures / 200).toBeLessThan(2);
  });

  test('only steep slopes close, nobody new skis them, and ski patrol opens them once', () => {
    const resort = open();
    const [easy, steep] = resort.slopes;
    expect([resort.risky(easy), resort.risky(steep)]).toEqual([false, true]);
    run(resort, 60);
    danger(resort);
    run(resort, 1);
    expect(steep.closed).toBeGreaterThan(0);
    expect(easy.closed).toBe(0);
    const on = new Set(resort.guests.filter(g => g.doing === 'skiing' && g.edge?.kind === 'ski' && g.edge.slope.id === steep.id).map(g => g.id));
    run(resort, AVALANCHE.work - 3, () => {
      for (const g of resort.guests) if (g.doing === 'skiing' && g.edge?.kind === 'ski' && g.edge.slope.id === steep.id) expect(on.has(g.id)).toBe(true);
    });
    expect(resort.guests.length).toBeGreaterThan(10);
    danger(resort);
    run(resort, 5);
    expect(steep.closed).toBe(0);
    expect(resort.slides.length).toBeGreaterThan(0);
    danger(resort);
    run(resort, 5);
    expect(steep.closed).toBe(0);
  });

  test('a helicopter opens a slope at once, for money', () => {
    const resort = open();
    const [easy, steep] = resort.slopes;
    danger(resort);
    run(resort, 1);
    const { money } = resort.business;
    expect(resort.blast(steep.id)).toBeNull();
    expect(resort.business.money).toBe(money - resort.helicopterCost);
    expect(steep.closed).toBe(0);
    expect(resort.blast(easy.id)).not.toBeNull();
  });

  test('with every slope closed nobody gets stuck, and guests come back when it opens', () => {
    const resort = open();
    resort.remove(resort.slopes[0].id);
    run(resort, 60);
    expect(resort.guests.length).toBeGreaterThan(5);
    danger(resort);
    run(resort, 1);
    resort.slopes[0].closed = 60;
    const before = resort.stars;
    run(resort, 50);
    // Somebody who is hurt waits for ski patrol.
    expect(resort.guests.filter(g => !g.hurt)).toHaveLength(0);
    expect(resort.demand).toBe(0);
    expect(resort.network.problems.size).toBe(0);
    expect(before === null || resort.stars! > before - 1).toBe(true);
    run(resort, 60);
    expect(resort.guests.length).toBeGreaterThan(3);
  });

  test('snow slides downhill', () => {
    const terrain = ramp(0.5);
    const path = slideFrom(terrain, { x: 2000, z: 2000 });
    expect(path.length).toBeGreaterThan(10);
    for (let i = 1; i < path.length; i++) expect(terrain.height(path[i].x, path[i].z)).toBeLessThan(terrain.height(path[i - 1].x, path[i - 1].z));
  });
});

describe('off the slopes', () => {
  const powder = (resort: Resort) => resort.weather.restore({ ...calm, fresh: 40 });
  const off = (resort: Resort) => resort.guests.filter(g => g.edge?.kind === 'ski' && g.edge.slope.use === 'powder');

  test.each<MountainId>(['kopaonik', 'stmoritz', 'arosa', 'niseko'])('there are real ways down on %s: downhill, and past cliffs, lakes and houses', mountain => {
    const resort = play({ mountain, mode: 'bluebird', orders: sensible(mountain).slice(0, 12), reserve: 0, pass: 1 }, 2);
    const { powder: lines, land } = resort;
    expect(lines.filter(l => !l.tour).length).toBeGreaterThan(1);
    expect(lines.filter(l => l.tour).length).toBeGreaterThan(0);
    for (const { path, drop, tour, from } of lines) {
      expect(drop).toBeGreaterThan(59);
      expect(from === resort.network.village).toBe(tour);
      const bad = path.filter(p => ['water', 'rock', 'wild'].includes(land!.at(p)) || (land!.houseNear(p, 0) && distance(p, path.at(-1)!) > 150));
      expect(bad.length / path.length).toBeLessThan(0.08);
    }
  });

  test('groups of good skiers go when there is new snow, never beginners, and they come back', () => {
    const resort = open(0.3);
    powder(resort);
    let [most, tours] = [0, 0];
    run(resort, 110, () => {
      powder(resort);
      const now = off(resort);
      for (const g of now) expect(g.kind).not.toBe('beginner');
      most = Math.max(most, now.filter(g => !g.tour).length);
      tours = Math.max(tours, now.filter(g => g.tour).length);
    });
    expect(most).toBeGreaterThan(0);
    expect(tours).toBeGreaterThan(1);
    resort.weather.restore(calm);
    run(resort, 40 + 90, () => {
      if (resort.closing) resort.openAgain();
    });
    expect(off(resort).filter(g => !g.tour)).toHaveLength(0);
  });

  test('nobody goes without new snow, in danger, or when the player closed it', () => {
    const resort = open(0.3);
    run(resort, 40, () => expect(off(resort)).toHaveLength(0));
    resort.weather.restore({ ...calm, fresh: 40, loose: 36 });
    expect(resort.powderProblem).not.toBeNull();
    powder(resort);
    expect(resort.powderProblem).toBeNull();
    resort.offPiste = false;
    run(resort, 40, () => expect(off(resort)).toHaveLength(0));
  });

  test('a group on its way up turns around in the evening', () => {
    const resort = open(0.3);
    powder(resort);
    for (let i = 0; i < 100 / STEP && !resort.guests.some(g => g.doing === 'touring' && g.done > 100); i++) resort.step();
    const [guest] = resort.guests.filter(g => g.doing === 'touring' && g.done > 100);
    expect(guest).toBeDefined();
    const at = { ...guest.at };
    resort.close();
    expect(guest.doing).toBe('skiing');
    for (let i = 0; i < 30 / STEP && resort.guests.length > 0; i++) resort.stepClosing();
    expect(resort.guests.includes(guest)).toBe(false);
    expect(distance(guest.at, at)).toBeGreaterThan(50);
  });
});

test('trouble, groups and memories survive saving, wherever everyone is', () => {
  const resort = open();
  resort.weather.restore({ ...calm, fresh: 40 });
  run(resort, 70);
  resort.breakLift(resort.lifts[0]);
  resort.sendCrew(resort.lifts[0].id);
  resort.offPiste = false;
  resort.weather.restore({ ...calm, loose: 36, fresh: 40 });
  run(resort, 2);
  expect(resort.guests.some(g => g.tour)).toBe(true);
  expect(resort.slopes[1].closed).toBeGreaterThan(0);
  const saved = JSON.parse(JSON.stringify(resort.save())) as Saved;
  const back = Resort.load(resort.terrain, village, 9, saved);
  expect(JSON.parse(JSON.stringify(back.save()))).toEqual(saved);
  expect(back.guests.length).toBe(resort.guests.length);
  run(back, 60);
  expect(back.lifts[0].broken).toBeNull();
  expect(back.slopes[1].closed).toBe(0);

  // A save from before any of this.
  for (const key of ['events', 'offPiste', 'safe'] as const) delete saved[key];
  for (const l of saved.lifts) for (const key of ['age', 'broken', 'crew'] as const) delete l[key];
  for (const s of saved.slopes) for (const key of ['use', 'closed'] as const) delete s[key];
  delete saved.weather!.fresh;
  delete saved.weather!.loose;
  saved.live!.guests = saved.live!.guests.filter(g => !g.tour && !(g.edge && g.edge.id < 0));
  for (const g of [...saved.live!.guests, ...(saved.live!.asleep ?? [])]) delete g.diary;
  const old = Resort.load(resort.terrain, village, 9, saved);
  run(old, 50);
  expect(old.guests.length).toBeGreaterThan(5);
  expect(old.slopes[0].use).toBe('ski');
});
