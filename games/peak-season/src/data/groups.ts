import type { BuildingType } from './buildings';
import type { GuestKind } from './guests';

/** From the first guests to the last. Each one comes once the one before has all it needs. */
export const GROUP_IDS = ['weekend', 'family', 'sport', 'luxury', 'star'] as const;
/** Cross-country skiers wait for nobody: they come as soon as there is a trail. */
export type GroupId = (typeof GROUP_IDS)[number] | 'nordic';
export const ALL_GROUPS: readonly GroupId[] = [...GROUP_IDS, 'nordic'];

export type Need =
  | { what: 'building'; types: BuildingType[]; name: string }
  | { what: 'slope'; colors: string[]; park?: boolean; name: string }
  | { what: 'sledge' | 'flights' | 'fastLift' | 'trail'; name: string }
  | { what: 'wide'; least: number; name: string }
  | { what: 'stars'; least: number };

export interface GroupSpec {
  name: string;
  /** One of them. */
  one: string;
  hint: string;
  needs: Need[];
  /** Buildings that can be built once they have come. */
  brings: BuildingType[];
  /** Skiers who would like to come at once. */
  size: number;
  /** Times as likely to ski like this. */
  skill: Record<GuestKind, number>;
  /** Times as much money as others spend. */
  spend: number;
  /** The hotel they like, and how much more than others. */
  hotel?: { type: BuildingType; more: number };
  /** Chance to spend an evening there. */
  bar: number;
  spa: number;
}

export const GROUPS: Record<GroupId, GroupSpec> = {
  weekend: {
    name: 'Weekenders', one: 'weekender', hint: 'They come for a day or two and look at every euro.',
    needs: [
      { what: 'building', types: ['rental'], name: 'Ski rental' },
      { what: 'building', types: ['restaurant'], name: 'Restaurant' },
      { what: 'slope', colors: ['green', 'blue'], name: 'Green or blue slope' },
      { what: 'building', types: ['budgetHotel', 'familyHotel', 'luxuryHotel', 'chalets'], name: 'Any hotel' },
    ],
    brings: [], size: 60, skill: { beginner: 1, regular: 1, expert: 1 }, spend: 1, bar: 0.25, spa: 0.05,
  },
  family: {
    name: 'Families', one: 'family guest', hint: 'Mostly beginners. They want easy fun for everyone.',
    needs: [
      { what: 'building', types: ['familyHotel'], name: 'Family hotel' },
      { what: 'building', types: ['school'], name: 'Ski school' },
      { what: 'sledge', name: 'Sledge run' },
      { what: 'stars', least: 2.6 },
    ],
    brings: ['familyHotel'], size: 12, skill: { beginner: 1.7, regular: 0.9, expert: 0.3 }, spend: 1, hotel: { type: 'familyHotel', more: 4 }, bar: 0.05, spa: 0.15,
  },
  sport: {
    name: 'Sport skiers', one: 'sport skier', hint: 'They want steep slopes by day and a party after.',
    needs: [
      { what: 'slope', colors: ['red'], name: 'Red slope' },
      { what: 'slope', colors: ['black'], park: true, name: 'Black slope or snow park' },
      { what: 'building', types: ['mountainRestaurant'], name: 'Mountain hut' },
      { what: 'building', types: ['bar'], name: 'Après-ski bar' },
      { what: 'stars', least: 3.3 },
    ],
    brings: ['bar'], size: 12, skill: { beginner: 0.2, regular: 1, expert: 2.6 }, spend: 1.1, hotel: { type: 'budgetHotel', more: 2 }, bar: 0.8, spa: 0.15,
  },
  luxury: {
    name: 'Luxury guests', one: 'luxury guest', hint: 'They pay almost anything, for the best of everything.',
    needs: [
      { what: 'building', types: ['luxuryHotel'], name: 'Luxury hotel' },
      { what: 'building', types: ['spa'], name: 'Spa' },
      { what: 'building', types: ['fine'], name: 'Fine dining' },
      { what: 'wide', least: 60, name: 'Slope at least 60 m wide' },
      { what: 'stars', least: 3.8 },
    ],
    brings: ['luxuryHotel', 'spa', 'fine'], size: 8, skill: { beginner: 1, regular: 1.3, expert: 0.5 }, spend: 1.5, hotel: { type: 'luxuryHotel', more: 8 }, bar: 0.1, spa: 0.8,
  },
  star: {
    name: 'Celebrities', one: 'celebrity', hint: 'Film stars and champions who don’t want to be seen, but talked about. Look for the golden stars and camera flashes.',
    needs: [
      { what: 'building', types: ['chalets'], name: 'Private chalets' },
      { what: 'flights', name: 'Guests can fly here' },
      { what: 'fastLift', name: 'Fast chairlift or gondola' },
      { what: 'stars', least: 4.3 },
    ],
    brings: ['chalets'], size: 5, skill: { beginner: 0.8, regular: 1.4, expert: 0.6 }, spend: 2, hotel: { type: 'chalets', more: 20 }, bar: 0.2, spa: 0.9,
  },
  nordic: {
    name: 'Cross-country skiers', one: 'cross-country skier', hint: 'They need no lift, only good tracks and a warm meal.',
    needs: [
      { what: 'trail', name: 'Cross-country trail' },
      { what: 'building', types: ['rental'], name: 'Ski rental' },
      { what: 'building', types: ['restaurant'], name: 'Restaurant' },
    ],
    brings: [], size: 20, skill: { beginner: 1, regular: 1.2, expert: 0.8 }, spend: 1, bar: 0, spa: 0,
  },
};

/** This part of a group comes even if nothing they need is there. */
export const LEAST = 0.3;
/** Weeks a new group has to be here before the next one can hear about it. */
export const RUMOR = 4;
/** Who eats in the fine restaurant and stays in private chalets. */
export const PICKY: readonly GroupId[] = ['luxury', 'star'];
/** How much an evening in the bar or the spa adds to the mood. */
export const EVENING_OUT = 0.04;
