/** Towers that fire shots at one bug. */
export type ShooterKind = 'arrow' | 'cannon' | 'frost' | 'sniper';
export type TowerKind = ShooterKind | 'mill' | 'coffee';
export type EnemyKind = 'normal' | 'fast' | 'armored' | 'swarm' | 'moth' | 'snail' | 'spider' | 'boss' | 'queen' | 'raccoon';

/** The two trails of a map. */
export type Route = 'top' | 'bottom';
export type Zone = 'board' | 'stove' | 'water' | 'sugar' | 'frost';
export type MapId = 'kitchen' | 'picnic' | 'fridge';
export type Difficulty = 'easy' | 'normal' | 'hard';
/** What the player can do to the bugs directly. */
export type PowerKind = AimedPower | 'rush';
/** Powers that work on a spot the player picks. */
export type AimedPower = 'freeze' | 'blast';

export interface Point {
  x: number;
  y: number;
}

export interface MapData {
  name: string;
  about: string;
  /** From where the trails merge to just past the cake's edge. */
  shared: Point[];
  /** Corners of the trails up to the merge; they start just off the grid. */
  routes: Record<Route, Point[]>;
  /** Where a wave comes from, for use inside a sentence. */
  entrances: Record<Route, string>;
  cake: Point;
  /** Zones as rectangles of whole tiles, both corners included. */
  zones: { zone: Zone; name: string; from: Point; to: Point }[];
  /** What to do, or not to do, for the third star. */
  rule: string;
  /** Bug health multiplier that makes up for an easy or a hard layout. */
  health: number;
}

export interface DifficultyStats {
  /** Multipliers for the bugs. */
  health: number;
  speed: number;
  startGold: number;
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
  /** Hits everything in range at once, without a shot. */
  pulse?: boolean;
  /** Does not attack; towers in range reload this many times as fast. */
  boost?: number;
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
  /** Can not be slowed or frozen. */
  ignoresIce?: boolean;
  /** Gives other bugs around it back this share of their full health, every so many seconds. */
  heals?: { share: number; radius: number; every: number };
  /** Ties up a tower near it for a while, every so many seconds. */
  webs?: { range: number; seconds: number; every: number };
  /** Drops such a bug where it walks, every so many seconds. */
  brood?: { kind: EnemyKind; every: number };
}

export interface SpawnGroup {
  kind: EnemyKind;
  count: number;
  interval: number;
  /** Seconds after the wave starts. */
  delay: number;
}
