import { expect, test } from 'vitest';
import { RULES } from '../src/data/rules';
import { BITES } from '../src/view/scene';

test('the cake has one bite for every life', () => {
  expect(BITES).toBe(RULES.startLives);
});
