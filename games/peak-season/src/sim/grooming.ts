import { ADDS, BASICS } from '../data/buildings';
import { SLOPE_WIDTH } from '../data/slopes';
import { NIGHT } from '../data/weather';
import type { Resort, SlopeState } from './resort';

/** One slope for the night, groomed from its end up to `until` meters from the top. */
export interface Task {
  slope: SlopeState;
  until: number;
}

/** Meters of slope of normal width the groomers can do in one night. */
export const groomingRoom = (resort: Resort): number => (BASICS.metersGroomed + garages(resort) * ADDS.metersGroomed) * (resort.skill('meters') ?? 1);
export const garages = (resort: Resort): number => resort.buildings.filter(b => b.type === 'groomer').length;
export const fleet = (resort: Resort): number => NIGHT.groomers + garages(resort) * NIGHT.perGarage;

/** What gets groomed tonight: the worst slopes and trails first, until the groomers run out of time. */
export function tonight(resort: Resort): Task[] {
  let meters = groomingRoom(resort);
  const tasks: Task[] = [];
  for (const slope of resort.groomed.sort((a, b) => b.worn - a.worn)) {
    if (meters <= 0) break;
    const wide = slope.width / SLOPE_WIDTH;
    tasks.push({ slope, until: Math.max(0, slope.length - meters / wide) });
    meters -= slope.length * wide;
  }
  return tasks;
}
