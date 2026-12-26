import { BOARD_RANGE, STOVE_DAMAGE } from '../data/map';
import { TOWERS } from '../data/towers';
import { zoneAt } from './path';
import type { TowerKind, TowerLevel } from './types';

/** What a tower can do on a given tile, with that tile's zone counted in. */
export function statsAt(kind: TowerKind, level: 0 | 1 | 2, x: number, y: number): TowerLevel {
  const stats = TOWERS[kind][level];
  switch (zoneAt(x, y)) {
    case 'board':
      return { ...stats, range: stats.range * BOARD_RANGE };
    case 'stove':
      return { ...stats, damage: stats.damage * STOVE_DAMAGE };
    default:
      return stats;
  }
}
