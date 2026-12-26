import type { PowerKind, PowerStats } from '../sim/types';

export const POWER_KINDS: PowerKind[] = ['freeze', 'blast', 'rush'];

export const POWERS: Record<PowerKind, PowerStats> = {
  freeze: { cost: 50, unlockAfter: 3, cooldown: 35, radius: 2, freeze: 3.5 },
  blast: { cost: 90, unlockAfter: 6, cooldown: 45, radius: 1.8, damage: 120 },
  rush: { cost: 60, unlockAfter: 9, cooldown: 60, radius: 0, rush: 6 },
};

/** How much faster towers reload during a Sugar Rush. */
export const RUSH_SPEED = 2;

/** A rat is too big to freeze for the full time. */
export const BOSS_FREEZE = 0.5;
