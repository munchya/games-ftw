import type { ShooterKind, TowerKind, TowerLevel } from '../sim/types';

/** The towers there are from the start. */
export const SHOOTERS: ShooterKind[] = ['arrow', 'cannon', 'frost', 'sniper'];
export const TOWER_KINDS: TowerKind[] = [...SHOOTERS, 'mill', 'coffee'];

/** Base level, then the two upgrades. */
export const TOWERS: Record<TowerKind, [TowerLevel, TowerLevel, TowerLevel]> = {
  arrow: [
    { cost: 50, damage: 6, cooldown: 0.5, range: 2.5 },
    { cost: 40, damage: 10, cooldown: 0.45, range: 2.75 },
    { cost: 80, damage: 18, cooldown: 0.4, range: 3 },
  ],
  cannon: [
    { cost: 90, damage: 20, cooldown: 1.5, range: 2.25, splash: 1 },
    { cost: 80, damage: 34, cooldown: 1.4, range: 2.5, splash: 1.1 },
    { cost: 150, damage: 59, cooldown: 1.3, range: 2.75, splash: 1.25 },
  ],
  frost: [
    { cost: 60, damage: 16, cooldown: 1, range: 2.25, slow: { factor: 0.5, duration: 1.5 } },
    { cost: 60, damage: 26, cooldown: 0.9, range: 2.5, slow: { factor: 0.4, duration: 1.75 } },
    { cost: 110, damage: 42, cooldown: 0.8, range: 2.75, slow: { factor: 0.3, duration: 2 } },
  ],
  sniper: [
    { cost: 120, damage: 47, cooldown: 2.64, range: 5, ignoresArmor: true },
    { cost: 100, damage: 84, cooldown: 2.4, range: 5.5, ignoresArmor: true },
    { cost: 180, damage: 149, cooldown: 2.16, range: 6, ignoresArmor: true },
  ],
  mill: [
    { cost: 80, damage: 9, cooldown: 1, range: 1.6, pulse: true },
    { cost: 70, damage: 15, cooldown: 0.9, range: 1.75, pulse: true },
    { cost: 140, damage: 26, cooldown: 0.8, range: 1.9, pulse: true },
  ],
  coffee: [
    { cost: 100, damage: 0, cooldown: 0, range: 1.6, boost: 1.2 },
    { cost: 90, damage: 0, cooldown: 0, range: 1.8, boost: 1.3 },
    { cost: 160, damage: 0, cooldown: 0, range: 2, boost: 1.4 },
  ],
};

/** Seconds a shot is in the air, by the tiles it has to cover. */
export const FLIGHT: Record<ShooterKind, (tiles: number) => number> = {
  arrow: tiles => Math.max(0.06, tiles / 18),
  // Lobbed, so near and far take the same time.
  cannon: () => 0.3,
  frost: tiles => Math.max(0.09, tiles / 17),
  sniper: tiles => Math.max(0.05, tiles / 38),
};
