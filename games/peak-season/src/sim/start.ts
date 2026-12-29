import { START } from '../data/race';
import type { Ride } from './ride';

/** How well a push was timed. */
export type Push = 'good' | 'early' | 'late';

/** The first seconds of a race: waiting behind the bar, then pushing off with both poles, again and again. The clock starts with the first push. */
export class Start {
  /** Whether the racer has gone through the bar. */
  left = false;
  /** Seconds since then. */
  time = 0;
  /** Seconds since the last push. */
  since = Infinity;
  pushes = 0;
  private waited = 0;

  constructor(private readonly ride: Ride) {
    ride.halt();
    ride.stroke = 0;
  }

  get over(): boolean {
    return this.time > START.seconds;
  }
  /** Whether the arms are in front again, for another full push. */
  get ready(): boolean {
    return !this.over && this.since >= START.beat;
  }

  /** Too early and the arms are still on their way, so there is little behind it. */
  push(): Push | null {
    const { ride, since } = this;
    if (this.over || ride.air || ride.fallen > 0) return null;
    const how: Push = !this.left || (since >= START.beat && since <= START.beat + START.window) ? 'good' : since < START.beat ? 'early' : 'late';
    ride.shove(how === 'good' ? START.good : how === 'late' ? START.late : START.good * (since / START.beat) ** 3);
    this.leave();
    this.since = 0;
    this.pushes++;
    return how;
  }

  private leave(): void {
    this.left = true;
    this.ride.gentle = true;
  }

  /** Call after the signal, before each step of the skier. */
  step(seconds: number): void {
    const { ride } = this;
    if (!this.left) {
      // Nobody stands there forever.
      this.waited += seconds;
      if (this.waited > START.patience) this.leave();
      return;
    }
    this.time += seconds;
    this.since += seconds;
    ride.gentle = !this.over;
    const { since } = this;
    ride.stroke = this.over ? null : since < START.drive ? since / START.drive : Math.max(0, 1 - (since - START.drive) / (START.beat - START.drive));
  }
}
