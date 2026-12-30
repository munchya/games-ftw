import { expect, test } from 'vitest';
import { WEEK } from '../src/data/money';
import { fits, fullness, pressure } from '../src/sim/crowding';
import { Night } from '../src/sim/night';
import { Resort, STEP } from '../src/sim/resort';
import { ramp } from './helpers';

const slope = (width: number, skiers: number, use: 'ski' | 'sledge' = 'ski') => ({ length: 1100, width, skiers, use });

test('a wider slope holds more people, and nobody minds the first half', () => {
  expect(fits(slope(48, 0))).toBeCloseTo(20);
  expect(fits(slope(72, 0)) / fits(slope(36, 0))).toBeCloseTo(2);
  // Sledge runs are narrow on purpose.
  expect(fits(slope(12, 0, 'sledge'))).toBeCloseTo(20);
  expect(pressure(slope(48, 10))).toBe(0);
  expect(pressure(slope(48, 20))).toBeCloseTo(1);
  expect(pressure(slope(72, 20))).toBeLessThan(0.4);
  expect(pressure(slope(36, 90))).toBe(2);
});

/** Many weeks on the only slope of a small resort, with real nights and always the same snow. */
function busy(width: number, lifts: number) {
  const resort = new Resort(ramp(0.2), { x: 2000, z: 3000 }, 3);
  resort.business.money = 1e9;
  expect(resort.addLift('fast', { x: 2000, z: 2900 }, { x: 2000, z: 2100 }).problem).toBeNull();
  if (lifts > 1) expect(resort.addLift('fast', { x: 1930, z: 2900 }, { x: 1950, z: 2100 }).problem).toBeNull();
  expect(resort.addSlope([{ x: 1975, z: 2100 }, { x: 2250, z: 2500 }, { x: 2030, z: 2900 }], width).problem).toBeNull();
  const night = new Night(resort);
  let [full, crowded, speed, skiing, moments] = [0, 0, 0, 0, 0];
  for (let i = 0; i < (WEEK * 12) / STEP; i++) {
    while (night.step(STEP));
    resort.weather.restore({ sky: 'sunny', left: 1e6, snow: 100, luck: 1 });
    // Always smooth, so only the room differs.
    if (i % 50 === 0) resort.groom(resort.slopes[0], 0);
    resort.step();
    if (i * STEP < WEEK * 3 || i % 30) continue;
    moments++;
    full += fullness(resort.slopes[0]);
    crowded += resort.worries.find(w => w.complaint.kind === 'crowded')?.people ?? 0;
    for (const g of resort.guests) if (g.doing === 'skiing') (speed += g.speed), skiing++;
  }
  return { full: full / moments, crowded: crowded / moments, speed: speed / skiing, mood: resort.mood! };
}

test.each([1, 2])('with the guests of %i fast lifts, a wide slope is less crowded, faster and better liked than a narrow one', lifts => {
  const [narrow, wide] = [busy(36, lifts), busy(72, lifts)];
  expect(narrow.full).toBeGreaterThan(wide.full * 2);
  // With twice the guests even the wide one is too full at times, and everybody says so once.
  if (lifts === 1) expect(narrow.crowded).toBeGreaterThan(wide.crowded * 1.2);
  expect(wide.speed).toBeGreaterThan(narrow.speed);
  expect(wide.mood).toBeGreaterThan(narrow.mood + 0.02);
});

test('between buildings a slope only gets as wide as there is room for', () => {
  const resort = new Resort(ramp(0.2), { x: 2000, z: 3000 }, 3);
  resort.business.money = 1e9;
  const way = [{ x: 2000, z: 2000 }, { x: 2000, z: 2900 }];
  expect(resort.planSlope(way, 72)).toMatchObject({ width: 72, problem: null });
  for (let x = 2040; x < 2100 && resort.buildings.length === 0; x += 2) resort.addBuilding('restaurant', { x, z: 2620 });
  expect(resort.buildings).toHaveLength(1);
  const plan = resort.planSlope(way, 72);
  expect(plan.problem).toBeNull();
  expect(plan.width).toBeLessThan(72);
  expect(plan.width).toBeGreaterThanOrEqual(36);
});

test('slopes in older saves become wider once', () => {
  const resort = new Resort(ramp(0.2), { x: 2000, z: 3000 }, 3);
  resort.business.money = 1e9;
  resort.addSlope([{ x: 2000, z: 2000 }, { x: 2000, z: 2900 }], 36);
  const saved = JSON.parse(JSON.stringify(resort.save()));
  expect(Resort.load(resort.terrain, resort.village, 3, saved).slopes[0].width).toBe(36);
  delete saved.wide;
  expect(Resort.load(resort.terrain, resort.village, 3, saved).slopes[0].width).toBe(48);
});
