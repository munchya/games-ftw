import type { Difficulty, DifficultyStats } from '../sim/types';

export const DIFFICULTY_IDS: Difficulty[] = ['easy', 'normal', 'hard'];

export const DIFFICULTIES: Record<Difficulty, DifficultyStats> = {
  easy: { health: 0.75, speed: 1, startGold: 300 },
  normal: { health: 1, speed: 1, startGold: 250 },
  hard: { health: 1.2, speed: 1.1, startGold: 250 },
};
