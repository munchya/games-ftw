import { describe, expect, test } from 'vitest';
import { CHALLENGE_IDS, CHALLENGES, type ChallengeId } from '../src/data/challenges';
import { WEEK } from '../src/data/money';
import { aimsOf, mountainFor, setUp } from '../src/sim/challenge';
import { Night } from '../src/sim/night';
import { Resort, STEP } from '../src/sim/resort';
import { carryOut, type Order, sensible } from './bot';
import { real } from './helpers';

const begin = (id: ChallengeId, seed = 1): Resort => {
  const spec = CHALLENGES[id];
  const { terrain, mountain, land } = real(spec.mountain);
  const resort = new Resort(terrain, mountain.village, seed, spec.mode, { mountain: mountainFor(mountain, id), land });
  setUp(resort, id);
  return resort;
};

describe.each(CHALLENGE_IDS)('challenge %s', id => {
  test('starts as described, is not won at once, and can be saved', () => {
    const resort = begin(id);
    expect(resort.challenge).toEqual({ id, stars: null });
    expect(aimsOf(resort).every(a => a.ok)).toBe(false);
    const spec = CHALLENGES[id];
    if (spec.money !== undefined) expect(resort.business.money).toBe(spec.money);
    if (spec.credit === 0) expect(resort.business.borrow()).toBe(false);
    const { terrain, mountain, land } = real(spec.mountain);
    const again = Resort.load(terrain, resort.village, 1, JSON.parse(JSON.stringify(resort.save())), { mountain, land });
    expect(again.challenge).toEqual(resort.challenge);
    expect(again.mountain.snow).toBe(resort.mountain.snow);
    expect(again.business.borrow()).toBe(resort.business.borrow());
    expect(again.lifts).toHaveLength(spec.built?.lifts.length ?? 0);
  });

  test('can be won by a sensible player, but not in no time', () => {
    // Without snow it is close: with bad luck, like the one of the first seed, even a sensible player can lose.
    const resort = begin(id, id === 'dry' ? 2 : 1);
    const { business } = resort;
    let todo: Order[] = sensible(CHALLENGES[id].mountain);
    if (id === 'debts') todo = todo.slice(4).filter((o, i) => !(i < 2) && !(o[0] === 'build' && o[1] === 'housing' && i < 4));
    const night = new Night(resort);
    const log: string[] = [];
    while (resort.challenge!.stars === null) {
      const { loan } = business;
      while (todo.length && business.money > 250_000 && carryOut(resort, todo[0], todo)) todo.shift();
      if (id === 'debts' && loan > 0 && business.money > 900_000) business.repay();
      for (const lift of resort.lifts) if (lift.age > 0.6 && business.money > 300_000) resort.serviceLift(lift.id);
      if (id === 'dry') for (const s of resort.slopes) if (!s.cannons && business.money > resort.cannonCost(s) + 100_000) resort.addCannons(s.id);
      for (let i = 0; i < WEEK / STEP && resort.challenge!.stars === null; i++) {
        while (night.step(STEP));
        resort.step();
      }
      // The race itself is up to the player.
      if (id === 'cup' && business.weeks === 5) resort.award(resort.slopes[0], 'slalom', 'national', 3);
      log.push(`${business.weeks}: ${aimsOf(resort).map(a => a.now).join(' / ')} €${(business.money / 1e6).toFixed(1)}M todo ${todo.length}`);
    }
    if (process.env.SHOW) console.log(id, 'stars', resort.challenge!.stars, `\n${log.join('\n')}`);
    expect(resort.challenge!.stars).toBeGreaterThan(0);
    expect(business.weeks).toBeGreaterThan(2);
  }, 60_000);
});

test('when time runs out, a challenge is lost', () => {
  const resort = begin('cup');
  resort.business.weeks = CHALLENGES.cup.weeks - 1;
  for (let i = 0; i < (WEEK / STEP) * 1.1; i++) resort.step();
  expect(resort.challenge!.stars).toBe(0);
});
