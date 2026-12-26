import { NIGHT } from '../data/weather';
import { fleet, type Task, tonight } from './grooming';
import type { Resort, SlopeState } from './resort';

export { NIGHT };

export interface Groomer {
  slope: SlopeState;
  /** Meters from the top of the slope. */
  at: number;
  /** Meters to the side of its middle. */
  side: number;
}

interface Job extends Task {
  side: number;
}

const ease = (f: number): number => f * f * (3 - 2 * f);
const clamp = (v: number): number => Math.min(1, Math.max(0, v));

/**
 * Shows the night the groomers go out. The resort's own clock stands still meanwhile, so a night costs no time or
 * money. Without this the resort grooms everything at once.
 */
export class Night {
  /** Seconds of night shown so far, for things that keep moving in the dark. */
  total = 0;
  private passed = NIGHT.seconds;
  private teams: Job[][] = [];
  private speed = 0;

  constructor(private readonly resort: Resort) {}

  get active(): boolean {
    return this.passed < NIGHT.seconds;
  }

  /** 0 by day, 1 in the middle of the night. */
  get dark(): number {
    return this.active ? ease(clamp(Math.min(this.passed, NIGHT.seconds - this.passed) / NIGHT.dusk)) : 0;
  }

  /** Returns true while it is night and the resort should wait. */
  step(seconds: number): boolean {
    if (!this.active) {
      if (!this.resort.nightDue || this.resort.business.closed) return false;
      this.begin();
    }
    this.passed += seconds;
    this.total += seconds;
    for (const { slope, at } of this.groomers) this.resort.groom(slope, at);
    if (!this.active) {
      // Also whatever the last groomer didn't quite reach.
      for (const { slope, until } of this.teams.flat()) if (this.resort.slopes.includes(slope)) this.resort.groom(slope, until);
      this.resort.nightDue = false;
    }
    return true;
  }

  private begin(): void {
    const { resort } = this;
    this.passed = 0;
    const machines = fleet(resort);
    const jobs: Job[] = tonight(resort).map(task => ({ ...task, side: 0 }));
    // With more groomers than slopes they drive side by side.
    const slopes = jobs.length;
    for (let i = slopes; slopes > 0 && i < Math.min(machines, slopes * 3); i++) jobs.push({ ...jobs[i % slopes] });
    for (const { slope } of jobs) {
      const together = jobs.filter(j => j.slope === slope);
      together.forEach((job, k) => (job.side = (k - (together.length - 1) / 2) * (slope.width / 3.3)));
    }
    this.teams = Array.from({ length: Math.min(machines, jobs.length) }, () => []);
    // The next slope goes to whoever is done first.
    const work = (team: Job[]) => team.reduce((sum, j) => sum + j.slope.length - j.until, 0);
    for (const job of jobs) this.teams.reduce((a, b) => (work(b) < work(a) ? b : a)).push(job);
    this.speed = Math.max(35, ...this.teams.map(work).map(m => m / (NIGHT.seconds - NIGHT.dusk * 1.5)));
    const km = (m: number) => (m / 1000).toFixed(1);
    const all = resort.slopes.reduce((sum, s) => sum + s.length, 0);
    const done = jobs.slice(0, slopes).reduce((sum, j) => sum + j.slope.length - j.until, 0);
    const who = machines === 1 ? 'The village’s old groomer smooths' : `${machines} groomers smooth`;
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
