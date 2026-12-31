import type { Difficulty } from '../sim/types';

/** What a win can earn, once for each map and difficulty. */
export type StarId = 'saved' | 'tidy' | 'rule';

export const STAR_IDS: StarId[] = ['saved', 'tidy', 'rule'];

/** Bites that have to be left for the second star. */
export const TIDY_LIVES: Record<Difficulty, number> = { easy: 15, normal: 15, hard: 10 };
