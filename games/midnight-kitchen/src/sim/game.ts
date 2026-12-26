import { ENEMIES } from '../data/enemies';
import { BOSS_FREEZE, POWER_KINDS, POWERS, RUSH_SPEED } from '../data/powers';
import { RULES } from '../data/rules';
import { FLIGHT, TOWERS } from '../data/towers';
import { hpScale, WAVES } from '../data/waves';
import { canBuild, pathLength, positionAt, SHARED_LENGTH } from './path';
import { seeded } from '../../../shared/random';
import { statsAt } from './stats';
import type { AimedPower, EnemyKind, Point, PowerKind, Route, TowerKind, TowerLevel } from './types';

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
  route: Route;
  hp: number;
  maxHp: number;
  /** Tiles walked along its trail. */
  distance: number;
  /** Speed multiplier; 1 when not slowed. */
  slowFactor: number;
  slowLeft: number;
  /** Seconds it still stands frozen. */
  frozenLeft: number;
}

/** Something a tower fired. It follows its bug and does nothing until it lands. */
export interface Shot {
  kind: TowerKind;
  level: 0 | 1 | 2;
  from: Point;
  /** Where the bug is now, or where it was last if it is gone. */
  to: Point;
  /** Seconds in the air so far, and in all. */
  age: number;
  flight: number;
  target: Enemy;
  /** What the tower could do when it fired. */
  stats: TowerLevel;
}

export type Phase = 'ready' | 'countdown' | 'wave' | 'won' | 'lost';

export type GameEvent =
  | { type: 'shot' | 'landed'; shot: Shot }
  | { type: 'built' | 'upgraded' | 'sold'; kind: TowerKind; at: Point }
  | { type: 'power'; power: AimedPower; at: Point }
  | { type: 'power'; power: 'rush'; towers: Point[] }
  | { type: 'unlocked'; power: PowerKind }
  /** `amount` is damage for a hit and gold for a kill. */
  | { type: 'hit' | 'killed'; at: Point; enemy: EnemyKind; amount: number }
  | { type: 'leaked'; cost: number }
  | { type: 'waveStarted' | 'waveCleared'; wave: number }
  | { type: 'won' | 'lost' };

/** Why a power can or can not be used right now. */
export type PowerState = 'locked' | 'cooling' | 'poor' | 'waiting' | 'ready';

interface Target {
  enemy: Enemy;
  left: number;
  at: Point;
}

const ENTRANCES: Route[][] = [['top'], ['bottom'], ['top', 'bottom']];

/** Tiles still to walk; the trails differ in length, so this is what "furthest along" means. */
function tilesLeft(enemy: Enemy): number {
  return pathLength(enemy.route) - enemy.distance;
}

/** Damage after the bug's shell. */
function damageTo(enemy: Enemy, { damage, ignoresArmor }: TowerLevel): number {
  return ignoresArmor ? damage : Math.max(1, damage - ENEMIES[enemy.kind].armor);
}

/** The rules of the game. Knows nothing about drawing, input or real time. */
export class Game {
  gold = RULES.startGold;
  lives = RULES.startLives;
  readonly towers: Tower[] = [];
  readonly enemies: Enemy[] = [];
  /** Shots in the air. */
  shots: Shot[] = [];
  phase: Phase = 'ready';
  /** Last started wave; 0 before the first. */
  wave = 0;
  cleared = 0;
  /** Seconds until the next wave starts by itself. */
  countdown = 0;
  /** Where the current wave comes from. */
  entrances: Route[] = [];
  /** Seconds since the current wave started. */
  waveTime = 0;
  /** Seconds until each power can be used again. */
  readonly powerCooldown: Record<PowerKind, number> = { freeze: 0, blast: 0, rush: 0 };
  /** Seconds the towers still reload faster. */
  rushLeft = 0;
  private nextId = 1;
  private pending: { kind: EnemyKind; route: Route; at: number }[] = [];
  private events: GameEvent[] = [];
  private readonly random: () => number;

  /**
   * The same seed always sends the waves through the same entrances. While `held`
   * says so the player can change nothing, so pausing buys no time to think.
   */
  constructor(
    seed = 1,
    private readonly held: () => boolean = () => false,
  ) {
    this.random = seeded(seed);
  }

  get over(): boolean {
    return this.phase === 'won' || this.phase === 'lost';
  }

  /** Whether the player may build, upgrade, sell, start waves and use powers. */
  get canChange(): boolean {
    return !this.over && !this.held();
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
    if (this.held() || (this.phase !== 'ready' && this.phase !== 'countdown')) return false;
    this.gold += this.earlyBonus();
    this.wave++;
    this.waveTime = 0;
    this.countdown = 0;
    this.phase = 'wave';
    this.entrances = ENTRANCES[Math.floor(this.random() * ENTRANCES.length)];
    const first = this.random() < 0.5 ? 0 : 1;
    this.pending = WAVES[this.wave - 1]
      .flatMap(g => Array.from({ length: g.count }, (_, i) => ({ kind: g.kind, at: g.delay + i * g.interval })))
      .sort((a, b) => a.at - b.at)
      // A split wave alternates, so neither side gets a much bigger half.
      .map((spawn, i) => ({ ...spawn, route: this.entrances[(first + i) % this.entrances.length] }));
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
    if (this.phase !== 'wave') {
      this.moveShots();
      return;
    }
    this.spawnDue();
    this.moveEnemies();
    this.moveShots();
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
      const { kind, route } = this.pending.shift()!;
      const hp = ENEMIES[kind].hp * hpScale(this.wave);
      this.enemies.push({ id: this.nextId++, kind, route, hp, maxHp: hp, distance: 0, slowFactor: 1, slowLeft: 0, frozenLeft: 0 });
    }
    this.waveTime += STEP;
  }

  private moveEnemies(): void {
    for (const enemy of [...this.enemies]) {
      if (enemy.frozenLeft > 0) enemy.frozenLeft = Math.max(0, enemy.frozenLeft - STEP);
      else enemy.distance += ENEMIES[enemy.kind].speed * enemy.slowFactor * STEP;
      enemy.slowLeft = Math.max(0, enemy.slowLeft - STEP);
      if (enemy.slowLeft === 0) enemy.slowFactor = 1;
      if (tilesLeft(enemy) <= 0) {
        const cost = ENEMIES[enemy.kind].leak;
        this.lives = Math.max(0, this.lives - cost);
        this.removeEnemy(enemy);
        this.events.push({ type: 'leaked', cost });
      }
    }
  }

  private moveShots(): void {
    const flying = this.shots;
    this.shots = [];
    for (const shot of flying) {
      const { target } = shot;
      if (target.hp > 0 && tilesLeft(target) > 0) shot.to = positionAt(target.distance, target.route);
      shot.age += STEP;
      if (shot.age < shot.flight - EPSILON) this.shots.push(shot);
      else this.land(shot);
    }
  }

  private land(shot: Shot): void {
    this.events.push({ type: 'landed', shot });
    if (this.over || this.lives === 0) return;
    const { target, to, stats } = shot;
    const { splash } = stats;
    const struck = splash
      ? this.enemies.filter(e => within(positionAt(e.distance, e.route), to, splash))
      : this.enemies.filter(e => e === target);
    for (const enemy of struck) this.strike(enemy, stats);
  }

  private reloadTowers(): void {
    const reloaded = STEP * (this.rushLeft > 0 ? RUSH_SPEED : 1);
    for (const tower of this.towers) tower.cooldown = Math.max(0, tower.cooldown - reloaded);
    this.rushLeft = Math.max(0, this.rushLeft - STEP);
    for (const kind of POWER_KINDS) this.powerCooldown[kind] = Math.max(0, this.powerCooldown[kind] - STEP);
  }

  private fireTowers(): void {
    if (this.enemies.length === 0) return;
    // Closest to the cake first; the oldest goes first in a tie.
    const targets: Target[] = this.enemies
      .map(enemy => ({ enemy, left: tilesLeft(enemy), at: positionAt(enemy.distance, enemy.route) }))
      .sort((a, b) => a.left - b.left || a.enemy.id - b.enemy.id);
    // Bugs that shots in the air will finish off are left alone, so no shot is wasted on them.
    const coming = new Map<Enemy, number>();
    const expect = ({ target, stats }: Shot) => coming.set(target, (coming.get(target) ?? 0) + damageTo(target, stats));
    this.shots.forEach(expect);
    for (const tower of this.towers) {
      if (tower.cooldown > EPSILON) continue;
      const stats = statsAt(tower.kind, tower.level, tower.x, tower.y);
      const target = targets.find(t => t.enemy.hp > (coming.get(t.enemy) ?? 0) && within(tower, t.at, stats.range));
      if (!target) continue;
      tower.cooldown = stats.cooldown;
      tower.aim = target.at;
      const from = { x: tower.x, y: tower.y };
      const flight = FLIGHT[tower.kind](Math.hypot(target.at.x - from.x, target.at.y - from.y));
      const shot: Shot = { kind: tower.kind, level: tower.level, from, to: target.at, age: 0, flight, target: target.enemy, stats };
      this.shots.push(shot);
      expect(shot);
      this.events.push({ type: 'shot', shot });
    }
  }

  private strike(enemy: Enemy, stats: TowerLevel): void {
    const killed = this.hurt(enemy, damageTo(enemy, stats));
    if (!killed && stats.slow && stats.slow.factor <= enemy.slowFactor) {
      enemy.slowFactor = stats.slow.factor;
      enemy.slowLeft = stats.slow.duration;
    }
  }

  /** Returns whether that was the end of it. */
  private hurt(enemy: Enemy, damage: number): boolean {
    const at = positionAt(enemy.distance, enemy.route);
    enemy.hp -= damage;
    this.events.push({ type: 'hit', at, enemy: enemy.kind, amount: damage });
    if (enemy.hp > 0) return false;
    const early = tilesLeft(enemy) > SHARED_LENGTH;
    const bounty = Math.round(ENEMIES[enemy.kind].bounty * (early ? RULES.earlyCatch : 1));
    this.gold += bounty;
    this.removeEnemy(enemy);
    this.events.push({ type: 'killed', at, enemy: enemy.kind, amount: bounty });
    return true;
  }

  powerState(kind: PowerKind): PowerState {
    const { cost, unlockAfter } = POWERS[kind];
    if (this.cleared < unlockAfter) return 'locked';
    if (this.powerCooldown[kind] > 0) return 'cooling';
    if (this.gold < cost) return 'poor';
    return this.phase === 'wave' ? 'ready' : 'waiting';
  }

  /** Returns false, changing nothing, when it can not be used. Sugar Rush needs no spot, the others do. */
  usePower(kind: 'rush'): boolean;
  usePower(kind: AimedPower, at: Point): boolean;
  usePower(kind: PowerKind, at: Point = { x: 0, y: 0 }): boolean {
    if (!this.canChange || this.powerState(kind) !== 'ready') return false;
    const { cost, cooldown, radius, damage, freeze, rush } = POWERS[kind];
    this.gold -= cost;
    this.powerCooldown[kind] = cooldown;
    if (kind === 'rush') {
      this.rushLeft = rush!;
      this.events.push({ type: 'power', power: kind, towers: this.towers.map(({ x, y }) => ({ x, y })) });
      return true;
    }
    this.events.push({ type: 'power', power: kind, at: { ...at } });
    for (const enemy of this.enemies.filter(e => within(at, positionAt(e.distance, e.route), radius))) {
      if (freeze) enemy.frozenLeft = Math.max(enemy.frozenLeft, freeze * (enemy.kind === 'boss' ? BOSS_FREEZE : 1));
      if (damage) this.hurt(enemy, damage * hpScale(this.wave));
    }
    return true;
  }

  private removeEnemy(enemy: Enemy): void {
    this.enemies.splice(this.enemies.indexOf(enemy), 1);
  }

  private clearWave(): void {
    this.cleared = this.wave;
    this.events.push({ type: 'waveCleared', wave: this.wave });
    for (const power of POWER_KINDS) {
      if (POWERS[power].unlockAfter === this.cleared) this.events.push({ type: 'unlocked', power });
    }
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
    if (!this.canChange || this.gold < cost || !canBuild(kind, x, y) || this.towerAt(x, y)) return null;
    this.gold -= cost;
    const tower: Tower = { id: this.nextId++, kind, x, y, level: 0, spent: cost, cooldown: 0, aim: null };
    this.towers.push(tower);
    this.events.push({ type: 'built', kind, at: { x, y } });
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
    if (!this.canChange || !tower || cost === null || this.gold < cost) return false;
    this.gold -= cost;
    tower.spent += cost;
    tower.level = (tower.level + 1) as 1 | 2;
    this.events.push({ type: 'upgraded', kind: tower.kind, at: { x: tower.x, y: tower.y } });
    return true;
  }

  sellValue(id: number): number {
    return Math.floor(((this.tower(id)?.spent ?? 0) * REFUND_PERCENT) / 100);
  }

  sell(id: number): boolean {
    const index = this.towers.findIndex(t => t.id === id);
    if (!this.canChange || index < 0) return false;
    this.gold += this.sellValue(id);
    const [{ kind, x, y }] = this.towers.splice(index, 1);
    this.events.push({ type: 'sold', kind, at: { x, y } });
    return true;
  }

  private tower(id: number): Tower | undefined {
    return this.towers.find(t => t.id === id);
  }
}
