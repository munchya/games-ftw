import type { BuildingType } from './buildings';

export type Role = 'groomer' | 'school' | 'patrol';

/** Everything that somebody in charge can change. What is left out stays as it is. */
export interface Skill {
  /** Times as many meters groomed each night, as much wear of the slopes, and as much snow from cannons. */
  meters?: number;
  wear?: number;
  cannons?: number;
  /** Times as much joy from a lesson, and as much money for it. */
  lessonMood?: number;
  lessonPay?: number;
  /** Times as many guests who want to come. */
  draw?: number;
  /** Times as fast at making slopes safe, more slopes watched, and how bad an accident feels. */
  safety?: number;
  watched?: number;
  accident?: number;
  /** Times as fast at helping somebody who is hurt. */
  treats?: number;
}

export interface Boss {
  id: string;
  name: string;
  /** What they are good at, in a few words. */
  gift: string;
  does: string;
  /** Euros a week. */
  wage: number;
  skill: Skill;
}

export const ROLES: Record<Role, { name: string; needs?: BuildingType; bosses: Boss[] }> = {
  groomer: {
    name: 'Head groomer',
    bosses: [
      { id: 'night', name: 'Vuk Petrović', gift: 'Night owl', does: 'Grooms 50% more each night', wage: 8_000, skill: { meters: 1.5 } },
      { id: 'careful', name: 'Alva Lindqvist', gift: 'Perfectionist', does: 'Slopes wear 30% more slowly', wage: 9_000, skill: { wear: 0.7 } },
      { id: 'cannons', name: 'Beppe Zanon', gift: 'Snow maker', does: 'Snow cannons make 60% more snow', wage: 7_000, skill: { cannons: 1.6 } },
    ],
  },
  school: {
    name: 'Ski school boss',
    needs: 'school',
    bosses: [
      { id: 'kind', name: 'Mila Horvat', gift: 'Endless patience', does: 'Lessons make beginners twice as happy', wage: 6_000, skill: { lessonMood: 2 } },
      { id: 'coach', name: 'Reto Caduff', gift: 'Race coach', does: 'Lessons earn 70% more', wage: 7_000, skill: { lessonPay: 1.7 } },
      { id: 'star', name: 'Noa Tanaka', gift: 'TV star', does: '6% more guests want to come', wage: 12_000, skill: { draw: 1.06 } },
    ],
  },
  patrol: {
    name: 'Patrol chief',
    bosses: [
      { id: 'blaster', name: 'Ida Brekke', gift: 'Avalanche expert', does: 'Closed slopes open twice as fast', wage: 7_000, skill: { safety: 2 } },
      { id: 'eye', name: 'Luc Favre', gift: 'Eagle eye', does: 'Watches over 4 more slopes', wage: 9_000, skill: { watched: 4 } },
      { id: 'medic', name: 'Ana Kos', gift: 'Mountain doctor', does: 'Helps the injured twice as fast, and accidents upset them less', wage: 6_000, skill: { accident: 0.3, treats: 2 } },
    ],
  },
};
export const ROLE_NAMES = Object.keys(ROLES) as Role[];
