import { BUILDINGS, type BuildingType } from '../data/buildings';
import { type Aim, type Challenge, CHALLENGES, type ChallengeId } from '../data/challenges';
import { LEVELS } from '../data/race';
import type { Mountain } from '../data/mountains';
import { profit } from './business';
import { GOALS } from './goals';
import type { Resort } from './resort';
import type { Point } from './terrain';

export interface ChallengeState {
  id: ChallengeId;
  /** Stars it was won with, 0 if time ran out, or null while it goes on. */
  stars: number | null;
}

export interface AimState {
  text: string;
  now: string;
  ok: boolean;
}

const money = (n: number): string => `€${(n / 1e6).toFixed(1)}M`;

/** One aim, in words, and how far along the resort is. */
export function aimState(aim: Aim, resort: Resort): AimState {
  const { business } = resort;
  switch (aim.what) {
    case 'people':
      return { text: `${aim.least} guests on the mountain`, now: `${resort.people}`, ok: resort.people >= aim.least };
    case 'stars':
      return { text: `${aim.least} stars`, now: resort.stars === null ? 'none yet' : resort.stars.toFixed(1), ok: (resort.stars ?? 0) >= aim.least };
    case 'profit': {
      const last = business.last ? profit(business.last) : 0;
      return { text: `Earn ${money(aim.least)} in a week`, now: money(last), ok: last >= aim.least };
    }
    case 'loan': {
      const owed = business.loan + (business.rescue ?? 0);
      return { text: `Debts of ${money(aim.most)} at most`, now: money(owed), ok: owed <= aim.most };
    }
    case 'medal': {
      const ok = resort.slopes.some(s => Object.entries(s.cups ?? {}).some(([key, cup]) => cup && key.endsWith(aim.level)));
      return { text: `A medal of yours in the ${LEVELS[aim.level].name.toLowerCase()}`, now: ok ? 'won' : 'not yet', ok };
    }
    case 'km': {
      const km = resort.slopes.reduce((sum, s) => sum + s.length, 0) / 1000;
      return { text: `${aim.least} km of slopes`, now: km.toFixed(1), ok: km >= aim.least };
    }
  }
}

export const aimsOf = (resort: Resort): AimState[] => (resort.challenge ? CHALLENGES[resort.challenge.id].aims.map(a => aimState(a, resort)) : []);

/** The mountain as it is in a challenge. */
export const mountainFor = (mountain: Mountain, id: ChallengeId | null | undefined): Mountain => {
  const { snow } = (id && CHALLENGES[id]) || ({} as Partial<Challenge>);
  return snow === undefined ? mountain : { ...mountain, snow: mountain.snow * snow };
};

/** Tries spots around the village until one fits. */
function spotFor(resort: Resort, type: BuildingType): Point | null {
  const { village } = resort;
  for (let away = 60; away < 480; away += 25) {
    for (let k = 0; k < 24; k++) {
      const at = { x: village.x + Math.cos((k / 12) * Math.PI) * away, z: village.z + Math.sin((k / 12) * Math.PI) * away };
      if (!resort.planBuilding(type, at).problem) return at;
    }
  }
  return null;
}

/** Puts a new resort into the state a challenge begins with. */
export function setUp(resort: Resort, id: ChallengeId): void {
  const spec = CHALLENGES[id];
  const { business } = resort;
  resort.challenge = { id, stars: null };
  const start = spec.money ?? business.money;
  if (spec.built) {
    const { lifts, slopes, buildings, age } = spec.built;
    const at = ([x, z]: [number, number]) => ({ x, z });
    business.money = 1e9;
    const done = (what: string, problem: string | null) => {
      if (problem) throw new Error(`${what}: ${problem}`);
    };
    lifts.forEach(([type, a, b], i) => {
      done(type, resort.addLift(type, at(a), at(b)).problem);
      done(`slope ${i + 1}`, resort.addSlope(slopes[i].map(at)).problem);
    });
    // Houses take what room is left.
    for (const type of buildings) {
      const spot = spotFor(resort, type);
      done(BUILDINGS[type].name, spot ? resort.addBuilding(type, spot).problem : 'no room');
    }
    for (const lift of resort.lifts) lift.age = age;
    // Nobody has groomed for a long time.
    for (const slope of resort.slopes) resort.ruin(slope, 0.6);
  }
  Object.assign(business.now, { building: 0 });
  business.money = start;
  business.loan = spec.loan ?? 0;
  business.credit = spec.credit ?? null;
  if (spec.mood !== undefined) resort.mood = spec.mood;
  // No rewards for what others have built.
  for (const goal of GOALS) if (goal.have(resort) >= goal.want) resort.goals.add(goal.id);
  resort.beginSeason();
}

/** Looks whether a challenge is won, or its time is over. */
export function judge(resort: Resort): void {
  const { challenge, business } = resort;
  if (!challenge || challenge.stars !== null) return;
  const { weeks, fast } = CHALLENGES[challenge.id];
  if (aimsOf(resort).every(a => a.ok)) challenge.stars = business.weeks < fast[0] ? 3 : business.weeks < fast[1] ? 2 : 1;
  else if (business.weeks >= weeks || business.closed) challenge.stars = 0;
}
