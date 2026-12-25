import type { EnemyKind, TowerKind } from '../sim/types';

export const TOWER_NAMES: Record<TowerKind, string> = {
  arrow: 'Toothpick Launcher',
  cannon: 'Popcorn Popper',
  frost: 'Ice Cube Tray',
  sniper: 'Chili Blowgun',
};

export const ENEMY_NAMES: Record<EnemyKind, string> = {
  normal: 'Ant',
  fast: 'Cockroach',
  armored: 'Beetle',
  swarm: 'Fruit fly',
  boss: 'Rat',
};
