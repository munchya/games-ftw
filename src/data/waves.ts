import { RULES } from './rules';
import type { EnemyKind, SpawnGroup } from '../sim/types';

const INTERVAL: Record<EnemyKind, number> = {
  normal: 0.9,
  fast: 0.6,
  armored: 1.4,
  swarm: 0.25,
  boss: 1,
};
const GROUP_GAP = 4;

function wave(...groups: [count: number, kind: EnemyKind][]): SpawnGroup[] {
  return groups.map(([count, kind], i) => ({ kind, count, interval: INTERVAL[kind], delay: i * GROUP_GAP }));
}

export const WAVES: SpawnGroup[][] = [
  wave([8, 'normal']),
  wave([12, 'normal']),
  wave([8, 'normal'], [6, 'fast']),
  wave([20, 'swarm']),
  wave([10, 'normal'], [4, 'armored']),
  wave([14, 'fast']),
  wave([45, 'swarm'], [6, 'normal']),
  wave([8, 'armored'], [8, 'normal']),
  wave([14, 'fast'], [30, 'swarm']),
  wave([1, 'boss'], [10, 'normal']),
  wave([12, 'armored']),
  wave([20, 'fast'], [10, 'normal']),
  wave([75, 'swarm']),
  wave([14, 'armored'], [10, 'fast']),
  wave([20, 'normal'], [45, 'swarm']),
  wave([18, 'armored']),
  wave([30, 'fast'], [8, 'armored']),
  wave([105, 'swarm'], [10, 'armored']),
  wave([20, 'armored'], [20, 'fast']),
  wave([2, 'boss'], [16, 'armored'], [20, 'fast']),
];

/** Enemy health multiplier for a wave, counted from 1. */
export function hpScale(waveNumber: number): number {
  return RULES.hpGrowth ** (waveNumber - 1);
}
