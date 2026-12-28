import { expect, test } from 'vitest';
import { WEEK } from '../src/data/money';
import { BOARD, boards, enjoys, GUEST_KINDS, likesOf } from '../src/data/guests';
import { Night } from '../src/sim/night';
import { Resort, STEP } from '../src/sim/resort';
import { ramp } from './helpers';

const village = { x: 2000, z: 3000 };

test('a part of every kind of guest snowboards, and nobody on touring skis', () => {
  for (const kind of GUEST_KINDS) {
    const all = Array.from({ length: 5000 }, (_, id) => ({ id, kind }));
    expect(all.filter(boards).length / all.length).toBeCloseTo(BOARD.share[kind], 1);
    expect(all.some(g => boards({ ...g, tour: true }))).toBe(false);
  }
});

test('snowboarders prefer the park and powder, dislike the flat, and can use the same slopes as skiers', () => {
  for (const kind of GUEST_KINDS) {
    const of = (board: boolean) => ({ kind, id: Array.from({ length: 100 }, (_, id) => id).find(id => boards({ id, kind }) === board)! });
    const [skier, boarder] = [of(false), of(true)];
    for (const color of ['green', 'blue', 'red', 'black'] as const) {
      expect(enjoys(skier, { color })).toBe(likesOf(kind, { color }) ?? 0);
      expect(enjoys(boarder, { color }) > 0).toBe(enjoys(skier, { color }) > 0);
    }
    expect(enjoys(boarder, { color: 'blue', use: 'park' })).toBeGreaterThanOrEqual(enjoys(skier, { color: 'blue', use: 'park' }));
    if (kind !== 'beginner') expect(enjoys(boarder, { color: 'green' })).toBeLessThan(enjoys(skier, { color: 'green' }));
  }
});

test('where there is a choice, snowboarders take the snow park more often and the button lift less often', () => {
  const resort = new Resort(ramp(0.2), village, 3);
  resort.business.money = 1e9;
  expect(resort.addLift('chair', { x: 2000, z: 2900 }, { x: 2000, z: 2100 }).problem).toBeNull();
  expect(resort.addLift('button', { x: 1900, z: 2900 }, { x: 1950, z: 2100 }).problem).toBeNull();
  expect(resort.addSlope([{ x: 1980, z: 2100 }, { x: 2250, z: 2500 }, { x: 2030, z: 2900 }]).problem).toBeNull();
  expect(resort.addSlope([{ x: 1970, z: 2100 }, { x: 1700, z: 2500 }, { x: 1870, z: 2900 }], 36, 'park').problem).toBeNull();
  const night = new Night(resort);
  const seen = { true: { park: 0, slope: 0, button: 0, chair: 0 }, false: { park: 0, slope: 0, button: 0, chair: 0 } };
  const before = new Map<number, unknown>();
  for (let i = 0; i < (WEEK * 14) / STEP; i++) {
    while (night.step(STEP));
    resort.step();
    for (const g of resort.guests) {
      if (!g.edge || before.get(g.id) === g.edge) continue;
      before.set(g.id, g.edge);
      const mine = seen[`${boards(g)}`];
      if (g.edge.kind === 'ski' && g.kind !== 'beginner') mine[g.edge.slope.use === 'park' ? 'park' : 'slope']++;
      if (g.edge.kind === 'ride') mine[g.edge.lift.type === 'button' ? 'button' : 'chair']++;
    }
  }
  const [b, s] = [seen.true, seen.false];
  expect(b.slope + b.park).toBeGreaterThan(50);
  expect(b.park / (b.park + b.slope)).toBeGreaterThan(s.park / (s.park + s.slope));
  expect(b.button / (b.button + b.chair)).toBeLessThan(s.button / (s.button + s.chair));
});
