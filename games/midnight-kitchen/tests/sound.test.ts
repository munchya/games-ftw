import { expect, test } from 'vitest';
import type { GameEvent } from '../src/sim/game';
import { audible } from '../src/ui/sound';

const shot: GameEvent = { type: 'shot', kind: 'arrow', level: 0, from: { x: 0, y: 0 }, to: { x: 1, y: 0 } };

test('plays at most six sounds a frame and keeps the important ones', () => {
  const events: GameEvent[] = [...Array<GameEvent>(20).fill(shot), { type: 'leaked', cost: 1 }, { type: 'lost' }];
  const picked = audible(events);
  expect(picked).toHaveLength(6);
  expect(picked.map(e => e.type)).toEqual(expect.arrayContaining(['lost', 'leaked']));
});

test('hits are silent, since every shot already makes a sound', () => {
  expect(audible([{ type: 'hit', at: { x: 0, y: 0 }, enemy: 'normal', amount: 8 }])).toEqual([]);
});
