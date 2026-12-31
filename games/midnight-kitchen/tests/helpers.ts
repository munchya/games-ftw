import { ENEMIES } from '../src/data/enemies';
import { TOWERS } from '../src/data/towers';
import { STEP, type Enemy, type Game, type Shot } from '../src/sim/game';
import type { EnemyKind, Point, Route, ShooterKind } from '../src/sim/types';

let nextId = 10_000;

/** Puts an enemy straight on the path, bypassing waves. */
export function place(game: Game, kind: EnemyKind, distance: number, hp = ENEMIES[kind].hp, route: Route = 'top'): Enemy {
  const enemy: Enemy = { id: nextId++, kind, route, hp, maxHp: hp, distance, slowFactor: 1, slowLeft: 0, frozenLeft: 0, sinceTrick: 0, burnLeft: 0, burnRate: 0, sinceBurn: 0 };
  game.enemies.push(enemy);
  return enemy;
}

export function run(game: Game, seconds: number): void {
  for (let i = 0; i < Math.round(seconds / STEP); i++) game.step();
}

export function runUntil(game: Game, done: () => boolean, maxSeconds = 600): void {
  for (let i = 0; i < maxSeconds / STEP; i++) {
    if (done()) return;
    game.step();
  }
  throw new Error('condition never met');
}

/** Lets the towers fire once and waits until everything has landed. */
export function volley(game: Game): void {
  game.step();
  runUntil(game, () => game.shots.length === 0, 1);
}

/** A shot on its way, without a game around it. */
export function shotAt(kind: ShooterKind, from: Point, to: Point, level: 0 | 1 | 2 = 2): Shot {
  const target: Enemy = { id: nextId++, kind: 'normal', route: 'top', hp: 1, maxHp: 1, distance: 0, slowFactor: 1, slowLeft: 0, frozenLeft: 0, sinceTrick: 0, burnLeft: 0, burnRate: 0, sinceBurn: 0 };
  return { kind, level, from, to, age: 0, flight: 0.2, target, stats: TOWERS[kind][level] };
}
