export interface Mountain {
  name: string;
  country: string;
  /** Width of the square map in meters, as printed by tools/fetch-terrain.mjs. */
  size: number;
  /** Where the village stands, in meters from the north-west corner. */
  village: { x: number; z: number };
  /** Trees grow up to about this height in meters. */
  treeLine: number;
}

/** Height points along one side of every map. */
export const MAP_SIDE = 256;

export const KOPAONIK: Mountain = {
  name: 'Kopaonik',
  country: 'Serbia',
  size: 7094,
  village: { x: 2003, z: 3005 },
  treeLine: 1800,
};
