import { BOARD_RANGE, COLS, FROST_DAMAGE, MAPS, ROWS, STOVE_DAMAGE, SUGAR_COOLDOWN } from '../data/maps';
import { TOWERS } from '../data/towers';
import type { MapData, MapId, Point, Route, TowerKind, TowerLevel, Zone } from './types';

export const ROUTE_NAMES: Route[] = ['top', 'bottom'];

const length = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
const measure = (points: Point[]) => points.slice(1).reduce((sum, p, i) => sum + length(points[i], p), 0);

/** The lay of one map: where bugs walk and what each tile is good for. */
export class Track {
  /** Corners of each trail, all the way to the cake. */
  readonly routes: Record<Route, Point[]>;
  /** Length of the stretch both trails share, up to the cake. */
  readonly sharedLength: number;
  private readonly lengths: Record<Route, number>;
  private readonly pathTiles = new Set<string>();

  constructor(
    readonly id: MapId,
    readonly map: MapData = MAPS[id],
  ) {
    const { routes, shared } = map;
    this.routes = { top: [...routes.top, ...shared], bottom: [...routes.bottom, ...shared] };
    this.lengths = { top: measure(this.routes.top), bottom: measure(this.routes.bottom) };
    this.sharedLength = measure(shared);
    for (const route of ROUTE_NAMES) {
      for (let d = 0; d <= this.lengths[route]; d++) {
        const p = this.positionAt(d, route);
        this.pathTiles.add(`${p.x},${p.y}`);
      }
    }
  }

  pathLength(route: Route): number {
    return this.lengths[route];
  }

  /** Point after walking `distance` tiles along a trail, held at both ends. */
  positionAt(distance: number, route: Route): Point {
    const points = this.routes[route];
    let left = Math.max(0, distance);
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      const segment = length(a, b);
      if (left <= segment) {
        const t = left / segment;
        return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      }
      left -= segment;
    }
    return { ...points[points.length - 1] };
  }

  isPathTile(x: number, y: number): boolean {
    return this.pathTiles.has(`${x},${y}`);
  }

  /** The zone a tile belongs to, with the name it has on this map. */
  zoneAt(x: number, y: number): { zone: Zone; name: string } | null {
    return this.map.zones.find(({ from, to }) => x >= from.x && x <= to.x && y >= from.y && y <= to.y) ?? null;
  }

  /** Whether some tower could stand here. */
  isBuildable(x: number, y: number): boolean {
    return (
      Number.isInteger(x) &&
      Number.isInteger(y) &&
      x >= 0 &&
      x < COLS &&
      y >= 0 &&
      y < ROWS &&
      !this.isPathTile(x, y) &&
      this.zoneAt(x, y)?.zone !== 'water'
    );
  }

  /** Whether this kind of tower could stand here: ice melts on heat, and chili can not take frost. */
  canBuild(kind: TowerKind, x: number, y: number): boolean {
    const zone = this.zoneAt(x, y)?.zone;
    return this.isBuildable(x, y) && !(kind === 'frost' && zone === 'stove') && !(kind === 'sniper' && zone === 'frost');
  }

  /** What a tower can do on a given tile, with that tile's zone counted in. */
  statsAt(kind: TowerKind, level: 0 | 1 | 2, x: number, y: number): TowerLevel {
    const stats = TOWERS[kind][level];
    switch (this.zoneAt(x, y)?.zone) {
      case 'board':
        return { ...stats, range: stats.range * BOARD_RANGE };
      case 'stove':
        return { ...stats, damage: stats.damage * STOVE_DAMAGE };
      case 'sugar':
        return { ...stats, cooldown: stats.cooldown * SUGAR_COOLDOWN };
      case 'frost':
        return kind === 'frost' ? { ...stats, damage: stats.damage * FROST_DAMAGE } : stats;
      default:
        return stats;
    }
  }
}

const tracks = new Map<MapId, Track>();

export function trackOf(id: MapId): Track {
  let track = tracks.get(id);
  if (!track) tracks.set(id, (track = new Track(id)));
  return track;
}
