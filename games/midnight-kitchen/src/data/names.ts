import type { AimedPower, Difficulty, EnemyKind, PowerKind, TowerKind, Zone } from '../sim/types';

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
  moth: 'Moth',
  snail: 'Snail',
  spider: 'Spider',
  boss: 'Rat',
};

export const TOWER_HINTS: Record<TowerKind, string> = {
  arrow: 'Quick and cheap. Weak against beetles.',
  cannon: 'Hits every bug close to its target.',
  frost: 'Slows bugs down.',
  sniper: 'Reaches far and pierces beetle shells.',
};

export const POWER_NAMES: Record<PowerKind, string> = {
  freeze: 'Deep Freeze',
  blast: 'Boiling Kettle',
  rush: 'Sugar Rush',
};

export const POWER_HINTS: Record<AimedPower, string> = {
  freeze: 'Click the counter to freeze every bug in the circle.',
  blast: 'Click the counter to scald every bug in the circle.',
};

export const PAUSED = 'Resume the game to make changes.';

/** Singular, then plural, for use inside a sentence. */
export const ENEMY_COUNTED: Record<EnemyKind, [string, string]> = {
  normal: ['ant', 'ants'],
  fast: ['cockroach', 'cockroaches'],
  armored: ['beetle', 'beetles'],
  swarm: ['fruit fly', 'fruit flies'],
  moth: ['moth', 'moths'],
  snail: ['snail', 'snails'],
  spider: ['spider', 'spiders'],
  boss: ['rat', 'rats'],
};

/** What a zone does; its name comes from the map. */
export const ZONE_HINTS: Record<Zone, string> = {
  board: '+20% range',
  stove: '+25% damage, but melts ice',
  water: 'too wet to build',
  sugar: 'fires 25% faster',
  frost: 'ice hits 50% harder, but too cold for chili',
};

/** What to expect of a bug, shown before its first wave. */
export const ENEMY_HINTS: Record<EnemyKind, string> = {
  normal: 'Nothing special, but there are many.',
  fast: 'Quick. Do not let them slip past.',
  armored: 'A hard shell. Chili goes right through it.',
  swarm: 'Weak, but they come in clouds. Popcorn hits many at once.',
  moth: 'Ice does not slow or freeze them.',
  snail: 'Heals the bugs around it. Stop it first.',
  spider: 'Ties up towers for a few seconds.',
  boss: 'Takes a lot, and five bites of cake.',
};

export const DIFFICULTY_NAMES: Record<Difficulty, string> = { easy: 'Easy', normal: 'Normal', hard: 'Hard' };

export const DIFFICULTY_HINTS: Record<Difficulty, string> = {
  easy: 'Weaker bugs and more crumbs to start with.',
  normal: 'The way it is meant to be.',
  hard: 'Tougher, faster bugs.',
};

export const MELTS = 'Ice would melt here.';
export const TOO_COLD = 'Too cold for chili here.';
