import { expect, test } from 'vitest';
import { DIFFICULTY_IDS } from '../src/data/difficulty';
import { MAP_IDS } from '../src/data/maps';
import type { StarId } from '../src/data/stars';
import { SHOOTERS } from '../src/data/towers';
import type { MapId, TowerKind } from '../src/sim/types';
import { playBot, type Style } from './bot';

const slots = MAP_IDS.flatMap(map => DIFFICULTY_IDS.map(difficulty => ({ map, difficulty })));
const PLANS: Style[] = [5, 7, 9].flatMap(upgradeFrom => (['none', 'half'] as const).map(left => ({ upgradeFrom, left, early: true })));
const MIXES: TowerKind[][] = [SHOOTERS, ['cannon', 'frost'], ['sniper', 'cannon', 'frost', 'arrow'], ['sniper', 'cannon', 'sniper', 'sniper', 'frost', 'frost', 'cannon']];
/** Ways to play that keep to the house rule. */
const RULED: Record<MapId, { mixes: TowerKind[][]; style: Partial<Style> }> = {
  kitchen: { mixes: [['arrow', 'cannon', 'sniper'], ['cannon', 'sniper'], ['cannon', 'sniper', 'sniper']], style: { powersFrom: 3 } },
  picnic: { mixes: MIXES, style: {} },
  fridge: { mixes: MIXES, style: { powersFrom: 3, maxTowers: 12 } },
};

/** Whether some way of playing earns the star; stops at the first. */
function reachable(star: StarId, mixes: TowerKind[][], style: Partial<Style>): boolean {
  return [1, 2, 3].some(seed => PLANS.some(plan => mixes.some(mix => playBot(mix, { ...plan, ...style }, seed).stars.includes(star))));
}

test.each(slots)('every star on $map, $difficulty, can be earned with an empty pantry', slot => {
  expect(reachable('tidy', MIXES, { ...slot, powersFrom: 2 }), 'tidy').toBe(true);
  expect(reachable('rule', RULED[slot.map].mixes, { ...slot, ...RULED[slot.map].style }), 'rule').toBe(true);
}, 60_000);
