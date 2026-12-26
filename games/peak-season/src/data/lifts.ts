export type LiftType = 'button' | 'chair' | 'fast' | 'gondola';

export interface LiftSpec {
  name: string;
  hint: string;
  /** People per hour. */
  capacity: number;
  /** Meters per second. */
  speed: number;
  maxLength: number;
  /** Steepest average climb it can manage; 1 means 45 degrees. */
  maxGrade: number;
  /** Whether guests can also ride it down. */
  ridesDown: boolean;
}

export const LIFTS: Record<LiftType, LiftSpec> = {
  button: { name: 'Button lift', hint: 'Short and gentle', capacity: 900, speed: 3.5, maxLength: 1200, maxGrade: 0.4, ridesDown: false },
  chair: { name: 'Chairlift', hint: 'Good all-rounder', capacity: 1800, speed: 3, maxLength: 2200, maxGrade: 1, ridesDown: false },
  fast: { name: 'Fast chairlift', hint: 'Quick, for busy spots', capacity: 2800, speed: 5, maxLength: 3000, maxGrade: 1, ridesDown: false },
  gondola: { name: 'Gondola', hint: 'Long, and also rides down', capacity: 2400, speed: 6, maxLength: 4500, maxGrade: 1.5, ridesDown: true },
};

export const LIFT_TYPES = Object.keys(LIFTS) as LiftType[];
export const MIN_LIFT_LENGTH = 200;
export const MIN_LIFT_RISE = 20;
