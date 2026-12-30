import { type Plan, RIVALS } from '../data/rivals';
import { STRIDE, TRAIL } from '../data/trail';
import { type Course, type Pacing, PIECE, type Placed } from './race';

/** Their numbers start here, so nobody takes them for a guest. */
const FIRST = 2_000_000;
/** Meters to the right of the middle of each pair of tracks. */
const TRACKS = [2, 1, 0, -1, -2].map(n => n * TRAIL.pairs);

export interface Rival {
  readonly id: number;
  readonly name: string;
  readonly from: string;
  readonly plan: Plan;
  /** How good they are, compared with a clean run. */
  readonly skill: number;
  /** Meters along the course and to the right of its middle, and meters per second along it and to the right. */
  at: number;
  aside: number;
  speed: number;
  drift: number;
  /** How steep it is where they are, and how many strokes they have made. */
  climb: number;
  strokes: number;
  /** Seconds they needed, once they are there. */
  time: number | null;
  /** The tracks they are in or on their way to, and seconds since they chose them. */
  goal: number;
  settled: number;
}
/** What rivals see of the player. `goal` is where they are going to be. */
export interface Racer {
  at: number;
  aside: number;
  goal: number;
  speed: number;
}

const shapeAt = (plan: Plan, part: number): number => {
  const points: readonly (readonly [number, number])[] = RIVALS.shape[plan];
  const i = Math.max(1, points.findIndex(([p]) => p >= part));
  const [[a, from], [b, to]] = [points[i - 1], points[i]];
  return from + (to - from) * Math.min(1, Math.max(0, (part - a) / (b - a)));
};
/** What makes everyone as fast on average as they are good, whatever they plan. */
const evened = Object.fromEntries((Object.keys(RIVALS.shape) as Plan[]).map(plan => [plan, Array.from({ length: 100 }, (_, i) => 1 / shapeAt(plan, (i + 0.5) / 100)).reduce((a, b) => a + b) / 100])) as Record<Plan, number>;

/** Everyone who races on a trail with the player, at the same time. They ski as fast as a clean run does at each place, as far as they can. */
export class Rivals {
  readonly all: Rival[];
  /** Seconds since the start. */
  clock = 0;

  /** `field` has everyone's times, the fastest first, and `best` is the time of the clean run. */
  constructor(private readonly course: Course, private readonly pacing: Pacing, field: readonly Placed[], best: number) {
    const { plans, row } = RIVALS;
    const mine = course.line(course.start);
    const lanes = [TRACKS[0], TRACKS[2], TRACKS[4]];
    // The player's own row has two places left. The best stand in front.
    const spots = [...lanes.filter(a => a !== mine).map(aside => ({ aside, at: 0 })), ...[1, 2].flatMap(n => lanes.map(aside => ({ aside, at: n * row })))].sort((a, b) => b.at - a.at);
    this.all = field.slice(0, Math.min(plans.length, spots.length)).map(({ name, from, time }, i) => ({
      id: FIRST + i, name, from, plan: plans[i], skill: best / time, at: course.start + spots[i].at, aside: spots[i].aside, goal: spots[i].aside,
      speed: 0, drift: 0, climb: 0, strokes: i * 0.37, time: null, settled: 0,
    }));
  }

  private piece(list: number[], at: number): number {
    return list[Math.min(list.length - 1, Math.max(0, Math.floor((at - this.course.start) / PIECE)))] ?? 0;
  }

  /** How fast someone would ski here with nobody around. */
  private wish({ at, plan, skill }: Rival): number {
    const { start, finish } = this.course;
    // A clean run begins standing. Later on nobody does.
    const good = this.piece(this.pacing.speed, Math.max(at, start + 40));
    return Math.max(1.5, good * skill * evened[plan] * shapeAt(plan, (at - start) / (finish - start)));
  }

  step(seconds: number, me: Racer): void {
    const { finish } = this.course;
    const { follow } = RIVALS;
    this.clock += seconds;
    for (const one of this.all) {
      one.climb = this.piece(this.pacing.climb, one.at);
      one.settled += seconds;
      let want = this.wish(one);
      if (one.time !== null) {
        // Whoever came first makes room for the others.
        const place = this.all.filter(o => o.time !== null && o.time < one.time!).length;
        const left = finish + RIVALS.stop + (this.all.length - 1 - place) * RIVALS.apart - one.at;
        want = left <= 0.05 ? 0 : Math.min(want, Math.sqrt(2 * 1.3 * left));
      }
      const behind = me.at - one.at;
      const after = one.time === null && one.plan === 'follow' && behind > 0 && behind < follow.reach && me.speed > want * follow.least && me.speed < want * 1.1 && finish - one.at > follow.last;
      if (after) {
        want = Math.max(0, me.speed + (behind - follow.gap) * 0.4);
        if (this.open(one, me.goal, me)) this.go(one, me.goal);
      }
      const slow = this.ahead(one, one.goal, want, me);
      if (slow && !after) {
        const { aside } = one;
        const other = TRACKS.filter(t => Math.abs(t - one.goal) > 0.1 && Math.abs(t - one.goal) < TRAIL.pairs * 2.1).sort((a, b) => Math.abs(a - aside) - Math.abs(b - aside) || b - a)
          .find(t => this.open(one, t, me) && !this.ahead(one, t, want, me));
        if (other !== undefined) this.go(one, other);
      }
      // Nobody skis into the one ahead of them.
      const next = this.next(one, me);
      if (next && next.away < next.gap + 6) want = Math.min(want, Math.max(0, next.speed + (next.away - next.gap) * 0.8));
      one.speed += Math.min(RIVALS.faster * seconds, Math.max(-RIVALS.slower * seconds, want - one.speed));
      // However it comes, they stay behind.
      if (next && next.away < RIVALS.gap * 0.7) one.speed = Math.min(one.speed, next.speed);
      const before = one.at;
      one.at += one.speed * seconds;
      if (one.time === null && one.at >= finish) one.time = this.clock - seconds * (1 - (finish - before) / Math.max(1e-6, one.at - before));
      const most = Math.min(RIVALS.drift, one.speed * 0.3);
      one.drift += (Math.min(most, Math.max(-most, (one.goal - one.aside) * 1.8)) - one.drift) * (1 - Math.exp(-seconds * 6));
      one.aside += one.drift * seconds;
      const { quick, steep } = STRIDE.hill;
      one.strokes += (seconds * Math.min(1, one.speed / 2)) / (STRIDE.beat * (1.06 - quick * Math.min(1, Math.max(0, one.climb / steep))));
    }
  }

  private go(one: Rival, track: number): void {
    if (one.settled < RIVALS.settle || Math.abs(one.goal - track) < 0.05) return;
    one.goal = track;
    one.settled = 0;
  }

  /** Everybody else, and how far ahead they are. */
  private others(one: Rival, me: Racer): (Racer & { away: number; gap: number })[] {
    return [...this.all.filter(o => o !== one), me].map(o => ({ at: o.at, aside: o.aside, goal: o.goal, speed: o.speed, away: o.at - one.at, gap: o === me ? RIVALS.view : RIVALS.gap }));
  }
  /** Someone slower who is ahead in these tracks. */
  private ahead(one: Rival, track: number, speed: number, me: Racer): boolean {
    return this.others(one, me).some(o => o.away > 0 && o.away < RIVALS.look && o.speed < speed - 0.15 && Math.abs(o.goal - track) < 0.8);
  }
  /** Whether there is room for one more in these tracks, which nobody is crossing either, until the change is over. */
  private free(one: Rival, track: number, me: Racer): boolean {
    const [front, back] = RIVALS.room;
    return !this.others(one, me).some(o => o.away < front + o.gap - RIVALS.gap + Math.max(0, one.speed - o.speed) * RIVALS.settle && o.away > -back - Math.max(0, o.speed - one.speed) * RIVALS.settle && track > Math.min(o.goal, o.aside) - 0.8 && track < Math.max(o.goal, o.aside) + 0.8);
  }
  /** The same for those tracks and all between here and there. */
  private open(one: Rival, track: number, me: Racer): boolean {
    const [low, high] = [Math.min(one.goal, track), Math.max(one.goal, track)];
    return TRACKS.every(t => t < low - 0.1 || t > high + 0.1 || Math.abs(t - one.goal) < 0.1 || this.free(one, t, me));
  }
  /** Who is right in front. */
  private next(one: Rival, me: Racer): { away: number; speed: number; gap: number } | null {
    return this.others(one, me).filter(o => o.away > 0 && Math.abs(o.aside - one.aside) < 0.8).sort((a, b) => a.away - b.away)[0] ?? null;
  }

  /** The place of someone who is so many meters along the course, counted from 1. */
  place(at: number): number {
    return 1 + this.all.filter(o => o.time !== null || o.at > at).length;
  }

  /** Everyone's times, the fastest first. Whoever isn't there yet goes on as before. `mine` is the time of the player. */
  table(mine: number | null): Placed[] {
    const { start, finish } = this.course;
    const all: Placed[] = this.all.map(({ name, from, time, at, speed }) => ({ name, from, time: time ?? this.clock + Math.max(0.01, finish - at) / Math.max(1, (at - start) / Math.max(1, this.clock), speed * 0.5) }));
    if (mine !== null) all.push({ name: 'You', from: '', time: mine, you: true });
    return all.sort((a, b) => a.time - b.time);
  }
}
