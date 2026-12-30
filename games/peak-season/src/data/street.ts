/** Streets the player builds in the village. */
export const STREET = {
  /** Meters from the middle to the side. */
  half: 9,
  least: 60,
  most: 500,
  /** Clicks this near to another street go right onto it. */
  joins: 30,
  /** How steep it may be along the way, and from one side to the other. */
  steepest: 0.22,
  slant: 0.4,
  perMeter: 600,
  /** For each square meter on every floor of a house that has to go, to those who live there. */
  house: 200,
  /** Meters from the middle of a street within which a house has to go, and which it needs beside the player's own buildings: it gets narrower there. */
  clears: 6,
  squeezes: 6.4,
  /** Meters to the side that a street bends to get around something. */
  bends: [15, 30, 45, 60, 80],
  /** Weeks until all houses beside it stand. */
  weeks: 4,
  /** Staff who live in each of them. */
  staff: 6,
  /** Meters of village around it. */
  grows: 110,
};
