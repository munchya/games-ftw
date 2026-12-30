import type { Strider } from './stride';

/** Small challenges on a lap without a race. `goal` is what `done` has to reach. */
export interface Dare {
  text: string;
  done: number;
  goal: number;
  unit?: string;
}
type Usual = 'pass' | 'flow' | 'draft' | 'step';
type Kind = Usual | 'climb';

/** Meters that a hill has to climb, and how steep it has to be. */
const HILL = { rise: 8, steep: 0.03 };
/** Seconds that legs may rest on it. */
const BREAK = 1.6;

/** Finds something to try for someone on a trail, one thing at a time. */
export class Dares {
  now: Dare | null = null;
  /** How many were done. */
  count = 0;
  private kind: Kind | null = null;
  /** What was last tried, so it changes. */
  private readonly turn: Usual[] = ['pass', 'flow', 'draft', 'step'];
  /** Where others were a moment ago. */
  private ahead = new Map<number, number>();
  private still = 0;
  private wait = 6;

  /** `rise` tells how many meters the trail climbs from here until its next top. */
  constructor(private readonly length: number, private readonly rise: (at: number) => number) {}

  /** Returns the text of a challenge that was just done. */
  step(strider: Strider, others: readonly { id: number; at?: number }[], stroke: string | null, seconds: number): string | null {
    const { ride, at } = strider;
    let passed = 0;
    const seen = new Map<number, number>();
    for (const { id, at: theirs } of others) {
      if (theirs === undefined) continue;
      const away = ((((theirs - at + this.length / 2) % this.length) + this.length) % this.length) - this.length / 2;
      // Several people may share a number, so only the nearest one counts.
      if (Math.abs(away) < Math.abs(seen.get(id) ?? Infinity)) seen.set(id, away);
    }
    for (const [id, away] of seen) {
      const before = this.ahead.get(id);
      if (before !== undefined && before > 0 && away <= 0 && before - away < 5) passed++;
    }
    this.ahead = seen;
    this.still = stroke ? 0 : this.still + seconds;

    if (!this.now) {
      this.wait -= seconds;
      if (this.wait <= 0) this.pick(strider, seen);
      return null;
    }
    const { now, kind } = this;
    if (kind === 'pass') now.done += passed;
    else if (kind === 'flow') now.done = stroke === 'good' || stroke === 'step' ? now.done + 1 : stroke === null ? now.done : 0;
    else if (kind === 'draft') now.done += strider.drafting ? seconds : 0;
    else if (kind === 'step') now.done += stroke === 'step' ? 1 : 0;
    else if (this.still > BREAK || ride.fallen > 0) return this.end(4);
    else if (this.rise(at) < 1) now.done = now.goal;
    else now.done = Math.max(now.done, now.goal - this.rise(at));
    if (now.done < now.goal) return null;
    this.count++;
    const { text } = now;
    this.end(5);
    return text;
  }

  private end(wait: number): null {
    this.now = this.kind = null;
    this.wait = wait;
    return null;
  }

  private pick(strider: Strider, others: Map<number, number>): void {
    const rise = this.rise(strider.at);
    if (rise > HILL.rise && strider.ride.climb > HILL.steep) return this.set('climb', { text: 'Climb this hill without a break', done: 0, goal: Math.round(rise), unit: 'm' });
    const kind = this.turn.find(k => (k !== 'pass' && k !== 'draft') || others.size > 1);
    if (!kind) return;
    this.turn.push(...this.turn.splice(this.turn.indexOf(kind), 1));
    const dares: Record<Usual, Dare> = {
      pass: { text: 'Pass 5 skiers', done: 0, goal: 5 },
      flow: { text: '25 good strokes in a row', done: 0, goal: 25 },
      draft: { text: 'Stay behind someone, out of the wind', done: 0, goal: 10, unit: 's' },
      step: { text: 'Step around bends with the inside leg', done: 0, goal: 5 },
    };
    this.set(kind, dares[kind]);
  }
  private set(kind: Kind, dare: Dare): void {
    [this.kind, this.now] = [kind, dare];
  }
}

/** For each piece of a loop, how many meters it climbs from there to the next top. Small dips don't count. */
export function climbs(heights: readonly number[], dip = 1.5): number[] {
  const n = heights.length;
  return heights.map((h, i) => {
    let top = h;
    for (let k = 1; k < n; k++) {
      const next = heights[(i + k) % n];
      if (next < top - dip) break;
      top = Math.max(top, next);
    }
    return top - h;
  });
}
