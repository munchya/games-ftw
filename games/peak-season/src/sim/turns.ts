import { type Course, spotOn } from './race';

/** A turn on the way down. */
export interface Turn {
  /** Meters along the way where most of it begins and ends. */
  from: number;
  to: number;
  /** How far it turns, in radians. Positive is to the right. */
  angle: number;
}

/** Less than this doesn't feel like a turn, and that much the other way doesn't end one. */
const LEAST = 0.2;
const WOBBLE = 0.05;
/** Meters straight on after which the same direction is a new turn. */
const STRAIGHT = 60;

/** All turns of the line through a course, or down the middle of a slope, in order. `step` is how closely it is looked at, in meters. */
export function turnsOf({ path, line, start, finish }: Pick<Course, 'path' | 'line' | 'start' | 'finish'>, step: number): Turn[] {
  const count = Math.max(2, Math.floor((finish - start) / step));
  const spots = Array.from({ length: count + 1 }, (_, i) => spotOn(path, start + i * step, line(start + i * step)));
  const ways = spots.slice(1).map((p, i) => Math.atan2(p.x - spots[i].x, p.z - spots[i].z));
  const turns: Turn[] = [];
  /** How far it turns at each place since the beginning of this turn. */
  let bends: { at: number; by: number }[] = [];
  const sum = (all: typeof bends) => all.reduce((s, b) => s + b.by, 0);
  const close = () => {
    const angle = sum(bends);
    if (Math.abs(angle) >= LEAST) {
      const after = (part: number) => {
        let so = 0;
        return bends.find(b => (so += b.by / angle) >= part)?.at ?? bends[bends.length - 1].at;
      };
      turns.push({ from: after(0.15), to: after(0.85), angle });
    }
    bends = [];
  };
  /** Turning the other way, which may be only a wobble. */
  let other: typeof bends = [];
  for (let i = 1; i < ways.length; i++) {
    const d = ways[i - 1] - ways[i];
    const by = Math.atan2(Math.sin(d), Math.cos(d));
    const at = start + i * step;
    if (Math.abs(by) < step * 0.0006) {
      if (bends.length && at - bends[bends.length - 1].at > STRAIGHT) {
        close();
        other = [];
      }
      continue;
    }
    if (!bends.length || Math.sign(by) === Math.sign(sum(bends))) {
      bends.push(...other, { at, by });
      other = [];
      continue;
    }
    other.push({ at, by });
    if (Math.abs(sum(other)) > WOBBLE) {
      const next = other;
      other = [];
      close();
      bends = next;
    }
  }
  close();
  return turns;
}

/** The next turns for someone so many meters along the way, beginning with the one they are in. */
export const nextTurns = (turns: readonly Turn[], at: number, many: number): Turn[] => {
  const first = turns.findIndex(t => t.to > at);
  return first < 0 ? [] : turns.slice(first, first + many);
};
