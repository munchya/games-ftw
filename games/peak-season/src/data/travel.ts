export type Way = 'car' | 'bus' | 'train' | 'plane';

export interface WaySpec {
  name: string;
  /** What these guests spend compared with others, apart from the ski pass. */
  spend: number;
}

export const WAYS: Record<Way, WaySpec> = {
  car: { name: 'Car', spend: 1 },
  bus: { name: 'Bus', spend: 0.8 },
  train: { name: 'Train', spend: 1.05 },
  plane: { name: 'Plane', spend: 1.6 },
};
export const WAY_NAMES = Object.keys(WAYS) as Way[];

/** Skiers who can be on the mountain at once by car: with the old village car park, and more for each one built. */
export const PARKING = { village: 90, each: 50 };

export interface Contract {
  name: string;
  hint: string;
  /** Paid once. */
  cost: number;
  weekly: number;
  /** Skiers it can bring in total, at this level. */
  room: number;
  /** Extra skiers who get interested because they can come this way. */
  reach: number;
}

/** Each level replaces the one before. */
export const CONTRACTS: Record<'bus' | 'plane', Contract[]> = {
  bus: [
    { name: 'Bus from Kraljevo', hint: 'A few buses a day', cost: 90_000, weekly: 9_000, room: 30, reach: 14 },
    { name: 'Buses from Niš too', hint: 'More towns, more buses', cost: 180_000, weekly: 20_000, room: 65, reach: 30 },
    { name: 'Coaches from Belgrade', hint: 'Weekend coaches from the capital', cost: 320_000, weekly: 36_000, room: 110, reach: 50 },
  ],
  plane: [
    { name: 'Shuttle from Morava airport', hint: 'About 100 km away. Guests spend more.', cost: 450_000, weekly: 28_000, room: 45, reach: 24 },
    { name: 'Flights to Niš', hint: 'A deal with an airline, and more shuttles', cost: 1_400_000, weekly: 70_000, room: 110, reach: 60 },
  ],
};

/** A railway to the village: a big project. It is bought by building the station. */
export const TRAIN = { room: 170, reach: 75, weeklyCost: 45_000, buildWeeks: 3 };
