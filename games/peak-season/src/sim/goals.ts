import { GROUPS } from '../data/groups';
import { CROWD } from '../data/guests';
import { profit } from './business';
import type { Resort } from './resort';

export interface Goal {
  id: string;
  name: string;
  /** Euros from happy investors. */
  reward: number;
  want: number;
  have: (resort: Resort) => number;
  /** How to write the numbers. */
  unit?: 'stars' | 'km' | 'euros';
}

const count = (n: number): number => n * CROWD.each;

/** From easy to hard. */
export const GOALS: Goal[] = [
  { id: 'open', name: 'Open a lift and a slope', reward: 50_000, want: 2, have: r => Math.min(1, r.lifts.length) + Math.min(1, r.slopes.filter(s => !r.network.problems.has(s.id)).length) },
  { id: 'guests200', name: '200 guests on the mountain', reward: 60_000, want: 200, have: r => r.people },
  { id: 'services', name: 'Ski rental, food and a hotel', reward: 80_000, want: 3, have: r => ['rental', 'restaurant', 'Hotel'].filter(t => r.buildings.some(b => b.type.endsWith(t))).length },
  { id: 'profit', name: 'Earn €100k in a week', reward: 100_000, want: 100_000, unit: 'euros', have: r => (r.business.last ? Math.max(0, profit(r.business.last)) : 0) },
  { id: 'stars3', name: 'Reach 3 stars', reward: 120_000, want: 3, unit: 'stars', have: r => r.stars ?? 0 },
  { id: 'km5', name: '5 km of slopes', reward: 120_000, want: 5, unit: 'km', have: r => r.slopes.reduce((sum, s) => sum + s.length, 0) / 1000 },
  { id: 'lively', name: '4 different places on one street', reward: 80_000, want: 4, have: r => r.liveliest },
  { id: 'trail', name: 'Open a cross-country trail', reward: 60_000, want: 1, have: r => Math.min(1, r.trails.length) },
  { id: 'guests600', name: '600 guests on the mountain', reward: 200_000, want: 600, have: r => r.people },
  { id: 'cannons', name: 'Snow cannons on 2 slopes', reward: 120_000, want: 2, have: r => r.slopes.filter(s => s.cannons).length },
  { id: 'winter', name: 'Get through the first winter', reward: 200_000, want: 2, have: r => r.business.winter },
  { id: 'guests1000', name: '1,000 guests on the mountain', reward: 300_000, want: 1000, have: r => r.people },
  { id: 'stars4', name: 'Reach 4 stars', reward: 400_000, want: 4, unit: 'stars', have: r => r.stars ?? 0 },
  { id: 'plane', name: 'Welcome 60 guests who came by plane', reward: 300_000, want: 60, have: r => count(r.arrived.plane) },
  { id: 'train', name: 'Open the railway', reward: 500_000, want: 1, have: r => (r.trainRuns ? 1 : 0) },
  { id: 'km15', name: '15 km of slopes', reward: 400_000, want: 15, unit: 'km', have: r => r.slopes.reduce((sum, s) => sum + s.length, 0) / 1000 },
  { id: 'guests2000', name: '2,000 guests on the mountain', reward: 800_000, want: 2000, have: r => r.people },
  { id: 'luxury', name: 'Luxury guests come', reward: 500_000, want: 1, have: r => (r.groups.has('luxury') ? 1 : 0) },
  { id: 'legend', name: 'Celebrities have all they need', reward: 1_500_000, want: GROUPS.star.needs.length, have: r => (r.groups.legend ? GROUPS.star.needs.length : r.groups.has('star') ? r.groups.needs('star').filter(n => n.ok).length : 0) },
];
