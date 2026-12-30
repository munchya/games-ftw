import { FALL, type GuestKind, GUESTS } from '../data/guests';
import { NORDIC, TRAIL } from '../data/trail';

/** Someone on the slope next to the player. */
export interface Companion {
  id: number;
  kind: GuestKind;
  /** Meters from the top, and how fast that grows. */
  done: number;
  speed: number;
  /** -1 to 1: where on the slope they like to ski. */
  lane: number;
  /** Seconds until they stand again. */
  fallen: number;
}

/** Their numbers start here, so nobody takes them for a guest of the resort. */
const FIRST = 1_000_000;
/** Seconds in the snow after somebody ran into them. */
const DOWN = FALL.seconds;
/** Meters of slope for each of them: when it is as good as empty, and on the busiest one. */
const ROOM = { quiet: 85, busy: 28 };
/** The same on a trail, where people ski one behind the other. */
const TRACK = { quiet: 170, busy: TRAIL.room };
/** How many guests on a kilometer make it that busy. */
const BUSY = 14;

/**
 * Each simulated guest stands for several people. Next to the player the others can be seen, too,
 * spread over the whole slope. They only exist while the player skis.
 */
export class Company {
  readonly people: Companion[];

  /** `here` guests ski this slope now, and `everywhere` on all slopes. On a `trail` they go around. */
  constructor(private readonly length: number, here: number, everywhere: number, random: () => number = Math.random, private readonly trail = false) {
    const busy = Math.min(1, here / (length / 1000) / BUSY);
    const room = trail ? TRACK : ROOM;
    const count = everywhere === 0 ? 0 : Math.max(3, Math.round(length * (busy / room.busy + (1 - busy) / room.quiet)));
    const kinds = Object.keys(GUESTS) as GuestKind[];
    this.people = Array.from({ length: count }, (_, i) => {
      let luck = random();
      const kind = kinds.find(k => (luck -= GUESTS[k].share) < 0) ?? 'regular';
      return { id: FIRST + i, kind, done: ((i + random()) / count) * length, speed: trail ? NORDIC.speed[kind] * (0.9 + random() * 0.2) : GUESTS[kind].speed * (0.85 + random() * 0.4), lane: random() * 2 - 1, fallen: 0 };
    });
  }

  /** `open` is false when nobody else may start. */
  step(seconds: number, open: boolean): void {
    for (let i = this.people.length - 1; i >= 0; i--) {
      const one = this.people[i];
      if (one.fallen > 0) {
        one.fallen = Math.max(0, one.fallen - seconds);
        continue;
      }
      one.done += one.speed * seconds;
      if (one.done < this.length) continue;
      if (open) one.done = this.trail ? one.done - this.length : 5;
      else this.people.splice(i, 1);
    }
  }

  knock(id: number): void {
    const one = this.people.find(p => p.id === id);
    if (one && !one.fallen) one.fallen = DOWN;
  }
}

/** Someone on a trail: how many meters along it, how fast, and how far to the right of the middle. */
export interface OnTrail {
  at: number;
  speed: number;
  aside: number;
}
/** Meters ahead of someone slower from which people pass, and behind them. */
const PASS = { ahead: 14, behind: 5 };
/** Which lane of a trail to take, in meters to the right of the middle: the tracks, or the middle to pass someone slower who is in them. */
export function laneOf(me: Pick<OnTrail, 'at' | 'speed'>, others: readonly OnTrail[], length: number): number {
  const slower = others.some(o => {
    const ahead = ((((o.at - me.at + length / 2) % length) + length) % length) - length / 2;
    return o.speed < me.speed && o.aside > TRAIL.tracks / 2 && ahead < PASS.ahead && ahead > -PASS.behind;
  });
  return slower ? 0 : TRAIL.tracks;
}
