import type { LevelName } from './race';
export type EventKind = 'concert' | 'race' | 'tv';

export interface EventSpec {
  name: string;
  hint: string;
  /** Week of the winter it takes place in, and in which the invitation comes. */
  week: number;
  invited: number;
  cost: number;
  reward: number;
  /** Weeks in which more guests come after everything went well. */
  fame: number;
}

export const EVENTS: Record<EventKind, EventSpec> = {
  concert: { name: 'New Year’s concert', hint: 'A band plays on a stage in the village, with fireworks at night.', week: 4, invited: 2, cost: 50_000, reward: 190_000, fame: 2 },
  race: { name: 'Ski race', hint: 'The best racers of the country come down your best steep slope.', week: 9, invited: 6, cost: 70_000, reward: 270_000, fame: 3 },
  tv: { name: 'TV visit', hint: 'A TV team films your resort from a helicopter.', week: 13, invited: 11, cost: 30_000, reward: 110_000, fame: 5 },
};
export const EVENT_KINDS = Object.keys(EVENTS) as EventKind[];
/** How much more guests come while the resort is famous. */
export const FAME = 1.2;
/** The player's own records bring this many more guests, for some weeks. */
export const BUZZ = { draw: 1.08, weeks: 2 };
/** So do medals: the larger the race, the more people hear about it. `reputation` is what the resort gains at once. */
export const CHEERS: Record<LevelName, { draw: number; weeks: number; reputation: number }> = {
  village: { ...BUZZ, reputation: 0.01 },
  national: { draw: 1.12, weeks: 3, reputation: 0.02 },
  world: { draw: 1.2, weeks: 5, reputation: 0.04 },
};
/** Each winter makes the events larger, up to twice as large. */
export const GROWS = { each: 0.25, most: 2 };
export const RACE = { length: 600, condition: 0.6 };
