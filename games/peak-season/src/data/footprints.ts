import type { BuildingType } from './buildings';

/** How far a building reaches from its middle: to its left and right, behind it, and to its front with steps and terrace, in meters. */
export type Footprint = readonly [left: number, right: number, back: number, front: number];

/** For each look of a building, in the order of `HOUSES`. */
export const FOOTPRINTS: Record<BuildingType, readonly Footprint[]> = {
  budgetHotel: [[28, 28, 17, 17], [23, 23, 13, 14], [26, 30, 22, 22], [24, 24, 16, 16]],
  familyHotel: [[34, 31, 21, 24], [25, 30, 16, 18], [31, 31, 19, 22], [25, 25, 17, 21]],
  luxuryHotel: [[41, 41, 22, 27], [31, 37, 18, 25], [38, 38, 17, 24]],
  chalets: [[34, 35, 27, 27], [30, 30, 19, 18]],
  restaurant: [[17, 17, 19, 18], [17, 18, 19, 17], [15, 15, 17, 18], [15, 15, 18, 18]],
  mountainRestaurant: [[18, 23, 19, 17], [19, 19, 19, 17], [13, 21, 18, 18]],
  fine: [[16, 16, 18, 18], [14, 19, 17, 18]],
  bar: [[17, 17, 18, 16], [14, 14, 17, 17]],
  spa: [[20, 20, 20, 19], [25, 21, 21, 19]],
  rental: [[17, 17, 13, 14], [14, 14, 10, 11], [16, 16, 14, 15]],
  school: [[16, 16, 17, 13], [13, 21, 16, 13]],
  patrol: [[14, 14, 12, 13]],
  groomer: [[19, 19, 19, 20], [16, 16, 16, 20]],
  housing: [[25, 25, 13, 15], [19, 19, 10, 13], [25, 25, 13, 15], [22, 23, 15, 15]],
  power: [[17, 18, 9, 9]],
  parking: [[23, 23, 20, 20], [23, 23, 20, 20]],
  station: [[31, 28, 20, 16]],
};
/** The old houses, the church and the pagoda of the village. */
export const OLD_HOUSE: Footprint = [16, 16, 15, 16];
export const CHURCH: Footprint = [13, 13, 20, 28];
