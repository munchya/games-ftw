import type { EnemyKind, TowerKind, Zone } from '../sim/types';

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

export const TOWER_HINTS: Record<TowerKind, string> = {
  arrow: 'Quick and cheap. Weak against beetles.',
  cannon: 'Hits every bug close to its target.',
  frost: 'Slows bugs down.',
  sniper: 'Reaches far and pierces beetle shells.',
};

/** Singular, then plural, for use inside a sentence. */
export const ENEMY_COUNTED: Record<EnemyKind, [string, string]> = {
  normal: ['ant', 'ants'],
  fast: ['cockroach', 'cockroaches'],
  armored: ['beetle', 'beetles'],
  swarm: ['fruit fly', 'fruit flies'],
  boss: ['rat', 'rats'],
};

export const ZONE_HINTS: Record<Zone, string> = {
  board: 'Wooden board: +20% range',
  stove: 'Hot stove: +25% damage',
  water: 'Puddle: too wet to build',
};

export const MELTS = 'Ice would melt on the hot stove.';
