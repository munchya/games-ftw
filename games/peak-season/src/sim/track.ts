import type { RaceKind } from '../data/race';
import type { Ride } from './ride';

/** Samples each second, if a track does not say otherwise, and numbers in each of them. */
const RATE = 8;
const EACH = 6;
/** Samples in the longest track. With more, every other one goes, so nobody is slow enough to fill the storage. */
const MOST = 2800;

/** Somebody's way down, to be shown again. */
export interface Track {
  /** Seconds it took. */
  time: number;
  /** Seconds at each gate. */
  gates: number[];
  /** For each moment: east, south, height, heading, edge, and how low they are; 2 more in the air. */
  spots: number[];
  /** Samples each second. Long races have fewer, or they would fill the storage. */
  rate?: number;
}

export interface Seen {
  x: number;
  z: number;
  y: number;
  heading: number;
  edge: number;
  low: number;
  air: boolean;
}

const short = (n: number, part: number): number => Math.round(n * part) / part;

/** Writes down where a racer is, a few times a second. */
export class Recorder {
  private spots: number[] = [];

  constructor(private rate = RATE) {}

  /** `time` is the time of the race, which stands still until the start. */
  note(ride: Ride, time: number): void {
    if (time * this.rate < this.spots.length / EACH) return;
    this.add(ride);
    if (this.spots.length < MOST * EACH) return;
    this.spots = this.spots.filter((_, i) => Math.floor(i / EACH) % 2 === 0);
    this.rate /= 2;
  }
  private add({ x, z, y, heading, edge, tucked, air, fallen }: Ride): void {
    this.spots.push(short(x, 100), short(z, 100), short(y, 100), short(heading, 1000), short(edge, 100), (fallen > 0 ? 1 : tucked ? 1 : 0.25) + (air ? 2 : 0));
  }
  done(ride: Ride, time: number, gates: readonly number[]): Track {
    this.add(ride);
    return { time, gates: gates.map(t => short(t, 1000)), spots: this.spots, ...(this.rate === RATE ? {} : { rate: this.rate }) };
  }
}

/** For a race of this kind. A distance race takes minutes, so it needs fewer samples. */
export const filmOf = (kind: RaceKind): Recorder => new Recorder(kind === 'distance' ? RATE / 2 : RATE);

/** Where they were at a moment. `total` stretches or shortens the whole run to another time. */
export function trackAt({ time, spots, rate = RATE }: Track, at: number, total = time): Seen {
  const last = spots.length / EACH - 1;
  const place = Math.min(last, Math.max(0, ((at * time) / total) * rate));
  const i = Math.min(Math.max(0, last - 1), Math.floor(place));
  // The last stretch is shorter than the others.
  const f = i === last - 1 ? Math.min(1, (place - i) / Math.max(0.05, time * rate - i)) : place - i;
  const [a, b] = [spots.slice(i * EACH, i * EACH + EACH), spots.slice(Math.min(last, i + 1) * EACH, (Math.min(last, i + 1) + 1) * EACH)];
  const mix = (k: number) => a[k] + (b[k] - a[k]) * f;
  const turn = Math.atan2(Math.sin(b[3] - a[3]), Math.cos(b[3] - a[3]));
  return { x: mix(0), z: mix(1), y: mix(2), heading: a[3] + turn * f, edge: mix(4), low: (a[5] % 2) + ((b[5] % 2) - (a[5] % 2)) * f, air: a[5] >= 2 };
}

/** Whether something read from storage is a track. */
export const isTrack = (t: unknown): t is Track => {
  const { time, gates, spots, rate = RATE } = (t ?? {}) as Partial<Track>;
  return Number.isFinite(rate) && rate > 0 && Number.isFinite(time) && Array.isArray(gates) && Array.isArray(spots) && spots.length >= EACH * 2 && spots.length % EACH === 0 && spots.every(Number.isFinite) && gates.every(Number.isFinite);
};
