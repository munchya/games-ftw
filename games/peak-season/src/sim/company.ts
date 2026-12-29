import { FALL, type GuestKind, GUESTS } from '../data/guests';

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
/** How many guests on a kilometer make it that busy. */
const BUSY = 14;

/**
 * Each simulated guest stands for several people. Next to the player the others can be seen, too,
 * spread over the whole slope. They only exist while the player skis.
 */
export class Company {
  readonly people: Companion[];

  /** `here` guests ski this slope now, and `everywhere` on all slopes. */
  constructor(private readonly length: number, here: number, everywhere: number, random: () => number = Math.random) {
    const busy = Math.min(1, here / (length / 1000) / BUSY);
    const count = everywhere === 0 ? 0 : Math.max(3, Math.round(length * (busy / ROOM.busy + (1 - busy) / ROOM.quiet)));
    const kinds = Object.keys(GUESTS) as GuestKind[];
    this.people = Array.from({ length: count }, (_, i) => {
      let luck = random();
      const kind = kinds.find(k => (luck -= GUESTS[k].share) < 0) ?? 'regular';
      return { id: FIRST + i, kind, done: ((i + random()) / count) * length, speed: GUESTS[kind].speed * (0.85 + random() * 0.4), lane: random() * 2 - 1, fallen: 0 };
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
      if (open) one.done = 5;
      else this.people.splice(i, 1);
    }
  }

  knock(id: number): void {
    const one = this.people.find(p => p.id === id);
    if (one && !one.fallen) one.fallen = DOWN;
  }
}
