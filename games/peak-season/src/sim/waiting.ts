import { HALL, type LiftLine } from './liftline';
import type { Point } from './terrain';

/** Meters between two people in a lane. */
const ROOM = 1.5;
/** How far outside the gates whoever joins the line comes from, in meters. */
const COMES = 9;
const smooth = (v: number): number => {
  const f = Math.min(1, Math.max(0, v));
  return f * f * (3 - 2 * f);
};
export interface Waiting extends Point {
  /** Which way they look, and whether they move right now, 0 to 1. */
  turn: number;
  moves: number;
}

/** Where somebody in front of a lift is, who gets on the chair that comes `chairs` chairs from now. They go from `go.from` to `go.to` chairs before it comes: the first one through the small gate onto the carpet, to `seat`, and everybody behind moves up. `many` is how many places the line has. */
export function waitingAt(line: LiftLine, lane: number, chairs: number, many: number, seat: Point, go: { from: number; to: number }): Waiting {
  const { half } = line.size;
  const up = HALL.first - lane * HALL.wide;
  const ahead = Math.max(0, chairs - go.to);
  const place = Math.floor(ahead);
  const part = Math.min(1, (ahead - place) / (go.from - go.to));
  const moves = ahead > 0 && part < 1 ? Math.sin(part * Math.PI) : 0;
  const front = 2.3;
  // Nobody stands right between the ticket gates.
  const far = (n: number) => (n >= many ? HALL.gate + COMES : front + (n - 1) * ROOM + (front + (n - 1) * ROOM > HALL.gate - 1.2 ? 2 : 0));
  if (place >= 1) return { ...line.at(half + far(place) + (far(place + 1) - far(place)) * smooth(part), up), turn: line.angle + Math.PI / 2, moves };
  // Around the corner: to the left first, then up.
  const to = line.where(seat);
  const t = 1 - smooth(part);
  const [a, b, c] = [{ right: half + front, up }, { right: to.right, up: up + 0.3 }, to];
  const mix = (k: 'right' | 'up') => (1 - t) ** 2 * a[k] + 2 * (1 - t) * t * b[k] + t * t * c[k];
  const way = (k: 'right' | 'up') => (1 - t) * (b[k] - a[k]) + t * (c[k] - b[k]);
  return { ...line.at(mix('right'), mix('up')), turn: line.angle + Math.atan2(-way('right'), way('up')), moves };
}

/** Where the first one in a lane stands. */
export const firstIn = (line: LiftLine, lane: number): Point & { heading: number; speed: number } => ({ ...line.at(line.size.half + 2.3, HALL.first - lane * HALL.wide), heading: line.angle + Math.PI / 2, speed: 0 });
