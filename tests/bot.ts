import { COLS, ROWS } from '../src/data/map';
import { TOWERS } from '../src/data/towers';
import { Game, type Phase } from '../src/sim/game';
import { isBuildable, isPathTile } from '../src/sim/path';
import type { Point, TowerKind } from '../src/sim/types';

export interface Style {
  /** Upgrades come before new towers from this many towers on. */
  upgradeFrom: number;
  /** Starts every wave as soon as it can, for the bonus. */
  early: boolean;
}

/** Free tile with the most path tiles in base range; ties go to the lowest y, then x. */
function bestTile(game: Game, kind: TowerKind): Point | null {
  const { range } = TOWERS[kind][0];
  let best: Point | null = null;
  let bestCover = 0;
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (!isBuildable(x, y) || game.towerAt(x, y)) continue;
      let cover = 0;
      for (let py = 0; py < ROWS; py++) {
        for (let px = 0; px < COLS; px++) {
          if (isPathTile(px, py) && Math.hypot(px - x, py - y) <= range) cover++;
        }
      }
      if (cover > bestCover) {
        best = { x, y };
        bestCover = cover;
      }
    }
  }
  return best;
}

/** Spends gold as soon as it can; returns whether it bought something. */
function buy(game: Game, kinds: TowerKind[], built: number, upgradeFrom: number): 'built' | 'upgraded' | null {
  if (game.towers.length >= upgradeFrom) {
    const options = game.towers
      .map(t => ({ id: t.id, cost: game.upgradeCost(t.id) }))
      .filter((o): o is { id: number; cost: number } => o.cost !== null)
      .sort((a, b) => a.cost - b.cost);
    if (options.length > 0) return game.upgrade(options[0].id) ? 'upgraded' : null;
  }
  const kind = kinds[built % kinds.length];
  if (game.gold < TOWERS[kind][0].cost) return null;
  const tile = bestTile(game, kind);
  return tile && game.build(kind, tile.x, tile.y) ? 'built' : null;
}

/** A plain, unclever player. */
export function playBot(kinds: TowerKind[], { upgradeFrom, early }: Style = { upgradeFrom: 8, early: false }): { cleared: number; lives: number; phase: Phase } {
  const game = new Game();
  let built = 0;
  while (!game.over) {
    for (let bought = kinds.length > 0 ? buy(game, kinds, built, upgradeFrom) : null; bought; bought = buy(game, kinds, built, upgradeFrom)) {
      if (bought === 'built') built++;
    }
    if (game.phase === 'ready' || early) game.startWave();
    game.step();
    game.drainEvents();
  }
  return { cleared: game.cleared, lives: game.lives, phase: game.phase };
}
