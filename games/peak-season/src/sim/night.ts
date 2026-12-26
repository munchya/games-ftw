import { ADDS, BASICS } from '../data/buildings';
import type { Resort, SlopeState } from './resort';

export const NIGHT = {
  /** Weeks between two nights that are shown. */
  every: 3,
  seconds: 26,
  /** Seconds in which it gets dark, and light again. */
  dusk: 4,
  /** Snow groomers the village has, and how many come with each garage. */
  groomers: 1,
  perGarage: 2,
};

export interface Groomer {
  slope: SlopeState;
  /** Meters from the top of the slope. */
  at: number;
  /** Meters to the side of its middle. */
  side: number;
}

interface Job {
  slope: SlopeState;
  side: number;
  /** Where the groomer stops, in meters from the top. */
  until: number;
}

const ease = (f: number): number => f * f * (3 - 2 * f);
const clamp = (v: number): number => Math.min(1, Math.max(0, v));

/**
 * Now and then the lifts stop, it gets dark and the groomers go out. The resort's own clock stands still meanwhile, so
 * a night costs no time or money.
 */
export class Night {
  /** Seconds of night shown so far, for things that keep moving in the dark. */
  total = 0;
  /** Seconds since the last night, or since the start. */
  since = Infinity;
  /** For each slope, how far down from the top the fresh snow begins. */
  readonly fresh = new Map<number, number>();
  /** Goes up with every night. */
  count = 0;
  private passed = NIGHT.seconds;
  private weeks: number;
  private teams: Job[][] = [];
  private speed = 0;

  constructor(private readonly resort: Resort) {
    this.weeks = resort.business.weeks;
  }

  get active(): boolean {
    return this.passed < NIGHT.seconds;
  }

  /** 0 by day, 1 in the middle of the night. */
  get dark(): number {
    return this.active ? ease(clamp(Math.min(this.passed, NIGHT.seconds - this.passed) / NIGHT.dusk)) : 0;
  }

  /** Returns true while it is night and the resort should wait. */
  step(seconds: number): boolean {
    const { weeks, closed } = this.resort.business;
    if (!this.active) {
      this.since += seconds;
      if (weeks === this.weeks) return false;
      this.weeks = weeks;
      if (closed || weeks % NIGHT.every !== 0 || this.resort.slopes.length === 0) return false;
      this.begin();
    }
    this.passed += seconds;
    this.total += seconds;
    this.since = 0;
    for (const { slope, at } of this.groomers) this.fresh.set(slope.id, Math.min(at, this.fresh.get(slope.id) ?? Infinity));
    return true;
  }

  private begin(): void {
    const { resort } = this;
    const garages = resort.buildings.filter(b => b.type === 'groomer').length;
    let meters = BASICS.metersGroomed + garages * ADDS.metersGroomed;
    const fleet = NIGHT.groomers + garages * NIGHT.perGarage;
    this.passed = 0;
    this.count++;
    this.fresh.clear();
    const jobs: Job[] = [];
    for (const slope of resort.slopes) {
      if (meters <= 0) break;
      jobs.push({ slope, side: 0, until: Math.max(0, slope.length - meters) });
      meters -= slope.length;
    }
    // With more groomers than slopes they drive side by side.
    const slopes = jobs.length;
    for (let i = slopes; i < fleet; i++) jobs.push({ ...jobs[i % slopes] });
    for (const { slope } of jobs) {
      const together = jobs.filter(j => j.slope === slope);
      together.forEach((job, k) => (job.side = (k - (together.length - 1) / 2) * 11));
    }
    this.teams = Array.from({ length: Math.min(fleet, jobs.length) }, () => []);
    // The next slope goes to whoever is done first.
    const work = (team: Job[]) => team.reduce((sum, j) => sum + j.slope.length - j.until, 0);
    for (const job of jobs) this.teams.reduce((a, b) => (work(b) < work(a) ? b : a)).push(job);
    this.speed = Math.max(35, ...this.teams.map(work).map(m => m / (NIGHT.seconds - NIGHT.dusk * 1.5)));
    const km = (m: number) => (m / 1000).toFixed(1);
    const all = resort.slopes.reduce((sum, s) => sum + s.length, 0);
    const done = jobs.slice(0, slopes).reduce((sum, j) => sum + j.slope.length - j.until, 0);
    const who = fleet === 1 ? 'The village’s old groomer smooths' : `${fleet} groomers smooth`;
    resort.tell(`Night falls. ${who} ${km(done)} of ${km(all)} km.${done < all - 50 ? ' Build a groomer garage for the rest.' : ''}`);
  }

  /** The groomers at work, each driving up its slope. */
  get groomers(): Groomer[] {
    if (!this.active) return [];
    const standing = new Set(this.resort.slopes);
    return this.teams.flatMap(team => {
      let covered = Math.max(0, this.passed - NIGHT.dusk * 0.5) * this.speed;
      for (const { slope, side, until } of team) {
        const length = slope.length - until;
        if (covered < length) return standing.has(slope) ? [{ slope, side, at: slope.length - covered }] : [];
        covered -= length;
      }
      return [];
    });
  }
}
