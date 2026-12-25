import type { TowerKind, TowerLevel } from '../sim/types';

export const TOWER_KINDS: TowerKind[] = ['arrow', 'cannon', 'frost', 'sniper'];

/** Base level, then the two upgrades. */
export const TOWERS: Record<TowerKind, [TowerLevel, TowerLevel, TowerLevel]> = {
  arrow: [
    { cost: 50, damage: 7, cooldown: 0.5, range: 2.5 },
    { cost: 40, damage: 13, cooldown: 0.45, range: 2.75 },
    { cost: 80, damage: 22, cooldown: 0.4, range: 3 },
  ],
  cannon: [
    { cost: 90, damage: 28, cooldown: 1.5, range: 2.25, splash: 1 },
    { cost: 80, damage: 48, cooldown: 1.4, range: 2.5, splash: 1.1 },
    { cost: 150, damage: 84, cooldown: 1.3, range: 2.75, splash: 1.25 },
  ],
  frost: [
    { cost: 60, damage: 12, cooldown: 1, range: 2.25, slow: { factor: 0.5, duration: 1.5 } },
    { cost: 60, damage: 20, cooldown: 0.9, range: 2.5, slow: { factor: 0.4, duration: 1.75 } },
    { cost: 110, damage: 32, cooldown: 0.8, range: 2.75, slow: { factor: 0.3, duration: 2 } },
  ],
  sniper: [
    { cost: 120, damage: 52, cooldown: 2.64, range: 5, ignoresArmor: true },
    { cost: 100, damage: 93, cooldown: 2.4, range: 5.5, ignoresArmor: true },
    { cost: 180, damage: 166, cooldown: 2.16, range: 6, ignoresArmor: true },
  ],
};
