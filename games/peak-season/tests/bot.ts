import type { BuildingType } from '../src/data/buildings';
import type { LiftType } from '../src/data/lifts';
import { WEEK, type ModeName } from '../src/data/money';
import { KOPAONIK } from '../src/data/mountains';
import { Resort, STEP } from '../src/sim/resort';
import type { Point } from '../src/sim/terrain';
import { kopaonik } from './helpers';

type Spot = [number, number];
export type Order = ['lift', LiftType, Spot, Spot] | ['slope', ...Spot[]] | ['build', BuildingType, Spot?];

const point = ([x, z]: Spot): Point => ({ x, z });

/** What a sensible player builds on Kopaonik, in order. */
export const SENSIBLE: Order[] = [
  ['lift', 'chair', [2100, 3000], [3050, 3150]],
  ['slope', [3050, 3150], [2600, 2950], [2150, 3040]],
  ['build', 'rental'],
  ['build', 'restaurant'],
  ['lift', 'button', [1950, 3150], [2500, 3500]],
  ['slope', [2500, 3500], [2350, 3650], [2150, 3480], [1990, 3180]],
  ['build', 'housing'],
  ['build', 'budgetHotel'],
  ['lift', 'chair', [2050, 2900], [3100, 2650]],
  ['slope', [3100, 2650], [2700, 2550], [2130, 2830]],
  ['build', 'school'],
  ['build', 'restaurant'],
  ['build', 'patrol'],
  ['build', 'groomer'],
  ['slope', [3100, 2650], [2700, 2850], [2150, 2960]],
  ['build', 'familyHotel'],
  ['build', 'power'],
  ['build', 'housing'],
  ['build', 'budgetHotel'],
  ['build', 'rental'],
];

/** Tries spots around the village, or around places on the mountain, until one fits. */
export function findSpot(resort: Resort, type: BuildingType): Point | null {
  const centers = type === 'patrol' || type === 'mountainRestaurant' ? resort.network.places.flatMap(p => p.points) : [resort.village];
  for (const c of centers) {
    for (let away = 60; away < 480; away += 25) {
      for (let k = 0; k < 24; k++) {
        const at = { x: c.x + Math.cos((k / 12) * Math.PI) * away, z: c.z + Math.sin((k / 12) * Math.PI) * away };
        const { problem } = resort.planBuilding(type, at);
        if (!problem || problem === 'Not enough money') return at;
      }
    }
  }
  return null;
}

/** Carries out one order; false if there isn't the money yet. Throws if the spot itself is wrong. */
export function carryOut(resort: Resort, order: Order): boolean {
  let problem: string | null;
  if (order[0] === 'lift') problem = resort.addLift(order[1], point(order[2]), point(order[3])).problem;
  else if (order[0] === 'slope') problem = resort.addSlope((order.slice(1) as Spot[]).map(point)).problem;
  else {
    const at = order[2] ? point(order[2]) : findSpot(resort, order[1]);
    if (!at) throw new Error(`No room for ${order[1]}`);
    problem = resort.addBuilding(order[1], at).problem;
  }
  if (problem && problem !== 'Not enough money') throw new Error(`${order.join(' ')}: ${problem}`);
  return !problem;
}

export interface Style {
  mode: ModeName;
  orders: Order[];
  /** Money kept back when building. */
  reserve: number;
  borrow?: boolean;
  /** Pass price as a part of the fair price. */
  pass?: number;
}

export function play(style: Style, weeks: number, seed = 1, eachWeek?: (resort: Resort) => void): Resort {
  const resort = new Resort(kopaonik(), KOPAONIK.village, seed, style.mode);
  const todo = [...style.orders];
  const { business } = resort;
  for (let week = 0; week < weeks && !business.closed; week++) {
    if (style.borrow) while (business.borrow());
    while (todo.length > 0 && business.money > style.reserve && carryOut(resort, todo[0])) todo.shift();
    if (style.pass) business.prices.pass = Math.round(resort.fairPass * style.pass);
    for (let i = 0; i < WEEK / STEP; i++) resort.step();
    eachWeek?.(resort);
  }
  return resort;
}
