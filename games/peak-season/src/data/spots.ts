import type { BuildingType } from './buildings';

const HOTELS: BuildingType[] = ['budgetHotel', 'familyHotel', 'luxuryHotel', 'chalets'];
const QUIET: BuildingType[] = ['familyHotel', 'luxuryHotel', 'chalets'];

export interface SpotRule {
  for: BuildingType[];
  /** Buildings of these types, or something else that has to be there. */
  near: BuildingType[] | 'slope' | 'easySlope' | 'lift' | 'view';
  /** Meters of free ground between the two, at most. */
  within: number;
  /** What it adds to what the building earns, or takes away. */
  by: number;
  /** How often it can count. */
  most?: number;
  text: string;
}

export const SPOT_RULES: SpotRule[] = [
  { for: HOTELS, near: 'slope', within: 70, by: 0.2, text: 'Right by a slope' },
  { for: HOTELS, near: 'lift', within: 110, by: 0.1, text: 'Short walk to a lift' },
  { for: QUIET, near: ['spa'], within: 130, by: 0.15, text: 'Spa next door' },
  { for: ['luxuryHotel', 'chalets'], near: ['fine'], within: 130, by: 0.1, text: 'Fine dining next door' },
  { for: ['budgetHotel'], near: ['bar'], within: 130, by: 0.1, text: 'Bar next door' },
  { for: ['budgetHotel', 'familyHotel'], near: ['parking'], within: 60, by: 0.05, text: 'Parking at the door' },
  { for: QUIET, near: ['bar'], within: 130, by: -0.2, text: 'Loud bar nearby' },
  { for: HOTELS, near: ['power'], within: 80, by: -0.15, text: 'Next to a power station' },
  { for: HOTELS, near: ['groomer'], within: 60, by: -0.1, text: 'Groomers at night' },

  { for: ['restaurant'], near: HOTELS, within: 110, by: 0.1, most: 2, text: 'Hotel guests next door' },
  { for: ['restaurant'], near: ['restaurant'], within: 90, by: -0.15, text: 'Another restaurant nearby' },
  { for: ['mountainRestaurant'], near: 'view', within: 0, by: 0.25, text: 'Great view' },
  { for: ['mountainRestaurant'], near: 'slope', within: 70, by: 0.1, text: 'Right by a slope' },
  { for: ['mountainRestaurant'], near: ['mountainRestaurant'], within: 250, by: -0.2, text: 'Another hut nearby' },
  { for: ['fine'], near: ['luxuryHotel', 'chalets'], within: 130, by: 0.2, text: 'Rich guests next door' },
  { for: ['fine'], near: ['bar'], within: 110, by: -0.2, text: 'Loud bar nearby' },

  { for: ['rental'], near: 'lift', within: 110, by: 0.2, text: 'Short walk to a lift' },
  { for: ['rental'], near: ['rental'], within: 150, by: -0.15, text: 'Another ski rental nearby' },
  { for: ['school'], near: 'easySlope', within: 110, by: 0.25, text: 'Easy slope to learn on' },
  { for: ['bar'], near: 'slope', within: 80, by: 0.25, text: 'Right by a slope' },
  { for: ['bar'], near: ['budgetHotel'], within: 130, by: 0.1, text: 'Budget hotel next door' },
  { for: ['spa'], near: QUIET, within: 130, by: 0.15, most: 2, text: 'Hotel guests next door' },
  { for: ['spa'], near: ['bar', 'power'], within: 110, by: -0.2, text: 'Too much noise' },
];

export const SPOT = { least: -0.4, most: 0.6 };
/** A great view: in this many of 16 directions the ground `away` meters farther is at least `drop` meters lower. */
export const VIEW = { away: 500, drop: 50, ways: 7 };

/** Streets with different kinds of places on them earn more. All hotels are one kind; what guests don't visit doesn't count. */
export const LIVELY = {
  kinds: { budgetHotel: 'hotel', familyHotel: 'hotel', luxuryHotel: 'hotel', chalets: 'hotel', restaurant: 'restaurant', fine: 'fine', bar: 'bar', rental: 'rental', school: 'school', spa: 'spa' } as Partial<Record<BuildingType, string>>,
  /** Meters along the street that belong together. */
  within: 250,
  /** For every kind after the first, up to so much. */
  each: 0.05,
  most: 0.2,
  text: 'Lively street',
};
/** Places this many meters from the square that are on no street. Chalets want it quiet, and huts belong on the mountain. */
export const FAR_OUT = {
  from: 400,
  by: { restaurant: -0.25, fine: -0.25, bar: -0.25, rental: -0.2, school: -0.2, spa: -0.15, budgetHotel: -0.15, familyHotel: -0.15, luxuryHotel: -0.15 } as Partial<Record<BuildingType, number>>,
  text: 'Far from the square, on no street',
};
