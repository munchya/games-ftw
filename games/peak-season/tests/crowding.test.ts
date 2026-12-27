import { expect, test } from 'vitest';
import { WEEK } from '../src/data/money';
import { fits, fullness, pressure } from '../src/sim/crowding';
import { Night } from '../src/sim/night';
import { Resort, STEP } from '../src/sim/resort';
import { ramp } from './helpers';

const slope = (width: number, skiers: number, use: 'ski' | 'sledge' = 'ski') => ({ length: 1100, width, skiers, use });

test('a wider slope holds more people, and nobody minds the first half', () => {
  expect(fits(slope(36, 0))).toBeCloseTo(20);
  expect(fits(slope(60, 0)) / fits(slope(24, 0))).toBeCloseTo(2.5);
  // Sledge runs are narrow on purpose.
  expect(fits(slope(12, 0, 'sledge'))).toBeCloseTo(20);
  expect(pressure(slope(36, 10))).toBe(0);
  expect(pressure(slope(36, 20))).toBeCloseTo(1);
  expect(pressure(slope(60, 20))).toBeLessThan(0.3);
  expect(pressure(slope(24, 90))).toBe(2);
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
  const [narrow, wide] = [busy(24, lifts), busy(60, lifts)];
  expect(narrow.full).toBeGreaterThan(wide.full * 2);
  expect(narrow.crowded).toBeGreaterThan(wide.crowded * 1.2);
  expect(wide.speed).toBeGreaterThan(narrow.speed);
  expect(wide.mood).toBeGreaterThan(narrow.mood + 0.02);
});
