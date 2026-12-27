import { COLORS, type SlopeColor } from '../data/slopes';
import type { SlopeState } from './resort';

type Used = Pick<SlopeState, 'color' | 'use' | 'length' | 'runs'>;

/** Runs skied on a slope in the last weeks. */
export const ridden = ({ runs }: Pick<SlopeState, 'runs'>): number => runs.reduce((sum, n) => sum + n, 0);

export const busiest = <T extends Pick<SlopeState, 'runs'>>(slopes: T[]): T[] => [...slopes].sort((a, b) => ridden(b) - ridden(a));

export interface Share {
  color: SlopeColor;
  slopes: number;
  length: number;
  /** Parts of all length and of all runs, from 0 to 1. */
  built: number;
  skied: number;
}

/** How the colors compare. Sledge runs are not for skiing, so they stay out. */
export function byColor(all: Used[]): Share[] {
  const slopes = all.filter(s => s.use !== 'sledge');
  const total = slopes.reduce((sum, s) => sum + s.length, 0);
  const runs = slopes.reduce((sum, s) => sum + ridden(s), 0);
  return COLORS.map(color => {
    const mine = slopes.filter(s => s.color === color);
    const length = mine.reduce((sum, s) => sum + s.length, 0);
    return { color, slopes: mine.length, length, built: total && length / total, skied: runs && mine.reduce((sum, s) => sum + ridden(s), 0) / runs };
  });
}

/** The color that gets far more skiing than its length would suggest. */
export function imbalance(shares: Share[]): Share | null {
  const [most] = [...shares].sort((a, b) => b.skied - b.built - (a.skied - a.built));
  return most.slopes > 0 && most.skied - most.built > 0.15 ? most : null;
}
