import { expect, test } from 'vitest';
import { ITEM_IDS, PANTRY, type Stock } from '../src/data/pantry';
import { SHOOTERS, TOWER_KINDS } from '../src/data/towers';
import { playBot, type Style } from './bot';

const FULL = Object.fromEntries(ITEM_IDS.map(id => [id, PANTRY[id].costs.length])) as Stock;
const STYLES: Style[] = [4, 8].flatMap(upgradeFrom => [false, true].flatMap(early => (['none', 'half', 'all'] as const).map(left => ({ upgradeFrom, early, left }))));

test('pepper mills alone almost never win, with a full pantry', () => {
  const won = STYLES.filter((style, i) => playBot(['mill'], { ...style, stock: FULL }, 1 + (i % 3)).phase === 'won');
  expect(won.length).toBeLessThanOrEqual(1);
}, 60_000);

test('hard still costs cake with everything bought', () => {
  const results = STYLES.flatMap(style => [SHOOTERS, TOWER_KINDS].map((kinds, i) => playBot(kinds, { ...style, stock: FULL, difficulty: 'hard', powersFrom: 3 }, i + 1)));
  console.info('hard, full pantry', results.map(r => r.lives).join(' '));
  expect(results.every(r => r.lives < 20)).toBe(true);
}, 60_000);

test('the pantry helps', () => {
  const won = (stock: Partial<Stock>) => STYLES.filter((style, i) => playBot(SHOOTERS, { ...style, stock, difficulty: 'hard', powersFrom: 3 }, 1 + (i % 3)).phase === 'won').length;
  expect(won(FULL)).toBeGreaterThan(won({}));
}, 60_000);
