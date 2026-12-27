import { DIFFICULTY_IDS } from '../data/difficulty';
import { MAP_IDS } from '../data/maps';
import { POWER_KINDS } from '../data/powers';
import { RULES } from '../data/rules';
import { TOWER_KINDS } from '../data/towers';
import type { Saved } from '../sim/game';
import { trackOf } from '../sim/path';
import type { Store } from './best';

const KEY = 'games-ftw.midnight-kitchen.game';

const isAmount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const isWhole = (value: unknown): value is number => isAmount(value) && Number.isInteger(value);

/** Whether this is a save the game can carry on from; anything else would only break it later. */
function isSaved(value: any): value is Saved {
  if (value?.version !== 1 || !MAP_IDS.includes(value.map) || !DIFFICULTY_IDS.includes(value.difficulty)) return false;
  if (!isWhole(value.seed) || typeof value.endless !== 'boolean') return false;
  if (!isWhole(value.cleared) || value.cleared < 1 || !isAmount(value.gold) || !isAmount(value.countdown)) return false;
  if (!isWhole(value.lives) || value.lives < 1 || value.lives > RULES.startLives) return false;
  if (!POWER_KINDS.every(kind => isAmount(value.powerCooldown?.[kind])) || !Array.isArray(value.towers)) return false;
  const track = trackOf(value.map);
  const taken = new Set<string>();
  return value.towers.every((t: any) => {
    const tile = `${t?.x},${t?.y}`;
    if (!TOWER_KINDS.includes(t?.kind) || ![0, 1, 2].includes(t.level) || !isAmount(t.spent)) return false;
    if (taken.has(tile) || !track.canBuild(t.kind, t.x, t.y)) return false;
    taken.add(tile);
    return true;
  });
}

/** `store` is a function because just reading `window.localStorage` can throw. */
export function loadGame(store: () => Store): Saved | null {
  try {
    const value = JSON.parse(store().getItem(KEY) ?? 'null');
    return isSaved(value) ? value : null;
  } catch {
    return null;
  }
}

/** There is one saved game at a time; null deletes it. */
export function storeGame(store: () => Store, saved: Saved | null): void {
  try {
    if (saved) store().setItem(KEY, JSON.stringify(saved));
    else store().removeItem(KEY);
  } catch {
    // Playing on without saving beats crashing.
  }
}
