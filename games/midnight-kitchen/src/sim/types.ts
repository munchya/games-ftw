export type TowerKind = 'arrow' | 'cannon' | 'frost' | 'sniper';
export type EnemyKind = 'normal' | 'fast' | 'armored' | 'swarm' | 'boss';

/** The two trails, named after where they start on the left. */
export type Route = 'top' | 'bottom';
export type Zone = 'board' | 'stove' | 'water';
/** What the player can do to the bugs directly. */
export type PowerKind = AimedPower | 'rush';
/** Powers that work on a spot the player picks. */
export type AimedPower = 'freeze' | 'blast';

export interface Point {
  x: number;
  y: number;
}

/** Distances are in tiles, times in seconds. */
export interface TowerLevel {
  cost: number;
  damage: number;
  cooldown: number;
  range: number;
  splash?: number;
  slow?: { factor: number; duration: number };
  ignoresArmor?: boolean;
}

export interface PowerStats {
  /** Crumbs per use. */
  cost: number;
  /** Waves to clear before it can be used. */
  unlockAfter: number;
  /** Seconds between uses. */
  cooldown: number;
  /** 0 for a power that works everywhere, without picking a spot. */
  radius: number;
  /** On wave 1; grows with the health of the bugs, and shells do not help. */
  damage?: number;
  /** Seconds the bugs stand still. */
  freeze?: number;
  /** Seconds the towers reload faster. */
  rush?: number;
}

export interface EnemyStats {
  hp: number;
  speed: number;
  armor: number;
  bounty: number;
  /** Lives lost if it reaches the cake. */
  leak: number;
}

export interface SpawnGroup {
  kind: EnemyKind;
  count: number;
  interval: number;
  /** Seconds after the wave starts. */
  delay: number;
}
