import type { TowerKind, TowerLevel } from '../sim/types';

export const TOWER_KINDS: TowerKind[] = ['arrow', 'cannon', 'frost', 'sniper'];

/** Base level, then the two upgrades. */
export const TOWERS: Record<TowerKind, [TowerLevel, TowerLevel, TowerLevel]> = {
  arrow: [
    { cost: 50, damage: 8, cooldown: 0.5, range: 2.5 },
    { cost: 40, damage: 14, cooldown: 0.45, range: 2.75 },
    { cost: 80, damage: 24, cooldown: 0.4, range: 3 },
  ],
  cannon: [
    { cost: 100, damage: 20, cooldown: 1.5, range: 2.25, splash: 1 },
    { cost: 80, damage: 34, cooldown: 1.4, range: 2.5, splash: 1.1 },
    { cost: 150, damage: 60, cooldown: 1.3, range: 2.75, splash: 1.25 },
  ],
  frost: [
    { cost: 70, damage: 3, cooldown: 1, range: 2.25, slow: { factor: 0.6, duration: 1.5 } },
    { cost: 60, damage: 5, cooldown: 0.9, range: 2.5, slow: { factor: 0.5, duration: 1.75 } },
    { cost: 110, damage: 8, cooldown: 0.8, range: 2.75, slow: { factor: 0.4, duration: 2 } },
  ],
  sniper: [
    { cost: 120, damage: 50, cooldown: 2.2, range: 5, ignoresArmor: true },
    { cost: 100, damage: 90, cooldown: 2, range: 5.5, ignoresArmor: true },
    { cost: 180, damage: 160, cooldown: 1.8, range: 6, ignoresArmor: true },
  ],
};
