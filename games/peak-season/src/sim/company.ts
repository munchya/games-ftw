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

/** Someone on a trail: how many meters along it, how fast, how far to the right of the middle, and which lane they are in or on their way to. */
export interface OnTrail {
  id: number;
  at: number;
  speed: number;
  aside: number;
  lane: number;
}
/** The tracks on the right, the middle, and the tracks on the left. */
const LANES = [TRAIL.tracks, 0, -TRAIL.tracks];
export const PASS = {
  /** Meters ahead of someone slower from which people pass, and behind them. */
  ahead: 14,
  behind: 5,
  /** Nobody goes back to the right for less than so many free meters. */
  back: 24,
  /** Nobody changes lanes into someone this close, however fast. */
  beside: 4,
  /** How many meters per second slower others have to be to pass them, and to keep people from going back. The gap between keeps them from changing their mind. */
  slower: 0.3,
  still: 0.1,
  /** Seconds over which speed is judged: hills and strokes change it all the time. */
  judge: 2.5,
  /** Lanes are only changed once the last change is over, to this many meters. */
  there: 0.15,
  /** Meters per second to the side: at most, at least, and for each meter per second ahead. And how quickly that starts. */
  most: 2.4,
  least: 0.6,
  slant: 0.35,
  start: 3,
};

/** Which lane of a trail to take, in meters to the right of the middle: the tracks on the right, or one further left to pass someone slower. */
export function laneOf(me: OnTrail, others: readonly OnTrail[], length: number): number {
  const lane = LANES.indexOf(me.lane);
  if (lane < 0) return TRAIL.tracks;
  // Whoever has started to change lanes gets it done.
  if (Math.abs(me.aside - me.lane) > PASS.there) return me.lane;
  const near = others.filter(o => o.id !== me.id).map(o => ({ ...o, ahead: ((((o.at - me.at + length / 2) % length) + length) % length) - length / 2 }));
  const within = (to: number) => near.filter(o => o.lane === to || Math.abs(o.aside - to) < TRAIL.tracks / 2);
  const beside = (to: number) => within(to).some(o => Math.abs(o.ahead) < PASS.beside);
  const slower = (to: number, by: number, from: number, until: number) => within(to).some(o => o.speed < me.speed - by && o.ahead > from && o.ahead < until);
  if (slower(me.lane, PASS.slower, 0, PASS.ahead)) {
    const free = (to: number) => !beside(to) && !slower(to, PASS.slower, -PASS.behind, PASS.ahead);
    if (lane === 0) return free(0) ? 0 : !beside(0) && free(LANES[2]) ? LANES[2] : me.lane;
    return (lane === 1 ? [LANES[2], LANES[0]] : [0]).find(free) ?? me.lane;
  }
  const right = LANES[lane - 1];
  return right !== undefined && !beside(right) && !slower(right, PASS.still, -PASS.behind, PASS.back) ? right : me.lane;
}

/** Remembers for everyone on a trail which lane they are in, so they pass each other without changing their mind. */
export class TrailLanes {
  private readonly all = new Map<number, OnTrail & { drift: number }>();
  /** Where everyone was a moment ago. */
  private track: OnTrail[] = [];
  private next: OnTrail[] = [];

  /** Starts a new moment. `me` is the player, who decides alone. */
  begin(me: { at: number; speed: number; aside: number } | null, seconds: number): void {
    this.track = this.next;
    this.next = [];
    if (!me) return;
    const lane = LANES.reduce((best, to) => (Math.abs(to - me.aside) < Math.abs(best - me.aside) ? to : best));
    const player = { ...me, id: -1, lane, drift: 0, speed: this.judged(-1, me.speed, seconds) };
    this.all.set(-1, player);
    this.track.push(player);
  }

  clear(): void {
    this.all.clear();
    [this.track, this.next] = [[], []];
  }

  private judged(id: number, speed: number, seconds: number): number {
    const before = this.all.get(id)?.speed;
    return before === undefined || speed === 0 ? speed : before + (speed - before) * (1 - Math.exp(-seconds / PASS.judge));
  }

  /** Moves someone to where they want to be. Returns how far right of the middle that is, and how many meters per second they go to the right. Bends that are `tight` have no tracks. */
  step(id: number, at: number, speed: number, tight: boolean, length: number, seconds: number): { aside: number; drift: number } {
    const old = this.all.get(id) ?? { aside: TRAIL.tracks, lane: TRAIL.tracks, drift: 0 };
    const one = { id, at, aside: old.aside, lane: old.lane, drift: 0, speed: this.judged(id, speed, seconds) };
    // Nobody slides sideways while they lie in the snow.
    if (speed > 0 && seconds > 0) {
      one.lane = tight ? 0 : laneOf(one, this.track, length);
      const most = Math.min(PASS.most, Math.max(PASS.least, speed * PASS.slant));
      const want = Math.min(most, Math.max(-most, (one.lane - one.aside) * 1.5));
      one.drift = old.drift + Math.min(PASS.start * seconds, Math.max(-PASS.start * seconds, want - old.drift));
      one.aside += one.drift * seconds;
    } else if (speed > 0) one.drift = old.drift;
    this.all.set(id, one);
    this.next.push(one);
    return one;
  }
}
