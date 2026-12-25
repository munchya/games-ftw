import { TOWERS } from '../data/towers';
import { isBuildable } from './path';
import type { TowerKind } from './types';

export const START_GOLD = 150;
export const START_LIVES = 20;
const REFUND_PERCENT = 70;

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
}

export class Game {
  gold = START_GOLD;
  lives = START_LIVES;
  readonly towers: Tower[] = [];
  private nextId = 1;

  /** Returns null, changing nothing, when the tile or the price rules it out. */
  build(kind: TowerKind, x: number, y: number): Tower | null {
    const { cost } = TOWERS[kind][0];
    if (this.gold < cost || !isBuildable(x, y) || this.towerAt(x, y)) return null;
    this.gold -= cost;
    const tower: Tower = { id: this.nextId++, kind, x, y, level: 0, spent: cost, cooldown: 0 };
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
    if (!tower || cost === null || this.gold < cost) return false;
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
    if (index < 0) return false;
    this.gold += this.sellValue(id);
    this.towers.splice(index, 1);
    return true;
  }

  private tower(id: number): Tower | undefined {
    return this.towers.find(t => t.id === id);
  }
}
