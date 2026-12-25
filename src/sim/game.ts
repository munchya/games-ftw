import { ENEMIES } from '../data/enemies';
import { RULES } from '../data/rules';
import { TOWERS } from '../data/towers';
import { hpScale, WAVES } from '../data/waves';
import { isBuildable, PATH_LENGTH, positionAt } from './path';
import type { EnemyKind, Point, TowerKind, TowerLevel } from './types';

const REFUND_PERCENT = 70;
/** Seconds of game time per step. */
export const STEP = 1 / 60;
const COUNTDOWN = 15;
const EARLY_GOLD_PER_SECOND = 2;
/** Absorbs floating point drift in range and timing checks. */
const EPSILON = 1e-9;

function within(a: Point, b: Point, radius: number): boolean {
  return Math.hypot(a.x - b.x, a.y - b.y) <= radius + EPSILON;
}

export interface Tower {
  id: number;
  kind: TowerKind;
  x: number;
  y: number;
  level: 0 | 1 | 2;
  /** Total gold paid, including upgrades. */
  spent: number;
  /** Seconds until it can fire again. */
  cooldown: number;
  /** Where it last fired. */
  aim: Point | null;
}

export interface Enemy {
  id: number;
  kind: EnemyKind;
  hp: number;
  maxHp: number;
  /** Tiles walked along the path. */
  distance: number;
  /** Speed multiplier; 1 when not slowed. */
  slowFactor: number;
  slowLeft: number;
}

export type Phase = 'ready' | 'countdown' | 'wave' | 'won' | 'lost';

export type GameEvent =
  | { type: 'shot'; kind: TowerKind; from: Point; to: Point }
  /** `amount` is damage for a hit and gold for a kill. */
  | { type: 'hit' | 'killed'; at: Point; enemy: EnemyKind; amount: number }
  | { type: 'leaked'; cost: number }
  | { type: 'waveStarted' | 'waveCleared'; wave: number }
  | { type: 'won' | 'lost' };

/** The rules of the game. Knows nothing about drawing, input or real time. */
export class Game {
  gold = RULES.startGold;
  lives = RULES.startLives;
  readonly towers: Tower[] = [];
  readonly enemies: Enemy[] = [];
  phase: Phase = 'ready';
  /** Last started wave; 0 before the first. */
  wave = 0;
  cleared = 0;
  /** Seconds until the next wave starts by itself. */
  countdown = 0;
  private nextId = 1;
  private pending: { kind: EnemyKind; at: number }[] = [];
  private waveTime = 0;
  private events: GameEvent[] = [];

  get over(): boolean {
    return this.phase === 'won' || this.phase === 'lost';
  }

  /** Enemies of the current wave that are walking or still to come. */
  get enemiesLeft(): number {
    return this.pending.length + this.enemies.length;
  }

  /** Gold for starting the next wave right now. */
  earlyBonus(): number {
    return this.phase === 'countdown' ? EARLY_GOLD_PER_SECOND * Math.floor(this.countdown) : 0;
  }

  startWave(): boolean {
    if (this.phase !== 'ready' && this.phase !== 'countdown') return false;
    this.gold += this.earlyBonus();
    this.wave++;
    this.waveTime = 0;
    this.countdown = 0;
    this.phase = 'wave';
    this.pending = WAVES[this.wave - 1]
      .flatMap(g => Array.from({ length: g.count }, (_, i) => ({ kind: g.kind, at: g.delay + i * g.interval })))
      .sort((a, b) => a.at - b.at);
    this.events.push({ type: 'waveStarted', wave: this.wave });
    return true;
  }

  /** Advances the game by STEP seconds. */
  step(): void {
    if (this.phase === 'countdown' || this.phase === 'wave') this.reloadTowers();
    if (this.phase === 'countdown') {
      this.countdown = Math.max(0, this.countdown - STEP);
      if (this.countdown === 0) this.startWave();
    }
    if (this.phase !== 'wave') return;
    this.spawnDue();
    this.moveEnemies();
    if (this.lives > 0) this.fireTowers();
    if (this.lives === 0) this.finish('lost');
    else if (this.pending.length === 0 && this.enemies.length === 0) this.clearWave();
  }

  /** Returns what happened since the last call. */
  drainEvents(): GameEvent[] {
    const events = this.events;
    this.events = [];
    return events;
  }

  private spawnDue(): void {
    while (this.pending.length > 0 && this.pending[0].at <= this.waveTime) {
      const { kind } = this.pending.shift()!;
      const hp = ENEMIES[kind].hp * hpScale(this.wave);
      this.enemies.push({ id: this.nextId++, kind, hp, maxHp: hp, distance: 0, slowFactor: 1, slowLeft: 0 });
    }
    this.waveTime += STEP;
  }

  private moveEnemies(): void {
    for (const enemy of [...this.enemies]) {
      enemy.distance += ENEMIES[enemy.kind].speed * enemy.slowFactor * STEP;
      enemy.slowLeft = Math.max(0, enemy.slowLeft - STEP);
      if (enemy.slowLeft === 0) enemy.slowFactor = 1;
      if (enemy.distance >= PATH_LENGTH) {
        const cost = ENEMIES[enemy.kind].leak;
        this.lives = Math.max(0, this.lives - cost);
        this.removeEnemy(enemy);
        this.events.push({ type: 'leaked', cost });
      }
    }
  }

  private reloadTowers(): void {
    for (const tower of this.towers) tower.cooldown = Math.max(0, tower.cooldown - STEP);
  }

  private fireTowers(): void {
    for (const tower of this.towers) {
      if (tower.cooldown > EPSILON) continue;
      const stats = TOWERS[tower.kind][tower.level];
      const target = this.findTarget(tower, stats.range);
      if (!target) continue;
      tower.cooldown = stats.cooldown;
      const at = positionAt(target.distance);
      tower.aim = at;
      this.events.push({ type: 'shot', kind: tower.kind, from: { x: tower.x, y: tower.y }, to: at });
      const { splash } = stats;
      const struck = splash
        ? this.enemies.filter(e => within(positionAt(e.distance), at, splash))
        : [target];
      for (const enemy of struck) this.strike(enemy, stats);
    }
  }

  /** The enemy furthest along the path within range; the oldest wins a tie. */
  private findTarget(tower: Tower, range: number): Enemy | null {
    let best: Enemy | null = null;
    for (const enemy of this.enemies) {
      if (!within(tower, positionAt(enemy.distance), range)) continue;
      if (!best || enemy.distance > best.distance || (enemy.distance === best.distance && enemy.id < best.id)) {
        best = enemy;
      }
    }
    return best;
  }

  private strike(enemy: Enemy, stats: TowerLevel): void {
    const { armor, bounty } = ENEMIES[enemy.kind];
    const damage = stats.ignoresArmor ? stats.damage : Math.max(1, stats.damage - armor);
    const at = positionAt(enemy.distance);
    enemy.hp -= damage;
    this.events.push({ type: 'hit', at, enemy: enemy.kind, amount: damage });
    if (enemy.hp <= 0) {
      this.gold += bounty;
      this.removeEnemy(enemy);
      this.events.push({ type: 'killed', at, enemy: enemy.kind, amount: bounty });
    } else if (stats.slow && stats.slow.factor <= enemy.slowFactor) {
      enemy.slowFactor = stats.slow.factor;
      enemy.slowLeft = stats.slow.duration;
    }
  }

  private removeEnemy(enemy: Enemy): void {
    this.enemies.splice(this.enemies.indexOf(enemy), 1);
  }

  private clearWave(): void {
    this.cleared = this.wave;
    this.events.push({ type: 'waveCleared', wave: this.wave });
    if (this.wave === WAVES.length) {
      this.finish('won');
    } else {
      this.phase = 'countdown';
      this.countdown = COUNTDOWN;
    }
  }

  private finish(outcome: 'won' | 'lost'): void {
    this.phase = outcome;
    this.events.push({ type: outcome });
  }

  /** Returns null, changing nothing, when the tile or the price rules it out. */
  build(kind: TowerKind, x: number, y: number): Tower | null {
    const { cost } = TOWERS[kind][0];
    if (this.over || this.gold < cost || !isBuildable(x, y) || this.towerAt(x, y)) return null;
    this.gold -= cost;
    const tower: Tower = { id: this.nextId++, kind, x, y, level: 0, spent: cost, cooldown: 0, aim: null };
    this.towers.push(tower);
    return tower;
  }

  towerAt(x: number, y: number): Tower | undefined {
    return this.towers.find(t => t.x === x && t.y === y);
  }

  /** Null at the top level or for an unknown tower. */
  upgradeCost(id: number): number | null {
    const tower = this.tower(id);
    if (!tower || tower.level === 2) return null;
    return TOWERS[tower.kind][tower.level + 1].cost;
  }

  upgrade(id: number): boolean {
    const tower = this.tower(id);
    const cost = this.upgradeCost(id);
    if (this.over || !tower || cost === null || this.gold < cost) return false;
    this.gold -= cost;
    tower.spent += cost;
    tower.level = (tower.level + 1) as 1 | 2;
    return true;
  }

  sellValue(id: number): number {
    return Math.floor(((this.tower(id)?.spent ?? 0) * REFUND_PERCENT) / 100);
  }

  sell(id: number): boolean {
    const index = this.towers.findIndex(t => t.id === id);
    if (this.over || index < 0) return false;
    this.gold += this.sellValue(id);
    this.towers.splice(index, 1);
    return true;
  }

  private tower(id: number): Tower | undefined {
    return this.towers.find(t => t.id === id);
  }
}
