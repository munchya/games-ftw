import { RECIPE_EVERY } from './recipes';
import { RULES } from './rules';
import type { EnemyKind, SpawnGroup } from '../sim/types';

const INTERVAL: Record<EnemyKind, number> = {
  normal: 0.9,
  fast: 0.6,
  armored: 1.4,
  swarm: 0.25,
  moth: 0.8,
  snail: 2.5,
  spider: 2.5,
  boss: 1,
  queen: 1,
  raccoon: 1,
};
const GROUP_GAP = 4;

function wave(...groups: [count: number, kind: EnemyKind][]): SpawnGroup[] {
  return groups.map(([count, kind], i) => ({ kind, count, interval: INTERVAL[kind], delay: i * GROUP_GAP }));
}

/** The waves of a normal game; surviving them all wins it. */
export const WAVES: SpawnGroup[][] = [
  wave([8, 'normal']),
  wave([12, 'normal']),
  wave([8, 'normal'], [6, 'fast']),
  wave([20, 'swarm']),
  wave([10, 'normal'], [4, 'armored']),
  wave([8, 'fast'], [6, 'moth']),
  wave([45, 'swarm'], [6, 'normal']),
  wave([1, 'snail'], [8, 'armored'], [6, 'normal']),
  wave([12, 'moth'], [24, 'swarm']),
  wave([1, 'boss'], [10, 'normal']),
  wave([2, 'spider'], [9, 'armored']),
  wave([20, 'fast'], [10, 'normal']),
  wave([60, 'swarm'], [8, 'moth']),
  wave([2, 'snail'], [12, 'armored'], [8, 'fast']),
  wave([3, 'spider'], [16, 'normal'], [35, 'swarm']),
  wave([2, 'snail'], [12, 'armored'], [40, 'swarm']),
  wave([24, 'fast'], [14, 'moth']),
  wave([3, 'spider'], [90, 'swarm'], [8, 'armored']),
  wave([3, 'snail'], [10, 'armored'], [14, 'fast'], [50, 'swarm']),
  wave([2, 'boss'], [2, 'spider'], [8, 'armored'], [10, 'fast'], [40, 'swarm']),
];

/** Endless waves repeat the last ones of the normal game, this many of them. */
const REPEATED = 10;
/** Share of extra bugs in each endless wave over the one before. */
const ENDLESS_GROWTH = 0.06;
/** More than this in one group would only slow things down. */
const MOST = 130;

/** What a wave is made of, counted from 1. There is no last one. */
export function waveAt(number: number): SpawnGroup[] {
  if (number <= WAVES.length) return WAVES[number - 1];
  const beyond = number - WAVES.length;
  const model = WAVES[WAVES.length - REPEATED + ((beyond - 1) % REPEATED)];
  const bugs = model.map(g => ({ ...g, count: Math.min(MOST, Math.ceil(g.count * (1 + beyond * ENDLESS_GROWTH))) }));
  if (number % 10 === 5) return [...wave([1, 'queen']), ...bugs];
  // Instead of the rats; with them it would eat a whole cake.
  if (number % 10 === 0) return [...wave([1, 'raccoon']), ...bugs.filter(g => g.kind !== 'boss')];
  return bugs;
}

/** Enemy health multiplier for a wave, counted from 1. */
export function hpScale(waveNumber: number): number {
  const { hpGrowth, cookingGrowth, endlessGrowth } = RULES;
  const cooking = Math.min(waveNumber, WAVES.length);
  return hpGrowth ** (Math.min(waveNumber, RECIPE_EVERY) - 1) * cookingGrowth ** Math.max(0, cooking - RECIPE_EVERY) * endlessGrowth ** (waveNumber - cooking);
}
