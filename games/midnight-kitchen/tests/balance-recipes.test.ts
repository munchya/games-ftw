import { expect, test } from 'vitest';
import { RECIPE_IDS } from '../src/data/recipes';
import { SHOOTERS } from '../src/data/towers';
import { playBot, type Style } from './bot';

const PLANS: Style[] = [4, 8].flatMap(upgradeFrom => [false, true].map(early => ({ upgradeFrom, early, left: 'half' as const })));
const games = (style: Partial<Style>, seeds = [1, 2, 3]) => PLANS.flatMap(plan => seeds.map(seed => playBot(SHOOTERS, { ...plan, ...style }, seed)));

test.each(RECIPE_IDS)('with %s first, a mixed defence still wins most games', recipe => {
  const results = games({ recipe });
  expect(results.filter(r => r.phase === 'won').length / results.length).toBeGreaterThan(0.6);
}, 60_000);

test('ignoring the recipes gets clearly less far', () => {
  const won = (style: Partial<Style>) => games(style).filter(r => r.phase === 'won').length;
  expect(won({ recipe: 'none' })).toBeLessThan(won({}) / 2);
}, 60_000);
