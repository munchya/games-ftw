import { CROWD } from '../data/guests';
import { type Books, profit } from './business';
import type { Resort } from './resort';

/** What happened since the winter began. */
export interface Season {
  /** Guests who had come before it, and all runs on each slope, by its id. */
  before: number;
  runs: Record<number, number>;
  profit: number;
  /** The best week: which one, and what it earned. */
  top: { week: number; profit: number } | null;
  most: number;
  medals: [number, number, number];
  records: number;
}

/** A finished winter. */
export interface Review {
  winter: number;
  guests: number;
  /** Most people on the mountain at once. */
  most: number;
  profit: number;
  top: Season['top'];
  /** What guests thought, 1 to 5. */
  stars: number | null;
  /** The whole winter, 1 to 5 in halves. */
  rating: number;
  runs: number;
  /** The slope skied most. */
  slope: { name: string; color: string; use: string; runs: number } | null;
  medals: Season['medals'];
  records: number;
}

/** Winters that are kept. */
export const KEPT = 12;
/** Euros a week that are as good as it gets, for an average mountain. */
const RICH = 450_000;

const came = (resort: Resort): number => Object.values(resort.arrived).reduce((sum, n) => sum + n, 0);
export const newSeason = (resort: Resort): Season => ({ before: came(resort), runs: {}, profit: 0, top: null, most: 0, medals: [0, 0, 0], records: 0 });

/** At the end of each week. */
export function addWeek(season: Season, resort: Resort, books: Books, week: number): void {
  const earned = profit(books);
  season.profit += earned;
  if (!season.top || earned > season.top.profit) season.top = { week, profit: earned };
  for (const { id, runs } of resort.slopes) season.runs[id] = (season.runs[id] ?? 0) + runs[0];
}

export function review(season: Season, resort: Resort, winter: number, weeks: number): Review {
  const { slopes, stars, mountain } = resort;
  const [best] = [...slopes].sort((a, b) => (season.runs[b.id] ?? 0) - (season.runs[a.id] ?? 0));
  const runs = Object.values(season.runs).reduce((sum, n) => sum + n, 0);
  const rich = Math.min(1, Math.max(0, season.profit / weeks / (RICH * mountain.wealth)));
  const won = Math.min(0.5, (season.medals[0] * 3 + season.medals[1] * 2 + season.medals[2]) * 0.1);
  const rating = Math.min(5, Math.max(1, Math.round(((stars ?? 1) * 0.65 + (1 + rich * 4) * 0.35 + won) * 2) / 2));
  return {
    winter, guests: (came(resort) - season.before) * CROWD.each, most: season.most, profit: Math.round(season.profit), top: season.top, stars, rating, runs: runs * CROWD.each,
    slope: best && season.runs[best.id] ? { name: best.name, color: best.color, use: best.use, runs: season.runs[best.id] * CROWD.each } : null,
    medals: [...season.medals], records: season.records,
  };
}
