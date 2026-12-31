import { DIFFICULTY_IDS } from '../data/difficulty';
import { MAP_IDS } from '../data/maps';
import { POWER_KINDS } from '../data/powers';
import { EMPTY_STOCK, ITEM_IDS, SOLD_AS } from '../data/pantry';
import { RECIPE_IDS } from '../data/recipes';
import { RULES } from '../data/rules';
import { TOWER_KINDS } from '../data/towers';
import type { Saved } from '../sim/game';
import { trackOf } from '../sim/path';
import type { TowerKind } from '../sim/types';
import type { Store } from './best';
import { cleanStock } from './progress';

const KEY = 'games-ftw.midnight-kitchen.game';

const isAmount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const isWhole = (value: unknown): value is number => isAmount(value) && Number.isInteger(value);

/** Whether this is a save the game can carry on from; anything else would only break it later. */
function isSaved(value: any): value is Saved {
  if (value?.version !== 2 || !MAP_IDS.includes(value.map) || !DIFFICULTY_IDS.includes(value.difficulty)) return false;
  if (!isWhole(value.seed) || typeof value.endless !== 'boolean') return false;
  if (!isWhole(value.cleared) || value.cleared < 1 || !isAmount(value.gold) || !isAmount(value.countdown)) return false;
  if (!isWhole(value.lives) || value.lives < 1 || value.lives > RULES.startLives) return false;
  if (!POWER_KINDS.every(kind => isAmount(value.powerCooldown?.[kind])) || !Array.isArray(value.towers)) return false;
  if (typeof value.ruleKept !== 'boolean' || !ITEM_IDS.every(id => cleanStock(value.stock)[id] === value.stock?.[id])) return false;
  if (!Array.isArray(value.recipes) || !value.recipes.every((id: any) => RECIPE_IDS.includes(id))) return false;
  if (!Array.isArray(value.seen) || !value.seen.every((id: any) => RECIPE_IDS.includes(id))) return false;
  if (value.offer !== null && !(Array.isArray(value.offer) && value.offer.length > 0 && value.offer.every((id: any) => RECIPE_IDS.includes(id)))) return false;
  const track = trackOf(value.map);
  const taken = new Set<string>();
  return value.towers.every((t: any) => {
    const tile = `${t?.x},${t?.y}`;
    if (!TOWER_KINDS.includes(t?.kind) || ![0, 1, 2].includes(t.level) || !isAmount(t.spent)) return false;
    const item = SOLD_AS[t.kind as TowerKind];
    if (item && value.stock[item] === 0) return false;
    if (taken.has(tile) || !track.canBuild(t.kind, t.x, t.y)) return false;
    taken.add(tile);
    return true;
  });
}

/** A save from before the pantry and the recipes. Nobody knows whether it kept the house rule, so it did not. */
function upgraded(value: any): unknown {
  // One from the days when recipes could come up again.
  if (value?.version === 2 && value.seen === undefined) return { ...value, seen: value.recipes };
  return value?.version === 1 ? { ...value, version: 2, stock: { ...EMPTY_STOCK }, ruleKept: false, recipes: [], seen: [], offer: null } : value;
}

/** `store` is a function because just reading `window.localStorage` can throw. */
export function loadGame(store: () => Store): Saved | null {
  try {
    const value = upgraded(JSON.parse(store().getItem(KEY) ?? 'null'));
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
