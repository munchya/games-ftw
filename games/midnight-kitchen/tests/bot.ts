import { COLS, ROWS } from '../src/data/maps';
import { POWER_KINDS, POWERS } from '../src/data/powers';
import { EMPTY_STOCK, type Stock } from '../src/data/pantry';
import { type RecipeId } from '../src/data/recipes';
import { TOWERS } from '../src/data/towers';
import { Game, type Phase } from '../src/sim/game';
import { ROUTE_NAMES, type Track } from '../src/sim/path';
import type { StarId } from '../src/data/stars';
import type { Difficulty, MapId, Point, TowerKind } from '../src/sim/types';

export interface Style {
  /** Upgrades come before new towers from this many towers on. */
  upgradeFrom: number;
  /** Starts every wave as soon as it can, for the bonus. */
  early: boolean;
  /** Which of its towers, by building order, go to the two trails on the left. */
  left?: 'none' | 'half' | 'all';
  /** Uses a power when this many bugs fit in its circle on the last tiles before the cake. */
  powersFrom?: number;
  map?: MapId;
  difficulty?: Difficulty;
  stock?: Partial<Stock>;
  /** Never has more towers than this. */
  maxTowers?: number;
  /** The recipe it takes whenever it can, or none at all; otherwise the first on offer. */
  recipe?: RecipeId | 'none';
  /** Goes on after a win until it loses, or until this wave. */
  endlessTo?: number;
}

type Focus = 'middle' | 'left';

/** Tiles from best to worst by how much of the focus area a new tower covers; ties go to the lowest y, then x. */
const ranked = new Map<string, Point[]>();

function rankTiles(track: Track, kind: TowerKind, focus: Focus): Point[] {
  const trail = ROUTE_NAMES.flatMap(route => {
    const merge = track.pathLength(route) - track.sharedLength;
    return Array.from({ length: track.pathLength(route) + 1 }, (_, d) => track.positionAt(d, route)).filter(
      (_, d) => focus === 'middle' || d < merge,
    );
  });
  const tiles: (Point & { cover: number })[] = [];
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (!track.canBuild(kind, x, y)) continue;
      const { range } = track.statsAt(kind, 0, x, y);
      const cover = trail.filter(p => Math.hypot(p.x - x, p.y - y) <= range).length;
      if (cover > 0) tiles.push({ x, y, cover });
    }
  }
  return tiles.sort((a, b) => b.cover - a.cover);
}

function bestTile(game: Game, kind: TowerKind, focus: Focus): Point | undefined {
  const key = `${game.track.id} ${kind} ${focus}`;
  if (!ranked.has(key)) ranked.set(key, rankTiles(game.track, kind, focus));
  return ranked.get(key)!.find(({ x, y }) => !game.towerAt(x, y));
}

/** Spends gold as soon as it can; returns whether it bought something. */
function buy(game: Game, kinds: TowerKind[], built: number, { upgradeFrom, left = 'none', maxTowers = Infinity }: Style): 'built' | 'upgraded' | null {
  if (game.towers.length >= upgradeFrom) {
    const options = game.towers
      .map(t => ({ id: t.id, cost: game.upgradeCost(t.id) }))
      .filter((o): o is { id: number; cost: number } => o.cost !== null)
      .sort((a, b) => a.cost - b.cost);
    if (options.length > 0) return game.upgrade(options[0].id) ? 'upgraded' : null;
  }
  if (game.towers.length >= maxTowers) return null;
  const kind = kinds[built % kinds.length];
  if (game.gold < TOWERS[kind][0].cost) return null;
  // In blocks of one rotation, so every kind of tower gets to both places.
  const block = Math.floor(built / kinds.length);
  const focus = left === 'all' || (left === 'half' && block % 2 === 1) ? 'left' : 'middle';
  const tile = bestTile(game, kind, focus);
  return tile && game.build(kind, tile.x, tile.y) ? 'built' : null;
}

const LAST_TILES = 9;

/** Uses each power on the thickest crowd near the cake, if there is one worth it. */
function usePowers(game: Game, from: number): void {
  for (const kind of POWER_KINDS) {
    if (game.powerState(kind) !== 'ready') continue;
    const places = game.enemies.filter(e => game.tilesLeft(e) < LAST_TILES).map(e => game.placeOf(e));
    const crowd = (at: Point) => places.filter(p => Math.hypot(p.x - at.x, p.y - at.y) <= (POWERS[kind].radius || LAST_TILES)).length;
    const best = places.map(at => ({ at, size: crowd(at) })).sort((a, b) => b.size - a.size)[0];
    if (!best || best.size < from) continue;
    if (kind === 'rush') game.usePower(kind);
    else game.usePower(kind, best.at);
  }
}

/** A plain, unclever player. */
export function playBot(kinds: TowerKind[], style: Style = { upgradeFrom: 8, early: false }, seed = 1): { cleared: number; lives: number; phase: Phase; stars: StarId[] } {
  const game = new Game(seed, { map: style.map, difficulty: style.difficulty, stock: { ...EMPTY_STOCK, ...style.stock } });
  let built = 0;
  let stars: StarId[] = [];
  for (;;) {
    if (game.over) {
      if (game.phase === 'won') stars = game.stars();
      if (!style.endlessTo || game.cleared >= style.endlessTo || !game.goOn()) break;
    }
    if (style.endlessTo && game.cleared >= style.endlessTo) break;
    if (game.offer) {
      if (style.recipe === 'none') game.offer = null;
      else game.pick(style.recipe && game.offer.includes(style.recipe) ? style.recipe : game.offer[0]);
    }
    for (let bought = kinds.length > 0 ? buy(game, kinds, built, style) : null; bought; bought = buy(game, kinds, built, style)) {
      if (bought === 'built') built++;
    }
    if (game.phase === 'ready' || style.early) game.startWave();
    if (style.powersFrom && game.enemies.length >= style.powersFrom) usePowers(game, style.powersFrom);
    game.step();
    game.drainEvents();
  }
  return { cleared: game.cleared, lives: game.lives, phase: game.phase, stars };
}
