import { ENEMIES } from '../src/data/enemies';
import { STEP, type Enemy, type Game } from '../src/sim/game';
import type { EnemyKind, Route } from '../src/sim/types';

let nextId = 10_000;

/** Puts an enemy straight on the path, bypassing waves. */
export function place(game: Game, kind: EnemyKind, distance: number, hp = ENEMIES[kind].hp, route: Route = 'top'): Enemy {
  const enemy: Enemy = { id: nextId++, kind, route, hp, maxHp: hp, distance, slowFactor: 1, slowLeft: 0, frozenLeft: 0 };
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
