import type { BuildingType } from './buildings';
import type { LiftType } from './lifts';
import type { ModeName } from './money';
import type { MountainId } from './mountains';

export type ChallengeId = 'debts' | 'dry' | 'cup' | 'purse';
type Spot = [number, number];

/** Something that has to be reached. All of them have to be true at the same moment. */
export type Aim =
  | { what: 'people' | 'profit' | 'stars'; least: number }
  | { what: 'loan'; most: number }
  | { what: 'medal'; level: 'national' | 'world' }
  | { what: 'km'; least: number };

export interface Challenge {
  id: ChallengeId;
  name: string;
  hint: string;
  mountain: MountainId;
  mode: ModeName;
  /** Weeks there are, and in how many it is worth three stars and two. */
  weeks: number;
  fast: [number, number];
  aims: Aim[];
  /** How it starts. What is left out is as in a normal game. */
  money?: number;
  loan?: number;
  credit?: number;
  mood?: number;
  /** Snowfall compared with what is usual there. */
  snow?: number;
  /** What stands there already, with one slope for each lift, and how worn out the lifts are. */
  built?: { lifts: [LiftType, Spot, Spot][]; slopes: Spot[][]; buildings: BuildingType[]; age: number };
}

export const CHALLENGES: Record<ChallengeId, Challenge> = {
  debts: {
    id: 'debts', name: 'The bankrupt resort', hint: 'Old lifts, angry guests and €5M of debt. The bank wants to see that you can turn it around.',
    mountain: 'kopaonik', mode: 'boss', weeks: 28, fast: [17, 22], aims: [{ what: 'loan', most: 4_000_000 }, { what: 'stars', least: 3 }, { what: 'people', least: 500 }],
    money: 900_000, loan: 5_000_000, mood: 0.28,
    built: {
      lifts: [['chair', [2290, 3900], [3280, 3240]], ['button', [2290, 3954], [2680, 4600]]],
      slopes: [
        [[3280, 3240], [3240, 3440], [3240, 3600], [3120, 3720], [2960, 3680], [2760, 3720], [2640, 3840], [2480, 3720], [2320, 3840]],
        [[2680, 4600], [2560, 4720], [2560, 4600], [2480, 4440], [2480, 4320], [2520, 4160], [2480, 4000], [2360, 3880], [2320, 3840]],
      ],
      buildings: ['housing', 'restaurant', 'budgetHotel'],
      age: 0.85,
    },
  },
  dry: {
    id: 'dry', name: 'A winter without snow', hint: 'Hardly a flake falls in Kopaonik this winter. Without snow cannons there is only grass.',
    mountain: 'kopaonik', mode: 'boss', weeks: 16, fast: [10, 13], aims: [{ what: 'people', least: 500 }, { what: 'stars', least: 3.3 }],
    money: 7_500_000, snow: 0.3,
  },
  cup: {
    id: 'cup', name: 'Local hero', hint: 'St. Moritz wants a champion of its own. Build the slope, then win the race on it yourself.',
    mountain: 'stmoritz', mode: 'bluebird', weeks: 16, fast: [7, 11], aims: [{ what: 'medal', level: 'national' }, { what: 'people', least: 400 }],
  },
  purse: {
    id: 'purse', name: 'Small purse', hint: 'Niseko has all the snow in the world, but you have only €4M, and no bank lends you anything.',
    mountain: 'niseko', mode: 'boss', weeks: 32, fast: [18, 25], aims: [{ what: 'people', least: 500 }, { what: 'stars', least: 3.8 }, { what: 'profit', least: 500_000 }],
    money: 4_000_000, credit: 0,
  },
};
export const CHALLENGE_IDS = Object.keys(CHALLENGES) as ChallengeId[];
