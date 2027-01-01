import { seeded } from '../../../shared/random';
import { edgeOf, RACE_ROOM, standsClear } from './markers';
import type { Course, InTheWay } from './race';
import type { SlopeState } from './resort';
import { along } from './slope';
import { distance, type Point } from './terrain';

type Raced = Pick<SlopeState, 'id' | 'path' | 'length' | 'width' | 'use'>;

/** Meters between two posts, how close they may get in a bend, and between two rows of nets. */
const POSTS = { gap: 3, least: 1.5, most: 5.5 };
const ROW = 1.7;
/** Rows on an easy stretch, and where somebody could really fly off. */
const ROWS = { usual: 2, bend: 3 };
/** How sharply a slope turns within 60 m for that, as an angle. */
const SHARP = 0.42;
/** Meters behind the start house, and after the finish, that have nets. */
const ENDS = { start: 14, finish: 28 };

/** One piece of net without a gap. `row` 0 is the closest to the course. */
export interface Net {
  side: number;
  row: number;
  posts: Point[];
}

/** Where the slope is at `at`, which way it goes there, and a spot to its side: positive is to the right of someone going down. */
function frame({ path, length }: Raced, at: number): { p: Point; fx: number; fz: number } {
  const [p, a, b] = [along(path, at), along(path, Math.max(0, at - 8)), along(path, Math.min(length, at + 8))];
  const run = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  return { p, fx: (b.x - a.x) / run, fz: (b.z - a.z) / run };
}
const beside = (slope: Raced, at: number, off: number): Point => {
  const { p, fx, fz } = frame(slope, at);
  return { x: p.x - fz * off, z: p.z + fx * off };
};
function bends(slope: Raced, at: number): boolean {
  const [a, b] = [frame(slope, Math.max(0, at - 30)), frame(slope, Math.min(slope.length, at + 30))];
  return Math.abs(Math.atan2(a.fx * b.fz - a.fz * b.fx, a.fx * b.fx + a.fz * b.fz)) > SHARP;
}
/** Meters from the middle to the first net. */
const first = (slope: Raced, at: number, side: number): number => Math.max(Math.abs(edgeOf(slope, at, side)), slope.width / 2 + RACE_ROOM) + 1;

/** The nets on both sides of a slope that is raced. They leave gaps for whatever crosses it, and for `things` like towers of lifts. */
export function netsFor(slope: Raced, slopes: readonly Raced[], course: Pick<Course, 'start' | 'finish'>, things: readonly InTheWay[] = []): Net[] {
  const nets: Net[] = [];
  const [from, to] = [Math.max(2, course.start + ENDS.start), Math.min(slope.length - 2, course.finish + ENDS.finish)];
  for (const side of [-1, 1]) {
    for (let row = 0; row < ROWS.bend; row++) {
      let posts: Point[] = [];
      const done = () => {
        if (posts.length > 2) nets.push({ side, row, posts });
        posts = [];
      };
      for (let at = from; at < to; at += POSTS.gap) {
        const spot = beside(slope, at, side * (first(slope, at, side) + row * ROW));
        const last = posts[posts.length - 1];
        // On the inner side of a bend they would stand on top of each other.
        if (last && distance(last, spot) < POSTS.least) continue;
        const stands = (row < ROWS.usual || bends(slope, at)) && standsClear(slope, slopes, spot, at, slope.id) && !things.some(t => distance(t, spot) < (t.r ?? 1.5) + 1);
        if (!stands || (last && distance(last, spot) > POSTS.most)) done();
        if (stands) posts.push(spot);
      }
      done();
    }
  }
  return nets;
}

export interface Fan extends Point {
  face: number;
  /** 0 to 1, different for everyone. */
  luck: number;
}
/** Meters between two groups along the course, how long one is, and how far before and after the finish everybody stands. A room behind the finish has people up to its end. */
const GROUPS = { every: 210, long: 16, before: 46, after: 14 };

/** People behind the nets: small groups on the way, and many at the finish. */
export function fansFor(slope: Raced, slopes: readonly Raced[], course: Pick<Course, 'start' | 'finish' | 'runout'>, things: readonly InTheWay[] = []): Fan[] {
  const random = seeded(slope.id * 7 + 41);
  const fans: Fan[] = [];
  const stand = (from: number, to: number, side: number, apart: number, rows: number) => {
    for (let row = 0; row < rows; row++) {
      for (let at = from + random() * apart; at < to; at += apart * (0.6 + random() * 0.8)) {
        const rowsOfNets = bends(slope, at) ? ROWS.bend : ROWS.usual;
        const spot = beside(slope, at, side * (first(slope, at, side) + rowsOfNets * ROW + 0.2 + row * 1.1 + random() * 0.5));
        const luck = random();
        const { p } = frame(slope, at);
        if (at < 5 || at > slope.length - 2 || !standsClear(slope, slopes, spot, at, slope.id) || things.some(t => distance(t, spot) < (t.r ?? 1.5) + 1) || fans.some(f => distance(f, spot) < 0.75)) continue;
        // Up the course, where the racers come from.
        const up = along(slope.path, Math.max(0, at - 9));
        fans.push({ ...spot, face: Math.atan2((up.x + p.x) / 2 - spot.x, (up.z + p.z) / 2 - spot.z), luck });
      }
    }
  };
  for (const side of [-1, 1]) {
    for (let at = course.start + 90 + (side > 0 ? GROUPS.every / 2 : 0); at < course.finish - GROUPS.before - 40; at += GROUPS.every) stand(at, at + GROUPS.long, side, 1.7, 2);
    stand(course.finish - GROUPS.before, course.runout?.end ?? course.finish + GROUPS.after, side, 1.35, 2);
  }
  return fans;
}
