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

/** How dark it gets while the last guests ski down. */
const EVENING = 0.5;

/**
 * Shows the end of a day: the lifts stop, the last guests ski down, it gets dark, and the groomers go out. The resort's
 * money and weather wait meanwhile. Without this the resort grooms everything at once.
 */
export class Night {
  /** Seconds the resort has waited for the last guests, or null when it isn't waiting. */
  private evening: number | null = null;
  /** How dark it was when the last guest got home. */
  private from = 0;
  /** Seconds of night shown so far, for things that keep moving in the dark. */
  total = 0;
  private passed = NIGHT.seconds;
  private teams: Job[][] = [];
  private speed = 0;
  /** Whether there is a race of the player: the evening waits until it is over. */
  held = false;

  constructor(private readonly resort: Resort) {}

  get active(): boolean {
    return this.passed < NIGHT.seconds;
  }

  /** Seconds since night fell, or null by day. */
  get hour(): number | null {
    return this.active ? this.passed : null;
  }

  /** Whether the lifts have stopped and guests are still on their way down. */
  get closing(): boolean {
    return this.resort.closing && !this.active;
  }

  /** Whether there can be races: lifts and slopes are open, and no groomer is out. */
  get day(): boolean {
    return !this.active && !this.closing;
  }

  /** 0 by day, 1 in the middle of the night. */
  get dark(): number {
    if (this.closing) return EVENING * ease(clamp(this.resort.closedFor / NIGHT.lastCall));
    if (!this.active) return 0;
    const falls = this.from + (1 - this.from) * ease(clamp(this.passed / NIGHT.dusk));
    return Math.min(falls, ease(clamp((NIGHT.seconds - this.passed) / NIGHT.dusk)));
  }

  /** Returns true while it is night and the resort should wait. */
  step(seconds: number): boolean {
    const { resort } = this;
    if (this.held && this.day && resort.lastCall && !resort.business.closed) {
      resort.stepClosing();
      return true;
    }
    if (!this.active) {
      if (this.evening === null) {
        if (!resort.nightDue || resort.business.closed) return false;
        this.evening = 0;
        resort.close();
      }
      this.evening += seconds;
      const steps = this.evening > NIGHT.rush.after ? NIGHT.rush.times : 1;
      let out = true;
      for (let i = 0; i < steps && out; i++) out = resort.stepClosing();
      if (out && this.evening < NIGHT.closing) return true;
      resort.fetchEveryone();
      this.from = this.dark;
      this.evening = null;
      this.begin();
    }
    this.passed += seconds;
    this.total += seconds;
    for (const { slope, at } of this.groomers) this.resort.groom(slope, at);
    if (!this.active) {
      // Also whatever the last groomer didn't quite reach.
      for (const { slope, until } of this.teams.flat()) if (this.resort.groomed.includes(slope)) this.resort.groom(slope, until);
      this.resort.nightDue = false;
      this.resort.openAgain();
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
    // A trail is only as wide as one of them.
    const wide = jobs.filter(j => j.slope.use !== 'trail');
    for (let i = 0; wide.length > 0 && slopes + i < machines && i < wide.length * 2; i++) jobs.push({ ...wide[i % wide.length] });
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
    const all = resort.groomed.reduce((sum, s) => sum + s.length, 0);
    const done = jobs.slice(0, slopes).reduce((sum, j) => sum + j.slope.length - j.until, 0);
    const who = machines === 1 ? 'The village’s old groomer smooths' : `${machines} groomers smooth`;
    resort.tell(`Night falls. ${who} ${km(done)} of ${km(all)} km.${done < all - 50 ? ' Build a groomer garage for the rest.' : ''}`);
  }

  /** The groomers at work, each driving up its slope. */
  get groomers(): Groomer[] {
    if (!this.active) return [];
    const standing = new Set(this.resort.groomed);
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
