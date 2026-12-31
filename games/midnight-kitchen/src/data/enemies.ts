import type { EnemyKind, EnemyStats } from '../sim/types';

/** The big ones, one at a time. */
export const BOSSES: ReadonlySet<EnemyKind> = new Set<EnemyKind>(['boss', 'queen', 'raccoon']);

export const ENEMIES: Record<EnemyKind, EnemyStats> = {
  normal: { hp: 40, speed: 1.5, armor: 0, bounty: 6, leak: 1 },
  fast: { hp: 25, speed: 2.6, armor: 0, bounty: 6, leak: 1 },
  armored: { hp: 90, speed: 1.1, armor: 12, bounty: 12, leak: 1 },
  swarm: { hp: 14, speed: 1.9, armor: 0, bounty: 2, leak: 1 },
  moth: { hp: 45, speed: 1.8, armor: 0, bounty: 8, leak: 1, ignoresIce: true },
  snail: { hp: 130, speed: 1, armor: 4, bounty: 16, leak: 1, heals: { share: 0.04, radius: 1.8, every: 1.5 } },
  spider: { hp: 130, speed: 1.3, armor: 0, bounty: 14, leak: 1, webs: { range: 2.4, seconds: 3, every: 5 } },
  boss: { hp: 900, speed: 0.8, armor: 4, bounty: 100, leak: 5 },
  queen: { hp: 800, speed: 0.7, armor: 6, bounty: 120, leak: 5, brood: { kind: 'normal', every: 4 } },
  raccoon: { hp: 1100, speed: 0.9, armor: 4, bounty: 160, leak: 10, ignoresIce: true },
};
