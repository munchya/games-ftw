import type { MapData, MapId } from '../sim/types';

export const COLS = 20;
export const ROWS = 12;

export const MAP_IDS: MapId[] = ['kitchen', 'picnic', 'fridge'];

export const MAPS: Record<MapId, MapData> = {
  kitchen: {
    name: 'Midnight Kitchen',
    about: 'Two trails of syrup meet in the middle of the counter.',
    routes: {
      top: [{ x: -1, y: 1 }, { x: 6, y: 1 }, { x: 6, y: 4 }, { x: 10, y: 4 }],
      bottom: [{ x: -1, y: 10 }, { x: 3, y: 10 }, { x: 3, y: 7 }, { x: 7, y: 7 }, { x: 7, y: 9 }, { x: 10, y: 9 }],
    },
    shared: [{ x: 10, y: 6 }, { x: 13, y: 6 }, { x: 13, y: 2 }, { x: 17, y: 2 }, { x: 17, y: 9 }, { x: 20, y: 9 }],
    entrances: { top: 'from the top', bottom: 'from the bottom' },
    cake: { x: 21.3, y: 9 },
    zones: [
      { zone: 'board', name: 'Wooden board', from: { x: 11, y: 4 }, to: { x: 12, y: 5 } },
      { zone: 'stove', name: 'Hot stove', from: { x: 14, y: 3 }, to: { x: 16, y: 5 } },
      { zone: 'water', name: 'Puddle', from: { x: 4, y: 8 }, to: { x: 6, y: 9 } },
    ],
    rule: 'Never build an Ice Cube Tray',
    health: 1,
  },
  picnic: {
    name: 'Sunset Picnic',
    about: 'The trails stay apart for long, so you guard two fronts.',
    routes: {
      top: [{ x: -1, y: 2 }, { x: 4, y: 2 }, { x: 4, y: 5 }, { x: 8, y: 5 }, { x: 8, y: 2 }, { x: 12, y: 2 }],
      bottom: [{ x: 2, y: 12 }, { x: 2, y: 8 }, { x: 6, y: 8 }, { x: 6, y: 10 }, { x: 10, y: 10 }, { x: 10, y: 6 }],
    },
    shared: [{ x: 12, y: 6 }, { x: 15, y: 6 }, { x: 15, y: 9 }, { x: 18, y: 9 }, { x: 18, y: 4 }, { x: 20, y: 4 }],
    entrances: { top: 'from the left', bottom: 'from the front' },
    cake: { x: 21.3, y: 4 },
    zones: [
      { zone: 'board', name: 'Open book', from: { x: 13, y: 3 }, to: { x: 14, y: 4 } },
      { zone: 'stove', name: 'Hot grill', from: { x: 16, y: 6 }, to: { x: 17, y: 7 } },
      { zone: 'sugar', name: 'Spilled sugar', from: { x: 6, y: 6 }, to: { x: 7, y: 7 } },
      { zone: 'water', name: 'Lemonade', from: { x: 8, y: 7 }, to: { x: 9, y: 8 } },
    ],
    rule: 'Never use a power',
    health: 0.96,
  },
  fridge: {
    name: 'Inside the Fridge',
    about: 'The trails meet early and wind along the shelf together.',
    routes: {
      top: [{ x: 3, y: -1 }, { x: 3, y: 3 }, { x: 7, y: 3 }],
      bottom: [{ x: -1, y: 9 }, { x: 3, y: 9 }, { x: 3, y: 6 }],
    },
    shared: [{ x: 7, y: 6 }, { x: 7, y: 10 }, { x: 11, y: 10 }, { x: 11, y: 2 }, { x: 15, y: 2 }, { x: 15, y: 8 }, { x: 20, y: 8 }],
    entrances: { top: 'from the back', bottom: 'from the left' },
    cake: { x: 21.3, y: 8 },
    zones: [
      { zone: 'frost', name: 'Frosty patch', from: { x: 12, y: 4 }, to: { x: 14, y: 5 } },
      { zone: 'board', name: 'Egg box', from: { x: 8, y: 7 }, to: { x: 9, y: 8 } },
      { zone: 'water', name: 'Spilled milk', from: { x: 4, y: 7 }, to: { x: 5, y: 8 } },
    ],
    rule: 'Never have more than 12 towers at once',
    health: 0.88,
  },
};

export const BOARD_RANGE = 1.2;
export const STOVE_DAMAGE = 1.25;
/** Towers on sugar reload in this share of the time. */
export const SUGAR_COOLDOWN = 0.8;
/** For the ice tower on frost. */
export const FROST_DAMAGE = 1.5;

/** The most towers at once that keeps the house rule of the fridge. */
export const FRIDGE_TOWERS = 12;
