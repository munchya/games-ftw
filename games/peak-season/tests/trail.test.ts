import { describe, expect, it } from 'vitest';
import type { MountainId } from '../src/data/mountains';
import { SLOPE_WIDTH } from '../src/data/slopes';
import { CHURCH, OLD_HOUSE } from '../src/data/footprints';
import { TRAIL } from '../src/data/trail';
import { awayFromBox, boxAt, boxOf } from '../src/sim/footprint';
import { GOALS } from '../src/sim/goals';
import { tonight } from '../src/sim/grooming';
import { workAlong } from '../src/sim/land';
import { Resort, type Saved, STEP } from '../src/sim/resort';
import { distance, type Point } from '../src/sim/terrain';
import { along } from '../src/sim/slope';
import { planTrail } from '../src/sim/trail';
import { made, ramp, real } from './helpers';
import { LOOPS } from './trails';

const mountains = Object.keys(LOOPS) as MountainId[];
const points = (list: [number, number][]): Point[] => list.map(([x, z]) => ({ x, z }));
const anywhere = () => true;
/** Corners of a loop, `wide` meters from west to east and `tall` from south to north. */
const around = (wide: number, tall: number, x = 2000, z = 3000): Point[] => [{ x, z }, { x: x + wide, z }, { x: x + wide, z: z - tall }, { x, z: z - tall }];

describe('planning a trail', () => {
  it('ends where it starts', () => {
    const { path } = planTrail(ramp(0.02), around(500, 500), anywhere);
    expect(distance(path[0], path[path.length - 1])).toBeLessThan(1);
    expect(planTrail(ramp(0.02), [...around(500, 500), around(500, 500)[0]], anywhere).length).toBeCloseTo(path[path.length - 1].at, 3);
  });

  it('bends as softly at its start as anywhere else', () => {
    const { path } = planTrail(ramp(0.02), around(500, 500), anywhere);
    const turn = (a: Point, b: Point, c: Point) => {
      const by = Math.atan2(c.z - b.z, c.x - b.x) - Math.atan2(b.z - a.z, b.x - a.x);
      return Math.abs(Math.atan2(Math.sin(by), Math.cos(by)));
    };
    const start = turn(path[path.length - 2], path[0], path[1]);
    expect(start).toBeLessThan(Math.max(...path.slice(1, -1).map((p, i) => turn(path[i], p, path[i + 2]))) * 1.2);
  });

  it('may go up and down', () => {
    const plan = planTrail(ramp(0.05), around(500, 500), anywhere);
    expect(plan).toMatchObject({ problem: null, width: TRAIL.width });
    expect(plan.climb).toBeGreaterThan(24);
    expect(plan.drop).toBeCloseTo(plan.climb, 0);
  });

  it.each(mountains)('has room for a trail on %s', id => {
    const { terrain, land } = real(id);
    const plan = planTrail(terrain, points(LOOPS[id]), anywhere, land);
    expect(plan.problem).toBeNull();
    expect(plan.length).toBeGreaterThan(1600);
    expect(plan.length).toBeLessThan(2000);
  });

  it.each([
    [0.02, 500, 500, 'blue'],
    [0.05, 900, 200, 'blue'],
    // Never steep, but up half of the way.
    [0.058, 60, 900, 'red'],
    [0.08, 500, 500, 'red'],
    [0.15, 500, 500, 'black'],
  ])('on a hill of %s, %s m wide and %s m tall, it is %s', (grade, wide, tall, color) => {
    expect(planTrail(ramp(grade), around(wide, tall), anywhere)).toMatchObject({ color, problem: null });
  });

  it('is as steep where it closes as anywhere else', () => {
    const { colors } = planTrail(ramp(0.08), around(500, 500), anywhere);
    expect(colors[0]).toBe(colors[colors.length - 1]);
  });

  it('says what is wrong', () => {
    const problem = (grade: number, clicked: Point[], inVillage = anywhere as (p: Point) => boolean) => planTrail(ramp(grade), clicked, inVillage).problem;
    const outside = 'Start it inside the orange line around the village';
    expect(problem(0.02, around(500, 500), () => false)).toBe(outside);
    expect(problem(0.02, around(500, 500).slice(0, 1), () => false)).toBe(outside);
    // Only the start has to be there.
    expect(problem(0.02, around(500, 500), p => p.z > 2900)).toBeNull();
    expect(problem(0.3, around(500, 500))).toBe('Too steep, try going around');
    expect(problem(0.02, around(100, 100))).toBe('Too short: needs at least 800 m');
    expect(problem(0.02, around(1600, 1700))).toBe('Too long: 6 km at most');
    const thereAndBack = [2000, 2200, 2400, 2600, 2400, 2200].map((x, i) => ({ x, z: i > 3 ? 2992 : 3000 }));
    expect(problem(0.02, thereAndBack)).toBe('Part of it runs along itself');
    expect(problem(0.02, around(500, 500, 4800))).toBe('That is off the map');
    expect(problem(0.02, [])).toBeTruthy();
    expect(problem(0.02, around(500, 500).slice(0, 1))).toBeTruthy();
    expect(problem(0.02, around(700, 500).slice(0, 2))).toBe('A loop needs at least 3 points');
    const { terrain, land } = real('stmoritz');
    const house = land.houses.find(h => land.at(h) === 'open' && h.x > 1000 && h.z > 1000)!;
    expect(planTrail(terrain, around(1, 60, house.x, house.z), anywhere, land).problem).toBe('Houses are in the way');
  });

  it('may cross itself', () => {
    const eight = [[2000, 3000], [2500, 2500], [2500, 3000], [2000, 2500]].map(([x, z]) => ({ x, z }));
    expect(planTrail(ramp(0.02), eight, anywhere).problem).toBeNull();
  });

  it('crosses a frozen lake, which a slope may not', () => {
    const { terrain, land } = real('stmoritz');
    const plan = planTrail(terrain, around(260, 200, 4820, 4900), anywhere, land);
    expect(plan.problem).toBeNull();
    expect(workAlong(land, plan.path, plan.width).problem).toBe('A lake is in the way');
  });
});

const village = { x: 2000, z: 3000 };
/** A mountain in the north, and gentle ground around the village and south of it. */
const valley = () => made((_x, z) => 1000 + (5000 - z) * 0.03 + Math.max(0, 3000 - z) * 0.17);
const loop = around(500, -500, 2060, 3060);
function rich(terrain = valley()): Resort {
  const resort = new Resort(terrain, village, 4);
  resort.business.money = 1e8;
  return resort;
}
function withLift(resort = rich()): Resort {
  expect(resort.addLift('chair', { x: 2000, z: 2900 }, { x: 2000, z: 1900 }).problem).toBeNull();
  expect(resort.addSlope([{ x: 2040, z: 1900 }, { x: 2400, z: 2500 }, { x: 2100, z: 2950 }]).problem).toBeNull();
  return resort;
}
function withTrail(resort = rich()): Resort {
  expect(resort.addTrail(loop).problem).toBeNull();
  return resort;
}

describe('trails of a resort', () => {
  it('are bought and get a name', () => {
    const resort = rich();
    const before = resort.business.money;
    const plan = resort.addTrail(loop);
    expect(resort.trails).toHaveLength(1);
    expect(resort.trails[0]).toMatchObject({ name: 'Trail 1', use: 'trail', width: TRAIL.width, climb: plan.climb, runs: [0], worn: 0 });
    expect(before - resort.business.money).toBe(resort.trailCost(plan));
    expect(resort.slopes).toHaveLength(0);
    expect(resort.runOf(resort.trails[0].id)).toBe(resort.trails[0]);
    resort.business.money = 10;
    expect(resort.planTrail(around(-500, -500, 1870, 3060)).problem).toBe('Not enough money');
  });

  it('cost less than a slope of the same length', () => {
    const resort = rich();
    const plan = resort.planTrail(loop);
    expect(resort.trailCost(plan)).toBeLessThan(resort.slopeCost({ ...plan, width: SLOPE_WIDTH }) / 2);
    const work = { problem: null, forest: 0, scree: 0, roads: 1, streams: 1 };
    const more = (cost: (w: typeof work | null) => number) => cost(work) - cost(null);
    expect(more(w => resort.trailCost({ ...plan, work: w })) / more(w => resort.slopeCost({ ...plan, work: w }))).toBeCloseTo(TRAIL.crossing, 1);
  });

  it('change nothing for lifts, slopes and their guests', () => {
    const look = (r: Resort) => JSON.stringify([r.network.routes.regular.from.map(e => e.length), r.network.places, r.demand, r.fairPass, r.patrolled, [...r.network.problems]]);
    const resort = withLift();
    const before = look(resort);
    withTrail(resort);
    expect(look(resort)).toBe(before);
  });

  it('are saved and come back', () => {
    const resort = withTrail(withLift());
    const [trail] = resort.trails;
    trail.wear[3] = trail.worn = 0.5;
    trail.name = 'Forest trail';
    trail.runs = [7, 3];
    trail.cups = { 'slalom-village': { rank: 2, winter: 1, paid: 1000, now: 2 } };
    trail.best = { slalom: { time: 50, rate: 8 } as never };
    const saved = JSON.parse(JSON.stringify(resort.save())) as Saved;
    const again = Resort.load(valley(), village, 4, saved);
    expect(again.trails[0]).toMatchObject({ id: trail.id, name: 'Forest trail', runs: [7, 3], cups: trail.cups, best: trail.best, length: trail.length, climb: trail.climb, use: 'trail' });
    expect(again.trails[0].wear).toEqual(trail.wear);
    expect(JSON.parse(JSON.stringify(again.save()))).toEqual(saved);
    // What comes next gets a number and a name of its own.
    again.addTrail(around(-500, -500, 1870, 3060));
    expect(again.trails[1].name).toBe('Trail 2');
    expect(again.trails[1].id).toBeGreaterThan(trail.id);
  });

  it('are missing in older saves, which open as they were', () => {
    const resort = withLift();
    for (let i = 0; i < 20 / STEP; i++) resort.step();
    const saved = JSON.parse(JSON.stringify(resort.save())) as Saved;
    const old = JSON.parse(JSON.stringify(saved)) as Saved;
    delete old.trails;
    delete old.built.trails;
    delete old.seasonStart!.trails;
    delete old.seasonStart!.built.trails;
    const again = Resort.load(valley(), village, 4, old);
    expect(again.trails).toEqual([]);
    const { seasonStart: _, ...now } = JSON.parse(JSON.stringify(again.save())) as Saved;
    const { seasonStart: __, ...then } = saved;
    expect(now).toEqual(then);
  });

  it('are groomed at night, with an eighth to a fifth of the work of a slope', () => {
    const resort = withTrail();
    const [trail] = resort.trails;
    resort.ruin(trail, 0.8);
    expect(tonight(resort)).toEqual([{ slope: trail, until: 0 }]);
    // A long one, because prices are rounded.
    const km = (width: number) => resort.groomCost({ length: 100_000, width }) - resort.groomCost({ length: 0, width });
    const [share, slope] = [km(trail.width), km(SLOPE_WIDTH)];
    expect(share / slope).toBeGreaterThan(1 / 8);
    expect(share / slope).toBeLessThan(1 / 5);
    resort.groomAll();
    expect(trail.worn).toBe(0);
    resort.ruin(trail, 0.8);
    expect(resort.groomNow(trail.id)).toBeNull();
    expect(trail.worn).toBe(0);
  });

  it('lose their snow at their lowest point first', () => {
    const resort = withTrail();
    // This one stays as high as the village.
    expect(resort.addTrail(around(-450, 100, 1870, 3060)).problem).toBeNull();
    const [low, high] = resort.trails;
    const { weather, terrain } = resort;
    const lowest = Math.min(...low.path.map(p => terrain.height(p.x, p.z)));
    expect(resort.snowOn(low)).toBeCloseTo(weather.depthAt(lowest), 6);
    expect(lowest).toBeLessThan(terrain.height(low.path[0].x, low.path[0].z) - 10);
    expect(resort.snowOn(low)).toBeLessThan(resort.snowOn(high));
  });

  it.each(mountains)('can be built on %s, from inside the village', id => {
    const { mountain, terrain, land } = real(id);
    const resort = new Resort(terrain, mountain.village, 1, 'bluebird', { mountain, land });
    // As clicks do: one next to the start would end it.
    points(LOOPS[id]).forEach((p, i, all) => expect(i > 2 && distance(p, all[0]) <= TRAIL.closes).toBe(false));
    expect(resort.addTrail(points(LOOPS[id])).problem).toBeNull();
    expect(resort.trails).toHaveLength(1);
  });

  it.each(mountains)('keep off the walls of the houses on %s', id => {
    const { terrain, land } = real(id);
    const path = planTrail(terrain, points(LOOPS[id]), anywhere, land);
    expect(path.problem).toBeNull();
    for (let at = 0; at < path.length; at += 2) expect(land.houseNear(along(path.path, at), TRAIL.width / 2 + 0.8)).toBeUndefined();
  });

  it('and the stations of lifts keep away from each other, but cables may cross a trail', () => {
    const [at, top] = [{ x: 2160, z: 3005 }, { x: 2160, z: 1900 }];
    const resort = withTrail();
    const { x, z } = resort.trails[0].path.reduce((best, p) => (distance(p, at) < distance(best, at) ? p : best));
    const spot = { x, z };
    expect(resort.planLift('chair', spot, { ...top, x: spot.x }).problem).toBe('A trail is in the way');
    const other = rich();
    expect(other.addLift('chair', spot, { ...top, x: spot.x }).problem).toBeNull();
    expect(other.planTrail(resort.trails[0].points).problem).toBe('A lift station is in the way');
  });

  it('are not swallowed by a slope that gets wider', () => {
    const resort = withTrail();
    const { path } = resort.trails[0];
    const beside = path.filter(p => p.at > 40 && p.at < 400);
    expect(beside.length).toBeGreaterThan(3);
    const slope = { id: 900, name: 'Beside', use: 'ski', width: 36, length: 360, price: 0, points: beside, path: beside.map((p, i) => ({ ...p, x: p.x + 24, at: i ? p.at - beside[0].at : 0 })) };
    resort.slopes.push(slope as unknown as (typeof resort.slopes)[number]);
    expect(resort.setWidth(900, 72)).toBe('A trail is in the way');
  });

  it('stay off the village square', () => {
    expect(rich().planTrail(around(500, -500, 1990, 2960)).problem).toBe('The village square is in the way');
  });

  it('are sold for half their price', () => {
    const resort = withTrail();
    const { money } = resort.business;
    const [{ id, price }] = resort.trails;
    expect(resort.remove(id)).toBe(true);
    expect(resort.trails).toHaveLength(0);
    expect(resort.business.money - money).toBe(price / 2);
  });

  it('cost something every week, for their size', () => {
    const resort = rich();
    const week = (r: Resort) => r.save().business && (r as unknown as { running: { id: number; upkeep: number }[] }).running.find(x => x.id === r.trails[0]?.id)?.upkeep;
    withTrail(resort);
    expect(week(resort)).toBeGreaterThan(0);
  });

  it('keep their place', () => {
    const resort = withTrail();
    // Buildings look for a place in the row beside them, or refuse.
    const spots = resort.trails[0].path.filter((_, i) => i % 13 === 0).map(({ x, z }) => resort.planBuilding('rental', { x, z }));
    expect(spots.some(s => s.problem === 'A trail is in the way')).toBe(true);
    for (const { problem, ...b } of spots) if (!problem) for (const p of resort.trails[0].path) expect(awayFromBox(boxOf(b), p)).toBeGreaterThan(TRAIL.width / 2);
    // A slope may cross them, but not take their place.
    const down = (list: [number, number][]) => resort.planSlope(points(list)).problem;
    expect(down([[2300, 2900], [2310, 3300]])).toBeNull();
    expect(down([[2300, 2900], [2590, 3120], [2622, 3440]])).toBe('A trail is in the way');
    expect(resort.planTrail(around(500, -500, 2060, 3064)).problem).toBe('A trail is in the way');
  });

  it('do not run along a slope', () => {
    const resort = rich();
    expect(resort.addSlope([{ x: 2300, z: 2900 }, { x: 2310, z: 3500 }]).problem).toBeNull();
    expect(resort.planTrail(around(500, -300, 2060, 3060)).problem).toBeNull();
    expect(resort.planTrail(around(240, -500, 2060, 3060)).problem).toBe('A slope is in the way');
  });

  it('are worn by whoever is on them, and new snow covers that', () => {
    const resort = withTrail();
    const [trail] = resort.trails;
    resort.ruin(trail, 0.5);
    resort.weather.sky = 'snow';
    (resort as unknown as { snowfall(s: number): void }).snowfall(5);
    expect(trail.worn).toBeLessThan(0.5);
  });

  it('are a goal, and their medals count', () => {
    const resort = rich();
    const goal = GOALS.find(g => g.id === 'trail')!;
    expect(goal).toMatchObject({ name: 'Open a cross-country trail', reward: 60_000 });
    expect(goal.have(resort)).toBeLessThan(goal.want);
    withTrail(resort);
    expect(goal.have(resort)).toBe(goal.want);
    expect(resort.unlocked('national')).toBe(false);
    resort.trails[0].cups = { 'slalom-village': { rank: 1, winter: 1, paid: 1 } };
    expect(resort.medals).toEqual([1, 0, 0]);
    expect(resort.unlocked('national')).toBe(true);
  });
});

describe('trails and the old village', () => {
  it.each(mountains)('no house, church or hut on %s stands on a trail', id => {
    const place = real(id);
    const resort = new Resort(place.terrain, place.mountain.village, 5, 'bluebird', place);
    resort.business.money = 1e9;
    expect(resort.addTrail(points(LOOPS[id])).problem).toBeNull();
    const [trail] = resort.trails;
    const { layout, standing } = resort;
    expect(layout.lots.filter(l => standing.has(l)).length).toBeGreaterThan(5);
    const boxes = [...layout.lots.map(l => ({ l, size: OLD_HOUSE })), { l: layout.church, size: CHURCH }].filter(({ l }) => standing.has(l)).map(({ l, size }) => boxAt(size, l.at, l.turn));
    for (let at = 0; at < trail.length; at += 1) {
      const p = along(trail.path, at);
      for (const box of boxes) expect(awayFromBox(box, p)).toBeGreaterThan(trail.width / 2);
      for (const t of layout.things) if (standing.has(t)) expect(distance(t.at, p)).toBeGreaterThan(trail.width / 2 + t.room - 1);
    }
  });
});
