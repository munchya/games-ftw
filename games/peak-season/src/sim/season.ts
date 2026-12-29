import { CROWD } from '../data/guests';
import { type Books, profit } from './business';
import type { Resort } from './resort';

/** What happened since the winter began. */
export interface Season {
  /** Guests who had come before it, how many of those were still here when it began, and all runs on each slope, by its id. */
  before: number;
  here?: number;
  /** Weeks counted so far. Fewer than the winter has if the save is older than the counting. */
  weeks?: number;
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
  /** Weeks that were counted. */
  weeks?: number;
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
export const newSeason = (resort: Resort): Season => ({ before: came(resort), here: resort.crowd, weeks: 0, runs: {}, profit: 0, top: null, most: 0, medals: [0, 0, 0], records: 0 });

/** Makes the counts of a loaded resort fit. Without its guests (at the start of a winter) everybody comes anew. */
export function resumeSeason(saved: Season | undefined, resort: Resort, live: boolean): Season {
  if (!saved) return newSeason(resort);
  const season = structuredClone(saved);
  // Older saves only counted who came, not who was already here.
  if (!live) season.here = 0;
  else season.here ??= Math.max(0, resort.crowd - (came(resort) - season.before));
  season.weeks ??= resort.business.week - 1;
  return season;
}
/** Older reviews can say that fewer guests came than were on the mountain at once. */
export const mended = (reviews: readonly Review[]): Review[] => reviews.map(r => ({ ...structuredClone(r), guests: Math.max(r.guests, r.most) }));

/** At the end of each week. */
export function addWeek(season: Season, resort: Resort, books: Books, week: number): void {
  const earned = profit(books);
  season.profit += earned;
  season.weeks = (season.weeks ?? 0) + 1;
  if (!season.top || earned > season.top.profit) season.top = { week, profit: earned };
  for (const { id, runs } of resort.slopes) season.runs[id] = (season.runs[id] ?? 0) + runs[0];
}

export function review(season: Season, resort: Resort, winter: number): Review {
  const weeks = Math.max(1, season.weeks ?? 1);
  const { slopes, stars, mountain } = resort;
  const [best] = [...slopes].sort((a, b) => (season.runs[b.id] ?? 0) - (season.runs[a.id] ?? 0));
  const runs = Object.values(season.runs).reduce((sum, n) => sum + n, 0);
  const rich = Math.min(1, Math.max(0, season.profit / weeks / (RICH * mountain.wealth)));
  const won = Math.min(0.5, (season.medals[0] * 3 + season.medals[1] * 2 + season.medals[2]) * 0.1);
  const rating = Math.min(5, Math.max(1, Math.round(((stars ?? 1) * 0.65 + (1 + rich * 4) * 0.35 + won) * 2) / 2));
  return {
    winter, weeks, guests: Math.max(season.most, (came(resort) - season.before + (season.here ?? 0)) * CROWD.each), most: season.most, profit: Math.round(season.profit), top: season.top, stars, rating, runs: runs * CROWD.each,
    slope: best && season.runs[best.id] ? { name: best.name, color: best.color, use: best.use, runs: season.runs[best.id] * CROWD.each } : null,
    medals: [...season.medals], records: season.records,
  };
}
