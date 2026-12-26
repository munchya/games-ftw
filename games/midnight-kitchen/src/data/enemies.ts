import type { EnemyKind, EnemyStats } from '../sim/types';

export const ENEMIES: Record<EnemyKind, EnemyStats> = {
  normal: { hp: 40, speed: 1.5, armor: 0, bounty: 6, leak: 1 },
  fast: { hp: 25, speed: 2.6, armor: 0, bounty: 6, leak: 1 },
  armored: { hp: 90, speed: 1.1, armor: 12, bounty: 12, leak: 1 },
  swarm: { hp: 14, speed: 1.9, armor: 0, bounty: 2, leak: 1 },
  boss: { hp: 900, speed: 0.8, armor: 4, bounty: 100, leak: 5 },
};
