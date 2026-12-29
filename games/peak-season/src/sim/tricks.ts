import { SHOW, TRICKS } from '../data/tricks';
import { parkSpots } from './park';

/** What somebody does between leaving a jump and standing on the snow again. */
export interface Stunt {
  /** Turned around the way up (to the left is positive) and over the head (forward is positive). */
  spin: number;
  flip: number;
  spinning: number;
  flipping: number;
  /** Seconds a ski or the board was held, and whether it is now. */
  grab: number;
  grabbing: boolean;
  /** Meters on a box or rail, and whether they went sideways there. */
  rail: number;
  slid: boolean;
  /** Seconds in the air. */
  air: number;
}
export const newStunt = (): Stunt => ({ spin: 0, flip: 0, spinning: 0, flipping: 0, grab: 0, grabbing: false, rail: 0, slid: false, air: 0 });

const clamp = (v: number, most: number): number => Math.min(most, Math.max(-most, v));

/** Turns in the air. Whoever lets go comes out of it at the next good moment to land. */
export function turnBody(s: Stunt, spin: number, flip: number, grab: boolean, seconds: number): void {
  s.air += seconds;
  const reach = (at: number, speed: number, whole: number, ahead: number) => Math.round((at + Math.sign(speed) * ahead) / whole) * whole;
  const spinTo = spin ? spin * TRICKS.spin : clamp((reach(s.spin, s.spinning, Math.PI, 0.5) - s.spin) * 10, TRICKS.spin);
  const flipTo = flip ? flip * TRICKS.flip : clamp((reach(s.flip, s.flipping, Math.PI * 2, 1.7) - s.flip) * 10, TRICKS.flip);
  s.spinning += (spinTo - s.spinning) * (1 - Math.exp(-seconds * 22));
  s.flipping += (flipTo - s.flipping) * (1 - Math.exp(-seconds * 22));
  s.spin += s.spinning * seconds;
  s.flip += s.flipping * seconds;
  s.grabbing = grab;
  if (grab) s.grab += seconds;
}

/** How far the body is from standing on its feet, as parts of what still works: above 1 is a fall. */
export function sloppiness({ spin, flip }: Stunt): number {
  const off = (at: number, whole: number) => Math.abs(at - Math.round(at / whole) * whole);
  return Math.max(off(spin, Math.PI) / TRICKS.sloppy.spin, off(flip, Math.PI * 2) / TRICKS.sloppy.flip);
}

export interface Trick {
  name: string;
  points: number;
  /** Landed exactly. */
  clean: boolean;
}

/** What a landed stunt is called and worth. Null for a hop that nobody would notice. */
export function trickOf(s: Stunt, board: boolean): Trick | null {
  const { points } = TRICKS;
  const halves = Math.abs(Math.round(s.spin / Math.PI));
  const turns = Math.round(s.flip / (Math.PI * 2));
  const parts: [string, number][] = [];
  if (s.rail > 2) parts.push([s.slid ? 'Boardslide' : 'Rail', s.rail * points.meter * (s.slid ? points.slide : 1)]);
  if (turns) parts.push([`${Math.abs(turns) > 1 ? 'Double ' : ''}${turns > 0 ? 'front flip' : 'backflip'}`, points.flip * Math.abs(turns) * (1 + (Math.abs(turns) - 1) * 0.3)]);
  if (halves) parts.push([`${halves * 180}`, 100 * halves + 50 * halves * halves]);
  if (s.grab > 0.12) parts.push([board ? 'Indy grab' : 'Mute grab', points.grab + s.grab * points.grabSecond]);
  if (parts.length === 0) {
    if (s.air < 0.7) return null;
    parts.push(['Straight air', points.air]);
  }
  const clean = sloppiness(s) < 0.25;
  const sum = parts.reduce((all, [, p]) => all + p, 0) * (1 + (parts.length - 1) * points.mixed) * (clean ? points.clean : 1);
  const name = parts.map(([n]) => n).join(' + ');
  return { name: name[0].toUpperCase() + name.slice(1), points: Math.round(sum / 10) * 10, clean };
}

/** The points for gold, silver and bronze in a snow park of this length, or null if it is too short for medals. */
export function medalPoints(length: number): number[] | null {
  const things = parkSpots(length).length;
  if (things < SHOW.least) return null;
  let sum = 0;
  for (let i = 0; i < Math.min(things, SHOW.most); i++) sum += Math.min(TRICKS.most, 1 + i / 2);
  return SHOW.each.map(p => Math.round((p * sum) / 100) * 100);
}
/** 1 is gold, 0 is no medal. */
export const medalFor = (score: number, length: number): number => (medalPoints(length)?.findIndex(p => score >= p) ?? -1) + 1;

/** Counts the points of one run through a snow park. */
export class Show {
  score = 0;
  /** What the next trick is multiplied by. */
  combo = 1;
  best: Trick | null = null;
  tricks = 0;
  private left = 0;
  private readonly seen = new Set<string>();

  /** Returns the trick with the points it really gave. */
  land(trick: Trick): Trick & { times: number; again: boolean } {
    const again = this.seen.has(trick.name);
    this.seen.add(trick.name);
    const times = this.combo;
    const points = Math.round((trick.points * times * (again ? TRICKS.points.again : 1)) / 10) * 10;
    this.score += points;
    this.tricks++;
    if (!this.best || points > this.best.points) this.best = { ...trick, points };
    this.combo = Math.min(TRICKS.most, this.combo + 0.5);
    this.left = TRICKS.combo;
    return { ...trick, points, times, again };
  }

  /** The combo is over after a fall. */
  fall(): void {
    this.combo = 1;
  }

  step(seconds: number): void {
    this.left -= seconds;
    if (this.left <= 0) this.combo = 1;
  }
}
