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

/** Each level replaces the one before. Every mountain has its own, in mountains.ts. */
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

/** A railway to the village: a big project. It is bought by building the station. */
export const TRAIN = { room: 170, reach: 75, weeklyCost: 45_000, buildWeeks: 3 };
/** What a station costs where a railway already comes near. */
export const JOIN_RAIL = 0.6;
