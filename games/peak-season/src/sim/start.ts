import { START } from '../data/race';
import type { Ride } from './ride';

/** How well a push was timed. `steady` is what holding the key does. */
export type Push = 'perfect' | 'good' | 'early' | 'late' | 'steady';

/** The first seconds of a race: waiting behind the bar, then pushing off with both poles, again and again. The clock starts with the first push. */
export class Start {
  /** Whether the racer has gone through the bar. */
  left = false;
  /** Seconds since then. */
  time = 0;
  /** Seconds since the last push. */
  since = Infinity;
  pushes = 0;
  /** Seconds since the signal, while still behind the bar. */
  private waited = 0;
  /** What the poles still have to give in this push, in meters per second, and how long the pull takes. */
  private rest = 0;
  private drive: number = START.first;

  constructor(private readonly ride: Ride) {
    ride.halt();
    ride.poles = { phase: 0, count: 0, wind: 0 };
  }

  get over(): boolean {
    return this.time > START.seconds;
  }
  /** Whether the arms are in front again, for another full push. */
  get ready(): boolean {
    return !this.over && this.since >= START.beat - START.soon;
  }

  /** Too early and the arms are still on their way, so there is little behind it. */
  push(steady = false): Push | null {
    const { ride, since } = this;
    if (this.over || ride.air || ride.fallen > 0) return null;
    const how: Push = !this.left ? (this.waited <= START.quick ? 'perfect' : 'good') : !this.ready ? 'early' : steady ? 'steady' : since <= START.beat + START.window ? 'good' : 'late';
    const strong = how === 'early' ? START.good * 0.6 * (since / START.beat) ** 3 : START[how];
    this.rest = strong * Math.max(START.least, 1 - ride.speed / START.fast);
    this.drive = this.left ? START.drive : START.first;
    this.leave();
    this.since = 0;
    this.pushes++;
    return how;
  }

  private leave(): void {
    this.left = true;
    this.ride.gentle = true;
  }

  /** Before the signal: holding the key makes the racer crouch. */
  wait(seconds: number, held: boolean): void {
    const { poles } = this.ride;
    if (poles) poles.wind += ((held ? 1 : 0) - poles.wind) * (1 - Math.exp(-seconds * 9));
  }

  /** Call after the signal, before each step of the skier. Whoever holds the key pushes on without rhythm. Returns the push this made. */
  step(seconds: number, held = false): Push | null {
    const { ride } = this;
    let how: Push | null = null;
    if (!this.left) {
      if (held) how = this.push();
      else {
        this.wait(seconds, false);
        // Nobody stands there forever.
        this.waited += seconds;
        if (this.waited > START.patience) this.leave();
        return null;
      }
    } else if (held && this.since >= START.beat + START.window) how = this.push(true);
    // The speed comes while the arms pull.
    if (this.rest > 0 && this.since < this.drive) {
      const part = Math.min(1, seconds / (this.drive - this.since));
      ride.shove(this.rest * part);
      this.rest *= 1 - part;
    }
    this.time += seconds;
    this.since += seconds;
    ride.gentle = !this.over;
    const { since, drive } = this;
    const wind = (ride.poles?.wind ?? 0) * Math.exp(-seconds * 12);
    ride.poles = this.over ? null : { phase: this.pushes === 0 ? 0 : since < drive ? since / drive : Math.min(2, 1 + (since - drive) / (START.beat - START.soon - drive)), count: this.pushes, wind };
    return how;
  }
}
