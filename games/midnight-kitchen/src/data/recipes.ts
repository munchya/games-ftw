import type { PowerKind, TowerKind } from '../sim/types';

export type RecipeId = 'butter' | 'split' | 'brittle' | 'burn' | 'kettle' | 'tooth' | 'tips' | 'slice' | 'arms' | 'knives';

export interface Recipe {
  name: string;
  hint: string;
  /** What it is good for, in a word or two. */
  tag: string;
  /** Offered only with such a tower standing. */
  tower?: TowerKind;
  /** Offered only once this power is unlocked. */
  power?: PowerKind;
}

/** Waves between two offers, and how many recipes are in one. */
export const RECIPE_EVERY = 5;
export const RECIPES_OFFERED = 3;

/** Share of a toothpick's damage the second bug takes, and how close it has to be to the first. */
export const SPLIT = { share: 0.6, reach: 1.2 };
export const BRITTLE_SHARE = 0.2;
/** `share` is damage a second, as a share of the shot's. */
export const BUTTER = { share: 0.15, seconds: 2 };
export const SLOW_BURN = { share: 0.1, seconds: 3 };
export const KETTLE_SHARE = 0.25;
export const TOOTH_SECONDS = 3;
export const TIP_SHARE = 0.2;
export const SLICE_BITES = 4;
export const ARMS_SHARE = 0.08;
export const KNIVES_SHARE = 0.1;

/** Each can be picked once in a game. */
export const RECIPES: Record<RecipeId, Recipe> = {
  butter: { name: 'Burning butter', hint: 'Popcorn leaves a burning patch for 2 seconds.', tag: 'Popcorn Popper', tower: 'cannon' },
  split: { name: 'Split toothpicks', hint: 'Toothpicks also hit a second bug close by, for 60% of the damage.', tag: 'Toothpick Launcher', tower: 'arrow' },
  brittle: { name: 'Brittle', hint: 'Slowed and frozen bugs take 20% more damage.', tag: 'Ice Cube Tray', tower: 'frost' },
  burn: { name: 'Slow burn', hint: 'Bugs hit by chili go on burning for 3 seconds.', tag: 'Chili Blowgun', tower: 'sniper' },
  kettle: { name: 'Bigger kettle', hint: 'Deep Freeze and Boiling Kettle reach 25% wider.', tag: 'Powers', power: 'freeze' },
  tooth: { name: 'Sweet tooth', hint: 'Sugar Rush lasts 3 seconds longer.', tag: 'Sugar Rush', power: 'rush' },
  tips: { name: 'Tip jar', hint: 'Bugs drop 20% more crumbs.', tag: 'Crumbs' },
  slice: { name: 'Another slice', hint: 'Puts 4 bites of cake back.', tag: 'Cake' },
  arms: { name: 'Long arms', hint: 'All towers reach 8% further.', tag: 'All towers' },
  knives: { name: 'Sharp knives', hint: 'All towers do 10% more damage.', tag: 'All towers' },
};

export const RECIPE_IDS = Object.keys(RECIPES) as RecipeId[];
