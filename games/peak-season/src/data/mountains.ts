import type { Contract } from './travel';

export type MountainId = 'kopaonik' | 'stmoritz' | 'arosa' | 'niseko';

export interface Mountain {
  id: MountainId;
  name: string;
  country: string;
  /** What makes it different, for the start screen. */
  hint: string;
  /** How hard it is, for the start screen. */
  level: string;
  /** Width of the square map in meters, as printed by tools/fetch-terrain.mjs. */
  size: number;
  /** Where the village stands, in meters from the north-west corner. The same as in tools/places.mjs. */
  village: { x: number; z: number };
  /** Trees grow up to about this height in meters, on the made-up land around the map. */
  treeLine: number;
  /** Steepest ground houses can stand on; 1 means 45 degrees. */
  buildingGrade: number;
  /** Building prices and wages compared with Kopaonik. */
  costs: number;
  /** What guests find fair to pay, and spend, compared with Kopaonik. */
  wealth: number;
  /** How many day guests live around. */
  market: number;
  /** Snowfall compared with Kopaonik, and degrees warmer or colder. */
  snow: number;
  degrees: number;
  contracts: Record<'bus' | 'plane', Contract[]>;
  /** Whether a railway already comes near, so a station only has to be joined to it. */
  railNear: boolean;
  credit: string;
}

/** Height points along one side of every map. */
export const MAP_SIDE = 256;

const LAND = 'Lakes, forests, roads and houses: © OpenStreetMap contributors.';
const EUROPE = `Heights: EU-DEM, Copernicus data funded by the European Union, via Mapzen. ${LAND} Not connected to the real resort.`;
const deal = (name: string, hint: string, cost: number, weekly: number, room: number, reach: number): Contract => ({ name, hint, cost, weekly, room, reach });

export const KOPAONIK: Mountain = {
  id: 'kopaonik',
  name: 'Kopaonik',
  country: 'Serbia',
  hint: 'Broad, gentle and forested. Cheap to build, but less snow.',
  level: 'Easy',
  size: 7094,
  village: { x: 2200, z: 3900 },
  treeLine: 1800,
  buildingGrade: 0.24,
  costs: 1, wealth: 1, market: 1, snow: 1, degrees: 0,
  contracts: {
    bus: [
      deal('Bus from Kraljevo', 'A few buses a day', 90_000, 9_000, 30, 14),
      deal('Buses from Niš too', 'More towns, more buses', 180_000, 20_000, 65, 30),
      deal('Coaches from Belgrade', 'Weekend coaches from the capital', 320_000, 36_000, 110, 50),
    ],
    plane: [
      deal('Shuttle from Morava airport', 'About 100 km away. Guests spend more.', 450_000, 28_000, 45, 24),
      deal('Flights to Niš', 'A deal with an airline, and more shuttles', 1_400_000, 70_000, 110, 60),
    ],
  },
  railNear: false,
  credit: EUROPE,
};

export const ST_MORITZ: Mountain = {
  id: 'stmoritz',
  name: 'St. Moritz',
  country: 'Switzerland',
  hint: 'High and steep, with cliffs and a big lake. Rich guests, high costs.',
  level: 'Hard',
  size: 6708,
  village: { x: 3800, z: 4300 },
  treeLine: 2200,
  buildingGrade: 0.36,
  costs: 1.7, wealth: 1.4, market: 0.9, snow: 1.1, degrees: -3,
  contracts: {
    bus: [
      deal('Engadin bus', 'From the villages in the valley', 120_000, 12_000, 30, 14),
      deal('Coaches from Chur', 'Over the Julier pass', 240_000, 26_000, 65, 30),
      deal('Coaches from Zurich and Milan', 'Two big cities', 420_000, 46_000, 110, 50),
    ],
    plane: [
      deal('Shuttle from Samedan', 'The Engadin airport is next door. Very rich guests.', 700_000, 45_000, 35, 26),
      deal('Private jets', 'More flights to Samedan', 2_000_000, 100_000, 85, 58),
    ],
  },
  railNear: true,
  credit: EUROPE,
};

export const AROSA: Mountain = {
  id: 'arosa',
  name: 'Arosa',
  country: 'Switzerland',
  hint: 'A wide, open bowl at the end of a valley. Streams everywhere, one winding road.',
  level: 'Medium',
  size: 6674,
  village: { x: 3400, z: 3400 },
  treeLine: 2000,
  buildingGrade: 0.36,
  costs: 1.35, wealth: 1.2, market: 0.85, snow: 1.15, degrees: -2,
  contracts: {
    bus: [
      deal('Bus from Chur', 'Up 360 bends', 110_000, 11_000, 25, 12),
      deal('More buses from Chur', 'Twice as many', 220_000, 24_000, 55, 26),
      deal('Coaches from Zurich', 'Weekend coaches', 380_000, 42_000, 90, 44),
    ],
    plane: [
      deal('Transfer from Zurich airport', 'About 3 hours. Guests spend more.', 550_000, 34_000, 45, 25),
      deal('Airline partner', 'Ski packages with an airline', 1_600_000, 80_000, 110, 62),
    ],
  },
  railNear: true,
  credit: EUROPE,
};

export const NISEKO: Mountain = {
  id: 'niseko',
  name: 'Niseko',
  country: 'Japan',
  hint: 'Low and wild, with thick forest and enormous snowfall. Guests fly in from far away.',
  level: 'Medium',
  size: 7144,
  village: { x: 5500, z: 3300 },
  treeLine: 1000,
  buildingGrade: 0.28,
  costs: 1.2, wealth: 1.15, market: 0.75, snow: 1.75, degrees: -3,
  contracts: {
    bus: [
      deal('Bus from Kutchan', 'From the town next door', 100_000, 10_000, 30, 14),
      deal('Buses from Otaru', 'More towns, more buses', 200_000, 22_000, 65, 32),
      deal('Coaches from Sapporo', 'A city of two million', 350_000, 39_000, 110, 56),
    ],
    plane: [
      deal('Bus from New Chitose airport', 'About 3 hours. Guests spend more.', 450_000, 30_000, 60, 36),
      deal('Flights from Australia and Singapore', 'Powder snow is famous there', 1_500_000, 76_000, 140, 88),
    ],
  },
  railNear: true,
  credit: `Heights: SRTM, US Geological Survey, via Mapzen. ${LAND} Not connected to the real resort.`,
};

export const MOUNTAINS: Record<MountainId, Mountain> = { kopaonik: KOPAONIK, stmoritz: ST_MORITZ, arosa: AROSA, niseko: NISEKO };

/** Where Kopaonik's village stood before the maps had real roads and houses. Older saved resorts stay there. */
export const OLD_VILLAGE = { x: 2003, z: 3005 };
