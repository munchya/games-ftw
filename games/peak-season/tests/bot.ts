import type { BuildingType } from '../src/data/buildings';
import type { LiftType } from '../src/data/lifts';
import { WEEK, type ModeName } from '../src/data/money';
import type { MountainId } from '../src/data/mountains';
import { Night } from '../src/sim/night';
import { Resort, STEP } from '../src/sim/resort';
import { distance, type Point } from '../src/sim/terrain';
import { fitLift } from '../src/ui/snap';
import { real, welcomeAll } from './helpers';
import { TRAILS } from './trails';

type Spot = [number, number];
export type Order = ['lift', LiftType, Spot, Spot] | ['slope', ...Spot[]] | ['trail', ...Spot[]] | ['build', BuildingType, Spot?];

const point = ([x, z]: Spot): Point => ({ x, z });

/** What a sensible player builds on each mountain, in order. */
export function sensible(id: MountainId): Order[] {
  const [chair, blue, button, green, second, red, third, last] = TRAILS[id];
  return [
    chair, blue, ['build', 'rental'], ['build', 'restaurant'], button, green, ['build', 'housing'], ['build', 'budgetHotel'],
    second, red, ['build', 'school'], ['build', 'restaurant'], ['build', 'patrol'], ['build', 'groomer'], ['build', 'power'],
    ['build', 'housing'], ['build', 'familyHotel'], third, last, ['build', 'budgetHotel'], ['build', 'rental'],
  ];
}

/** Points along a slope that is still to come, or around the bottom of a lift, where its station needs room beside others. */
function wayOf(order: Order): Point[] {
  if (order[0] === 'build') return [];
  if (order[0] === 'lift') {
    const [x, z] = order[2];
    return [[0, 0], [45, 0], [-45, 0], [0, 45], [0, -45]].map(([dx, dz]) => ({ x: x + dx, z: z + dz }));
  }
  return (order.slice(1) as Spot[]).map(point).flatMap((p, i, all) => [0, 0.25, 0.5, 0.75].map(f => {
    const to = all[i + 1] ?? p;
    return { x: p.x + (to.x - p.x) * f, z: p.z + (to.z - p.z) * f };
  }));
}

/** Tries spots around the village, or around places on the mountain, until one fits. */
export function findSpot(resort: Resort, type: BuildingType, keepFree: Point[] = []): Point | null {
  const centers = type === 'patrol' || type === 'mountainRestaurant' ? resort.network.places.flatMap(p => p.points) : [resort.village];
  for (const c of centers) {
    for (let away = 60; away < 480; away += 25) {
      for (let k = 0; k < 24; k++) {
        const at = { x: c.x + Math.cos((k / 12) * Math.PI) * away, z: c.z + Math.sin((k / 12) * Math.PI) * away };
        // Near a street it stands in the row there.
        const { problem, at: stands } = resort.planBuilding(type, at);
        if ((!problem || problem === 'Not enough money') && !keepFree.some(p => distance(p, stands) < 65)) return at;
      }
    }
  }
  return null;
}

/** Carries out one order; false if there isn't the money yet. Throws if the spot itself is wrong. */
export function carryOut(resort: Resort, order: Order, later: Order[] = []): boolean {
  let problem: string | null;
  if (order[0] === 'lift') {
    // As the player's clicks do: stations next to others stand beside them.
    const { a, b } = fitLift(resort, order[1], point(order[2]), point(order[3]));
    problem = resort.addLift(order[1], a.at, b.at).problem;
  }
  else if (order[0] === 'trail') problem = resort.addTrail((order.slice(1) as Spot[]).map(point)).problem;
  else if (order[0] === 'slope') problem = resort.addSlope((order.slice(1) as Spot[]).map(point)).problem;
  else {
    const at = order[2] ? point(order[2]) : findSpot(resort, order[1], later.flatMap(wayOf));
    if (!at) throw new Error(`No room for ${order[1]}`);
    problem = resort.addBuilding(order[1], at).problem;
  }
  if (problem && problem !== 'Not enough money') throw new Error(`${order.join(' ')}: ${problem}`);
  return !problem;
}

export interface Style {
  mountain?: MountainId;
  mode: ModeName;
  orders: Order[];
  /** Money kept back when building. */
  reserve: number;
  borrow?: boolean;
  /** Pass price as a part of the fair price. */
  pass?: number;
  /** Everything can be built from the start. */
  all?: boolean;
}

export function play(style: Style, weeks: number, seed = 1, eachWeek?: (resort: Resort) => void, nights = true): Resort {
  const { terrain, mountain, land } = real(style.mountain ?? 'kopaonik');
  const resort = new Resort(terrain, mountain.village, seed, style.mode, { mountain, land });
  if (style.all) welcomeAll(resort);
  const todo = [...style.orders];
  const { business } = resort;
  const night = nights ? new Night(resort) : null;
  for (let week = 0; week < weeks && !business.closed; week++) {
    if (style.borrow) while (business.borrow());
    while (todo.length > 0 && business.money > style.reserve && carryOut(resort, todo[0], todo)) todo.shift();
    if (style.pass) business.prices.pass = Math.round(resort.fairPass * style.pass);
    for (let i = 0; i < WEEK / STEP; i++) {
      while (night?.step(STEP));
      resort.step();
    }
    eachWeek?.(resort);
  }
  return resort;
}
