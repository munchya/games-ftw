export type TowerKind = 'arrow' | 'cannon' | 'frost' | 'sniper';
export type EnemyKind = 'normal' | 'fast' | 'armored' | 'swarm' | 'boss';

/** The two trails, named after where they start on the left. */
export type Route = 'top' | 'bottom';
export type Zone = 'board' | 'stove' | 'water';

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
