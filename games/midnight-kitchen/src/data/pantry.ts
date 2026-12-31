import type { TowerKind } from '../sim/types';

export type ItemId = 'jar' | 'bulk' | 'kettle' | 'resale' | 'early' | 'mill' | 'coffee';

/** How many levels of each item the player has. */
export type Stock = Record<ItemId, number>;

export const ITEM_IDS: ItemId[] = ['jar', 'bulk', 'kettle', 'resale', 'early', 'mill', 'coffee'];

export const EMPTY_STOCK: Readonly<Stock> = { jar: 0, bulk: 0, kettle: 0, resale: 0, early: 0, mill: 0, coffee: 0 };

/** `costs` are stars, one for each level. Together they come to all the stars there are. */
export const PANTRY: Record<ItemId, { name: string; hint: string; costs: number[] }> = {
  jar: { name: 'Fuller jar', hint: 'Start every game with 25 more crumbs per level.', costs: [1, 1, 2] },
  bulk: { name: 'Bulk prices', hint: 'Powers cost 10% less per level.', costs: [1, 2] },
  kettle: { name: 'Second kettle', hint: 'Powers come back 10% faster per level.', costs: [1, 2] },
  resale: { name: 'Good as new', hint: 'Selling a tower returns 10% more of its price per level.', costs: [1, 2] },
  early: { name: 'Early bird', hint: 'Starting a wave early pays 1 more crumb a second per level.', costs: [1, 3] },
  mill: { name: 'Pepper Mill', hint: 'A tower that hits every bug close to it at once.', costs: [4] },
  coffee: { name: 'Coffee Pot', hint: 'A tower that makes the towers around it fire faster.', costs: [6] },
};

/** The item a tower has to be bought as, if it is not there from the start. */
export const SOLD_AS: Partial<Record<TowerKind, 'mill' | 'coffee'>> = { mill: 'mill', coffee: 'coffee' };

export const JAR_CRUMBS = 25;
/** Share of the cost and of the wait that each level takes off powers. */
export const BULK_SHARE = 0.1;
export const KETTLE_SHARE = 0.1;
export const RESALE_PERCENT = 10;
