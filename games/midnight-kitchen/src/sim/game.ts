import { DIFFICULTIES } from '../data/difficulty';
import { BOSSES, ENEMIES } from '../data/enemies';
import { FRIDGE_TOWERS } from '../data/maps';
import { BULK_SHARE, EMPTY_STOCK, JAR_CRUMBS, KETTLE_SHARE as WAIT_SHARE, RESALE_PERCENT, SOLD_AS, type Stock } from '../data/pantry';
import { BOSS_FREEZE, POWER_KINDS, POWERS, RUSH_SPEED } from '../data/powers';
import {
  ARMS_SHARE, BRITTLE_SHARE, BUTTER, KETTLE_SHARE, KNIVES_SHARE, RECIPE_EVERY, RECIPE_IDS, type RecipeId, RECIPES, RECIPES_OFFERED, SLICE_BITES, SLOW_BURN, SPLIT, TIP_SHARE,
  TOOTH_SECONDS,
} from '../data/recipes';
import { RULES } from '../data/rules';
import { type StarId, TIDY_LIVES } from '../data/stars';
import { FLIGHT, TOWERS } from '../data/towers';
import { hpScale, waveAt, WAVES } from '../data/waves';
import { type Track, trackOf } from './path';
import { seeded } from '../../../shared/random';
import type { AimedPower, Difficulty, EnemyKind, MapId, Point, PowerKind, Route, ShooterKind, TowerKind, TowerLevel } from './types';

const REFUND_PERCENT = 70;
/** Seconds of game time per step. */
export const STEP = 1 / 60;
const COUNTDOWN = 15;
const EARLY_GOLD_PER_SECOND = 2;
/** Seconds between two bites of a burn, so it does not hurt sixty times a second. */
const BURN_EVERY = 0.5;
/** How long a bug goes on burning after it leaves a patch. */
const PATCH_LINGERS = 0.6;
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
  /** Seconds it still is tied up in a web, unable to fire. */
  webbedLeft: number;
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
  /** Seconds since it last healed or spun a web. */
  sinceTrick: number;
  /** Seconds it still burns, damage a second, and seconds since that last hurt. */
  burnLeft: number;
  burnRate: number;
  sinceBurn: number;
}

/** Burning butter on the counter. */
interface Patch {
  at: Point;
  radius: number;
  rate: number;
  left: number;
}

/** Something a tower fired. It follows its bug and does nothing until it lands. */
export interface Shot {
  kind: ShooterKind;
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
  /** A pepper mill went off, hitting everything within the radius. */
  | { type: 'ground'; at: Point; radius: number; level: 0 | 1 | 2 }
  /** Butter caught fire. */
  | { type: 'patch'; at: Point; radius: number; seconds: number }
  /** Half a toothpick flew on to a second bug. */
  | { type: 'split'; from: Point; at: Point }
  | { type: 'offered' }
  | { type: 'picked'; recipe: RecipeId }
  | { type: 'built' | 'upgraded' | 'sold'; kind: TowerKind; at: Point }
  | { type: 'power'; power: AimedPower; at: Point; radius: number }
  | { type: 'power'; power: 'rush'; towers: Point[] }
  | { type: 'unlocked'; power: PowerKind }
  /** `amount` is damage for a hit and gold for a kill. */
  | { type: 'hit' | 'killed'; at: Point; enemy: EnemyKind; amount: number }
  | { type: 'leaked'; cost: number; at: Point }
  /** A snail healed the bugs around it. */
  | { type: 'healed'; at: Point; radius: number }
  /** A spider tied up the tower at `at`. */
  | { type: 'webbed'; from: Point; at: Point }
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

/** Everything needed to carry on between two waves. Changing it means raising its version. */
export interface Saved {
  version: 2;
  map: MapId;
  difficulty: Difficulty;
  seed: number;
  endless: boolean;
  cleared: number;
  gold: number;
  lives: number;
  countdown: number;
  towers: Pick<Tower, 'kind' | 'x' | 'y' | 'level' | 'spent'>[];
  powerCooldown: Record<PowerKind, number>;
  /** What was bought when the game began. */
  stock: Stock;
  ruleKept: boolean;
  recipes: RecipeId[];
  /** Every recipe that was on offer so far. */
  seen: RecipeId[];
  /** Recipes to choose from, if the choice is still open. */
  offer: RecipeId[] | null;
}

export interface Options {
  map?: MapId;
  difficulty?: Difficulty;
  /** While it says so the player can change nothing, so pausing buys no time to think. */
  held?: () => boolean;
  /** What the player has from the pantry. */
  stock?: Readonly<Stock>;
}

/** The rules of the game. Knows nothing about drawing, input or real time. */
export class Game {
  readonly track: Track;
  readonly difficulty: Difficulty;
  gold: number;
  lives = RULES.startLives;
  readonly towers: Tower[] = [];
  readonly enemies: Enemy[] = [];
  /** Shots in the air. */
  shots: Shot[] = [];
  phase: Phase = 'ready';
  /** Last started wave; 0 before the first. */
  wave = 0;
  cleared = 0;
  /** Whether it goes on after the last wave of a normal game. */
  endless = false;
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
  readonly stock: Stock;
  /** Whether the house rule of the map still holds. */
  ruleKept = true;
  readonly recipes: RecipeId[] = [];
  private readonly seen = new Set<RecipeId>();
  /** Recipes to choose from; the next wave waits until one is picked. */
  offer: RecipeId[] | null = null;
  private patches: Patch[] = [];
  private nextId = 1;
  private pending: { kind: EnemyKind; route: Route; at: number }[] = [];
  private events: GameEvent[] = [];
  private readonly held: () => boolean;

  /** The same seed always sends the waves through the same entrances. */
  constructor(
    readonly seed = 1,
    { map = 'kitchen', difficulty = 'normal', held = () => false, stock = EMPTY_STOCK }: Options = {},
  ) {
    this.track = trackOf(map);
    this.difficulty = difficulty;
    this.held = held;
    this.stock = { ...stock };
    this.gold = DIFFICULTIES[difficulty].startGold + stock.jar * JAR_CRUMBS;
  }

  /** Carries on from a save, between two waves. */
  static restore(saved: Saved, held?: () => boolean): Game {
    const game = new Game(saved.seed, { map: saved.map, difficulty: saved.difficulty, held, stock: saved.stock });
    Object.assign(game, { gold: saved.gold, lives: saved.lives, wave: saved.cleared, cleared: saved.cleared, endless: saved.endless });
    Object.assign(game, { phase: 'countdown', countdown: saved.countdown });
    Object.assign(game, { ruleKept: saved.ruleKept, offer: saved.offer && [...saved.offer] });
    game.recipes.push(...saved.recipes);
    for (const id of saved.seen) game.seen.add(id);
    Object.assign(game.powerCooldown, saved.powerCooldown);
    for (const tower of saved.towers) game.towers.push({ ...tower, id: game.nextId++, cooldown: 0, aim: null, webbedLeft: 0 });
    return game;
  }

  /** Null unless it is between two waves, the only time there is little enough going on to save. */
  save(): Saved | null {
    if (this.phase !== 'countdown') return null;
    const { difficulty, seed, endless, cleared, gold, lives, countdown, ruleKept } = this;
    return {
      version: 2, map: this.track.id, difficulty, seed, endless, cleared, gold, lives, countdown, ruleKept,
      towers: this.towers.map(({ kind, x, y, level, spent }) => ({ kind, x, y, level, spent })),
      powerCooldown: { ...this.powerCooldown },
      stock: { ...this.stock },
      recipes: [...this.recipes],
      seen: [...this.seen],
      offer: this.offer && [...this.offer],
    };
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

  /** Tiles still to walk; the trails differ in length, so this is what "furthest along" means. */
  tilesLeft(enemy: Enemy): number {
    return this.track.pathLength(enemy.route) - enemy.distance;
  }

  placeOf(enemy: Enemy): Point {
    return this.track.positionAt(enemy.distance, enemy.route);
  }

  /** Goes on after a win, with waves that never end. */
  goOn(): boolean {
    if (this.phase !== 'won') return false;
    this.endless = true;
    this.phase = 'countdown';
    this.countdown = COUNTDOWN;
    this.makeOffer();
    return true;
  }

  /** The stars this game has earned: none before the last wave of a normal game is cleared. */
  stars(): StarId[] {
    if (this.phase !== 'won') return [];
    return ['saved', ...(this.lives >= TIDY_LIVES[this.difficulty] ? ['tidy' as const] : []), ...(this.ruleKept ? ['rule' as const] : [])];
  }

  /** Whether this kind of tower is there from the start or was bought. */
  owns(kind: TowerKind): boolean {
    const item = SOLD_AS[kind];
    return !item || this.stock[item] > 0;
  }

  /** How often a recipe was picked. */
  count(recipe: RecipeId): number {
    return this.recipes.filter(r => r === recipe).length;
  }

  /** What a tower can do on a tile, with the tile and the recipes counted in. */
  statsOf(kind: TowerKind, level: 0 | 1 | 2, x: number, y: number): TowerLevel {
    const stats = this.track.statsAt(kind, level, x, y);
    if (this.recipes.length === 0) return stats;
    return { ...stats, range: stats.range * (1 + ARMS_SHARE * this.count('arms')), damage: stats.damage * (1 + KNIVES_SHARE * this.count('knives')) };
  }

  /** How many times as fast a tower here reloads thanks to coffee; the strongest pot counts. */
  boostAt(x: number, y: number): number {
    let best = 1;
    for (const pot of this.towers) {
      if (pot.kind !== 'coffee' || pot.webbedLeft > 0) continue;
      const { boost, range } = this.statsOf(pot.kind, pot.level, pot.x, pot.y);
      if (boost! > best && within(pot, { x, y }, range)) best = boost!;
    }
    return best;
  }

  /** Picks one of the recipes on offer. Works while paused too, as the countdown stands still anyway. */
  pick(recipe: RecipeId): boolean {
    if (!this.offer?.includes(recipe)) return false;
    this.offer = null;
    this.recipes.push(recipe);
    if (recipe === 'slice') this.lives = Math.min(RULES.startLives, this.lives + SLICE_BITES);
    this.events.push({ type: 'picked', recipe });
    return true;
  }

  /** Drawn from the seed: recipes that would do something now and were not picked yet, first of all those not offered before. */
  private makeOffer(): void {
    const random = seeded(this.seed ^ Math.imul(this.cleared, 0x85ebca6b));
    const left = RECIPE_IDS.filter(id => {
      const { tower, power } = RECIPES[id];
      if (this.recipes.includes(id) || (id === 'slice' && this.lives >= RULES.startLives)) return false;
      return (!tower || this.towers.some(t => t.kind === tower)) && (!power || this.cleared >= POWERS[power].unlockAfter);
    });
    const draw = (from: RecipeId[], most: number) => Array.from({ length: Math.min(most, from.length) }, () => from.splice(Math.floor(random() * from.length), 1)[0]);
    const offer = draw(left.filter(id => !this.seen.has(id)), RECIPES_OFFERED);
    offer.push(...draw(left.filter(id => this.seen.has(id)), RECIPES_OFFERED - offer.length));
    // Late in an endless game there may be none left, and the waves just go on.
    if (offer.length === 0) return;
    for (const id of offer) this.seen.add(id);
    this.offer = offer;
    this.events.push({ type: 'offered' });
  }

  /** Gold for starting the next wave right now. */
  earlyBonus(): number {
    return this.phase === 'countdown' ? (EARLY_GOLD_PER_SECOND + this.stock.early) * Math.floor(this.countdown) : 0;
  }

  startWave(): boolean {
    if (this.held() || this.offer || (this.phase !== 'ready' && this.phase !== 'countdown')) return false;
    this.gold += this.earlyBonus();
    this.wave++;
    this.waveTime = 0;
    this.countdown = 0;
    this.phase = 'wave';
    // Drawn anew from the seed for each wave, so a restored game goes on the same way.
    const random = seeded(this.seed ^ Math.imul(this.wave, 0x9e3779b1));
    this.entrances = ENTRANCES[Math.floor(random() * ENTRANCES.length)];
    const first = random() < 0.5 ? 0 : 1;
    this.pending = waveAt(this.wave)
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
    if (this.phase === 'countdown' && !this.offer) {
      this.countdown = Math.max(0, this.countdown - STEP);
      if (this.countdown === 0) this.startWave();
    }
    if (this.phase !== 'wave') {
      this.moveShots();
      return;
    }
    this.spawnDue();
    this.moveEnemies();
    this.useTricks();
    this.burn();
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
      this.spawn(kind, route, 0);
    }
    this.waveTime += STEP;
  }

  private spawn(kind: EnemyKind, route: Route, distance: number): void {
    const hp = ENEMIES[kind].hp * hpScale(this.wave) * DIFFICULTIES[this.difficulty].health * this.track.map.health;
    this.enemies.push({
      id: this.nextId++, kind, route, hp, maxHp: hp, distance, slowFactor: 1, slowLeft: 0, frozenLeft: 0, sinceTrick: 0, burnLeft: 0, burnRate: 0, sinceBurn: 0,
    });
  }

  private moveEnemies(): void {
    const { speed } = DIFFICULTIES[this.difficulty];
    for (const enemy of [...this.enemies]) {
      if (enemy.frozenLeft > 0) enemy.frozenLeft = Math.max(0, enemy.frozenLeft - STEP);
      else enemy.distance += ENEMIES[enemy.kind].speed * speed * enemy.slowFactor * STEP;
      enemy.slowLeft = Math.max(0, enemy.slowLeft - STEP);
      if (enemy.slowLeft === 0) enemy.slowFactor = 1;
      if (this.tilesLeft(enemy) <= 0) {
        const cost = ENEMIES[enemy.kind].leak;
        this.lives = Math.max(0, this.lives - cost);
        this.removeEnemy(enemy);
        this.events.push({ type: 'leaked', cost, at: this.track.map.cake });
      }
    }
  }

  /** Snails heal, spiders spin and queens drop ants, unless they are frozen. */
  private useTricks(): void {
    for (const enemy of [...this.enemies]) {
      const { heals, webs, brood } = ENEMIES[enemy.kind];
      if ((!heals && !webs && !brood) || enemy.frozenLeft > 0) continue;
      enemy.sinceTrick += STEP;
      const at = this.placeOf(enemy);
      if (brood && enemy.sinceTrick >= brood.every) {
        enemy.sinceTrick = 0;
        this.spawn(brood.kind, enemy.route, enemy.distance);
      }
      if (heals && enemy.sinceTrick >= heals.every) {
        enemy.sinceTrick = 0;
        const hurt = this.enemies.filter(e => e.hp < e.maxHp && !ENEMIES[e.kind].heals && within(at, this.placeOf(e), heals.radius));
        for (const e of hurt) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * heals.share);
        if (hurt.length > 0) this.events.push({ type: 'healed', at, radius: heals.radius });
      }
      if (webs && enemy.sinceTrick >= webs.every) {
        const near = this.towers.filter(t => t.webbedLeft === 0 && within(at, t, webs.range));
        if (near.length === 0) continue;
        const tower = near.reduce((a, b) => (Math.hypot(b.x - at.x, b.y - at.y) < Math.hypot(a.x - at.x, a.y - at.y) ? b : a));
        enemy.sinceTrick = 0;
        tower.webbedLeft = webs.seconds;
        this.events.push({ type: 'webbed', from: at, at: { x: tower.x, y: tower.y } });
      }
    }
  }

  /** Sets a bug on fire; of two fires the stronger one counts. */
  private ignite(enemy: Enemy, rate: number, seconds: number): void {
    if (enemy.burnLeft > 0 && rate < enemy.burnRate) return;
    enemy.burnRate = rate;
    enemy.burnLeft = seconds;
  }

  private burn(): void {
    for (const patch of this.patches) {
      patch.left -= STEP;
      for (const enemy of this.enemies) if (within(this.placeOf(enemy), patch.at, patch.radius)) this.ignite(enemy, patch.rate, PATCH_LINGERS);
    }
    this.patches = this.patches.filter(p => p.left > 0);
    for (const enemy of [...this.enemies]) {
      if (enemy.burnLeft <= 0) continue;
      enemy.burnLeft = Math.max(0, enemy.burnLeft - STEP);
      enemy.sinceBurn += STEP;
      if (enemy.sinceBurn < BURN_EVERY - EPSILON) continue;
      enemy.sinceBurn = 0;
      this.hurt(enemy, enemy.burnRate * BURN_EVERY);
    }
  }

  private moveShots(): void {
    const flying = this.shots;
    this.shots = [];
    for (const shot of flying) {
      const { target } = shot;
      if (target.hp > 0 && this.tilesLeft(target) > 0) shot.to = this.placeOf(target);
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
      ? this.enemies.filter(e => within(this.placeOf(e), to, splash))
      : this.enemies.filter(e => e === target);
    for (const enemy of struck) this.strike(enemy, stats);
    this.garnish(shot);
  }

  /** What the recipes add to a shot that landed. */
  private garnish({ kind, target, to, stats }: Shot): void {
    if (kind === 'cannon' && this.count('butter') > 0) {
      const radius = stats.splash!;
      this.patches.push({ at: { ...to }, radius, rate: stats.damage * BUTTER.share * this.count('butter'), left: BUTTER.seconds });
      this.events.push({ type: 'patch', at: { ...to }, radius, seconds: BUTTER.seconds });
    }
    if (kind === 'sniper' && target.hp > 0) this.ignite(target, stats.damage * SLOW_BURN.share * this.count('burn'), this.count('burn') > 0 ? SLOW_BURN.seconds : 0);
    if (kind === 'arrow' && this.count('split') > 0) {
      const near = this.enemies
        .filter(e => e !== target)
        .map(enemy => ({ enemy, at: this.placeOf(enemy), away: 0 }))
        .map(n => ({ ...n, away: Math.hypot(n.at.x - to.x, n.at.y - to.y) }))
        .filter(n => n.away <= SPLIT.reach)
        .sort((a, b) => a.away - b.away)[0];
      if (!near) return;
      this.events.push({ type: 'split', from: { ...to }, at: near.at });
      this.strike(near.enemy, { ...stats, damage: stats.damage * SPLIT.share });
    }
  }

  private reloadTowers(): void {
    const reloaded = STEP * (this.rushLeft > 0 ? RUSH_SPEED : 1);
    for (const tower of this.towers) {
      if (tower.cooldown > 0) tower.cooldown = Math.max(0, tower.cooldown - reloaded * this.boostAt(tower.x, tower.y));
      tower.webbedLeft = Math.max(0, tower.webbedLeft - STEP);
    }
    this.rushLeft = Math.max(0, this.rushLeft - STEP);
    for (const kind of POWER_KINDS) this.powerCooldown[kind] = Math.max(0, this.powerCooldown[kind] - STEP);
  }

  private fireTowers(): void {
    if (this.enemies.length === 0) return;
    // Closest to the cake first; the oldest goes first in a tie.
    const targets: Target[] = this.enemies
      .map(enemy => ({ enemy, left: this.tilesLeft(enemy), at: this.placeOf(enemy) }))
      .sort((a, b) => a.left - b.left || a.enemy.id - b.enemy.id);
    // Bugs that shots in the air will finish off are left alone, so no shot is wasted on them.
    const coming = new Map<Enemy, number>();
    const expect = ({ target, stats }: Shot) => coming.set(target, (coming.get(target) ?? 0) + this.damageTo(target, stats));
    this.shots.forEach(expect);
    for (const tower of this.towers) {
      if (tower.cooldown > EPSILON || tower.webbedLeft > 0) continue;
      const stats = this.statsOf(tower.kind, tower.level, tower.x, tower.y);
      if (stats.boost) continue;
      const target = targets.find(t => t.enemy.hp > (coming.get(t.enemy) ?? 0) && within(tower, t.at, stats.range));
      if (!target) continue;
      tower.cooldown = stats.cooldown;
      tower.aim = target.at;
      const from = { x: tower.x, y: tower.y };
      if (stats.pulse) {
        this.events.push({ type: 'ground', at: from, radius: stats.range, level: tower.level });
        for (const enemy of this.enemies.filter(e => within(from, this.placeOf(e), stats.range))) this.strike(enemy, stats);
        continue;
      }
      const kind = tower.kind as ShooterKind;
      const flight = FLIGHT[kind](Math.hypot(target.at.x - from.x, target.at.y - from.y));
      const shot: Shot = { kind, level: tower.level, from, to: target.at, age: 0, flight, target: target.enemy, stats };
      this.shots.push(shot);
      expect(shot);
      this.events.push({ type: 'shot', shot });
    }
  }

  /** Damage after the bug's shell, and more if it is brittle with cold. */
  private damageTo(enemy: Enemy, { damage, ignoresArmor }: TowerLevel): number {
    const cold = enemy.slowFactor < 1 || enemy.frozenLeft > 0;
    const strength = cold ? damage * (1 + BRITTLE_SHARE * this.count('brittle')) : damage;
    return ignoresArmor ? strength : Math.max(1, strength - ENEMIES[enemy.kind].armor);
  }

  private strike(enemy: Enemy, stats: TowerLevel): void {
    const killed = this.hurt(enemy, this.damageTo(enemy, stats));
    if (!killed && stats.slow && !ENEMIES[enemy.kind].ignoresIce && stats.slow.factor <= enemy.slowFactor) {
      enemy.slowFactor = stats.slow.factor;
      enemy.slowLeft = stats.slow.duration;
    }
  }

  /** Returns whether that was the end of it. */
  private hurt(enemy: Enemy, damage: number): boolean {
    const at = this.placeOf(enemy);
    enemy.hp -= damage;
    this.events.push({ type: 'hit', at, enemy: enemy.kind, amount: damage });
    if (enemy.hp > 0) return false;
    const early = this.tilesLeft(enemy) > this.track.sharedLength;
    const bounty = Math.round(ENEMIES[enemy.kind].bounty * (early ? RULES.earlyCatch : 1) * (1 + TIP_SHARE * this.count('tips')));
    this.gold += bounty;
    this.removeEnemy(enemy);
    this.events.push({ type: 'killed', at, enemy: enemy.kind, amount: bounty });
    return true;
  }

  powerCost(kind: PowerKind): number {
    return Math.round(POWERS[kind].cost * (1 - BULK_SHARE * this.stock.bulk));
  }

  /** Seconds between two uses. */
  powerWait(kind: PowerKind): number {
    return POWERS[kind].cooldown * (1 - WAIT_SHARE * this.stock.kettle);
  }

  powerRadius(kind: PowerKind): number {
    return POWERS[kind].radius * (1 + KETTLE_SHARE * this.count('kettle'));
  }

  powerState(kind: PowerKind): PowerState {
    const { unlockAfter } = POWERS[kind];
    if (this.cleared < unlockAfter) return 'locked';
    if (this.powerCooldown[kind] > 0) return 'cooling';
    if (this.gold < this.powerCost(kind)) return 'poor';
    return this.phase === 'wave' ? 'ready' : 'waiting';
  }

  /** Returns false, changing nothing, when it can not be used. Sugar Rush needs no spot, the others do. */
  usePower(kind: 'rush'): boolean;
  usePower(kind: AimedPower, at: Point): boolean;
  usePower(kind: PowerKind, at: Point = { x: 0, y: 0 }): boolean {
    if (!this.canChange || this.powerState(kind) !== 'ready') return false;
    const { damage, freeze, rush } = POWERS[kind];
    const radius = this.powerRadius(kind);
    this.gold -= this.powerCost(kind);
    this.powerCooldown[kind] = this.powerWait(kind);
    if (this.track.id === 'picnic') this.ruleKept = false;
    if (kind === 'rush') {
      this.rushLeft = rush! + TOOTH_SECONDS * this.count('tooth');
      this.events.push({ type: 'power', power: kind, towers: this.towers.map(({ x, y }) => ({ x, y })) });
      return true;
    }
    this.events.push({ type: 'power', power: kind, at: { ...at }, radius });
    for (const enemy of this.enemies.filter(e => within(at, this.placeOf(e), radius))) {
      if (freeze && !ENEMIES[enemy.kind].ignoresIce) enemy.frozenLeft = Math.max(enemy.frozenLeft, freeze * (BOSSES.has(enemy.kind) ? BOSS_FREEZE : 1));
      if (damage) this.hurt(enemy, damage * hpScale(this.wave));
    }
    return true;
  }

  private removeEnemy(enemy: Enemy): void {
    this.enemies.splice(this.enemies.indexOf(enemy), 1);
  }

  private clearWave(): void {
    this.cleared = this.wave;
    this.patches = [];
    this.events.push({ type: 'waveCleared', wave: this.wave });
    for (const power of POWER_KINDS) {
      if (POWERS[power].unlockAfter === this.cleared) this.events.push({ type: 'unlocked', power });
    }
    if (this.wave === WAVES.length && !this.endless) {
      this.finish('won');
    } else {
      this.phase = 'countdown';
      this.countdown = COUNTDOWN;
      if (this.cleared % RECIPE_EVERY === 0) this.makeOffer();
    }
  }

  private finish(outcome: 'won' | 'lost'): void {
    this.phase = outcome;
    this.events.push({ type: outcome });
  }

  /** Returns null, changing nothing, when the tile or the price rules it out. */
  build(kind: TowerKind, x: number, y: number): Tower | null {
    const { cost } = TOWERS[kind][0];
    if (!this.canChange || !this.owns(kind) || this.gold < cost || !this.track.canBuild(kind, x, y) || this.towerAt(x, y)) return null;
    this.gold -= cost;
    const tower: Tower = { id: this.nextId++, kind, x, y, level: 0, spent: cost, cooldown: 0, aim: null, webbedLeft: 0 };
    this.towers.push(tower);
    if ((this.track.id === 'kitchen' && kind === 'frost') || (this.track.id === 'fridge' && this.towers.length > FRIDGE_TOWERS)) this.ruleKept = false;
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
    return Math.floor(((this.tower(id)?.spent ?? 0) * (REFUND_PERCENT + RESALE_PERCENT * this.stock.resale)) / 100);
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
