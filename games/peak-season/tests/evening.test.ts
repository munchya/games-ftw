import { expect, test } from 'vitest';
import { type MountainId, MOUNTAINS } from '../src/data/mountains';
import { NIGHT } from '../src/data/weather';
import { Night } from '../src/sim/night';
import { STEP } from '../src/sim/resort';
import { play, sensible } from './bot';

test.each(Object.keys(MOUNTAINS) as MountainId[])('everyone gets home before the groomers start on %s, without a long wait', mountain => {
  const resort = play({ mountain, mode: 'bluebird', orders: sensible(mountain), reserve: 0, pass: 1 }, 7);
  const night = new Night(resort);
  let waited = 0;
  let last = Infinity;
  while (!night.active) {
    last = resort.guests.length;
    if (night.step(STEP)) waited += STEP;
    else resort.step();
  }
  expect(resort.slopes.length).toBe(4);
  // The last one walked in; nobody had to be fetched.
  expect(last).toBeLessThanOrEqual(2);
  expect(waited).toBeLessThan(NIGHT.closing - 20);
});
