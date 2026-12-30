import type { GuestKind } from './guests';
import type { SlopeColor } from './slopes';

/** Cross-country trails: loops from the village. */
export const TRAIL = {
  /** Meters across: five pairs of tracks side by side. */
  width: 8,
  /** Meters from the middle to the outer tracks on each side, where people ski. They pass each other in the middle ones. */
  tracks: 2.9,
  /** Meters from one pair of tracks to the next, and from the middle of a pair to each ski. */
  pairs: 1.45,
  ski: 0.153,
  /** Shortest and longest, in meters. */
  least: 800,
  most: 6000,
  /** Steepness counts over this many meters, and may be this much at most. */
  sustained: 60,
  steepest: 0.18,
  /** Meters before and after a corner over which it is rounded. */
  round: 7,
  /** A click this close to the start closes the loop. */
  closes: 60,
  /** Bridges and pipes for something this narrow cost this part of what a slope pays. */
  crossing: 0.3,
  /** Two parts may be next to each other, or on a slope, for this many meters: plenty to cross it. */
  touch: 60,
  /** Parts of the same trail only count as two when they are this far apart along it. */
  apart: 90,
  /** Meters it keeps from the middle of the village square, where people stand around the tree. */
  square: 45,
  /** Meters between its edge and the walls of houses. */
  houses: 1,
  /** Meters between its edge and the forest. */
  trees: 7,
  /** Meters between its edge and the middle of a lift station. */
  station: 22,
  /** Places to park at each trail, only for those who come to ski it. */
  parking: 8,
  /** Meters each skier needs to feel free. */
  room: 45,
  costPerMeter: 55,
  /** How fast skiers wear it out, compared with a slope. */
  wear: 0.5,
};

/** Easiest first: how steep each may be, and how many meters it may climb per kilometer. */
export const TRAIL_GRADES = {
  blue: { name: 'Easy', steepest: 0.06, climb: 25 },
  red: { name: 'Medium', steepest: 0.1, climb: 45 },
  black: { name: 'Hard', steepest: 0.18, climb: Infinity },
};
export type TrailColor = keyof typeof TRAIL_GRADES;

/** Guests who come for the trails. */
export const NORDIC = {
  /** They pay this part of a ski pass, because they need no lift. */
  pass: 0.4,
  /** Fewest and most laps in a day. */
  laps: [1, 3] as [number, number],
  /** Meters per second on the flat. */
  speed: { beginner: 3.2, regular: 4.4, expert: 5.8 } satisfies Record<GuestKind, number>,
  /** How much faster they get for each meter that a meter of trail drops, and the least and most that can change. */
  hill: 7,
  slowest: 0.4,
  fastest: 2.2,
  /** How much they enjoy each kind of trail, 0 to 1. */
  likes: {
    beginner: { blue: 1, red: 0.6, black: 0.25 },
    regular: { blue: 0.7, red: 1, black: 0.8 },
    expert: { blue: 0.45, red: 0.9, black: 1 },
  } satisfies Record<GuestKind, Partial<Record<SlopeColor, number>>>,
};

/** Skiing a trail yourself: one leg after the other, or both poles at once. */
export const STRIDE = {
  /** Seconds from one stroke to the next, and how much earlier or later still is in rhythm. */
  beat: 0.55,
  window: 0.14,
  /** Two sides pressed within so many seconds are meant to be one stroke: no two fingers land at the same moment. */
  together: 0.08,
  /** After this many beats either leg may go on. */
  pause: 3,
  /** Seconds between two pushes with both poles. */
  poling: 0.8,
  /** Seconds in which a stroke gives its speed. */
  drive: 0.26,
  /** Meters per second that a stroke gives, times the speed it is made at: legs work as hard uphill as on the flat. Slower than `least` it gives no more. */
  power: { stride: 2.75, pole: 2.8 },
  least: 1.1,
  /** Which part of that is left when it comes too early, and with no energy. Below `tired` it gets less and less. */
  early: 1 / 3,
  empty: 0.75,
  tired: 0.25,
  /** Energy for one stroke on the flat, how much more it takes for each meter that a meter of trail climbs, and for one that comes too early. */
  cost: { stride: 0.0032, pole: 0.0075, climb: 10, early: 2 },
  /** Energy that comes back each second: always, and on top of that when nobody pushes, or in a tuck. */
  rest: { always: 0.0045, glide: 0.012, tuck: 0.019 },
  /** Meters per second from which pushing makes no sense downhill, so the skier tucks, and below which they get up again. */
  tuck: { from: 9, until: 7.5 },
  /** Looks this many meters ahead, and this many more for each meter per second. */
  ahead: { near: 3, more: 0.35 },
  /** Bends sharper than `from` radians within `look` meters are taken at `speed` divided by how sharp they are, and it takes `slowing` meters per second squared to get there. */
  bend: { look: 12, from: 0.9, speed: 9, slowing: 5 },
  /** Bends tighter than this many meters are skied in the middle, from this many meters before them: the inner tracks have no room to turn there. */
  tight: { radius: 7, before: 18, after: 5 },
  /** To pass someone, skiers change lanes when there is somebody this many meters ahead, and go back when they are this far behind. Others count as slower by this many meters per second, or when they are this close. A lane is kept for some seconds. */
  pass: { ahead: 15, behind: 3, room: 1.7, speed: 2.4, slower: 0.3, close: 2.2, keep: 1.5 },
  /** Tracks hold skis that are at most `reach` meters beside them: how quickly they pull them in, at how many meters per second at most, and how quickly they turn them along. */
  hold: { reach: 1.2, pull: 18, most: 4, turn: 14 },
  /** Good strokes in a row bring the skier into flow, 0 to 1: how much each adds, what a mistimed one takes, how much goes each second without strokes, and how much stronger strokes are in full flow. */
  flow: { gain: 0.08, slip: 0.5, fade: 0.12, power: 0.1 },
  /** Uphill steps are shorter and quicker: by this part, on a climb this steep. `follow` is how quickly the rhythm changes, each second. */
  hill: { quick: 0.25, steep: 0.1, follow: 1.5 },
  /** Out of the wind behind someone in the same tracks, from and until so many meters behind them: which part of the drag and of the energy for strokes it saves, and how quickly it comes and goes, each second. */
  draft: { from: 1, until: 9, aside: 0.8, drag: 0.4, cost: 0.35, comes: 1.2, goes: 0.4 },
  /** Running into someone: from how many meters, from how many meters per second more than they have, and which part of their speed is left. Closer than `near`, skiers ease off by so much each second, so they can stay behind without touching. */
  bump: { ahead: 1.9, aside: 0.9, beside: 2.4, hard: 1.2, keeps: 0.85, least: 0.8, near: 3.6, ease: 1.4 },
  /** A sprint: how long it lasts, the energy it needs and takes at once, how much stronger and more tiring strokes are, and how much quicker. */
  sprint: { seconds: 4, needs: 0.2, takes: 0.03, power: 1.75, cost: 3.2, quick: 0.12 },
  /**
   * Stepping around bends that turn more than `from` radians over 12 meters, for whoever is faster than `least`: seconds and meters before one from which it counts,
   * seconds until the next step, how long one holds and how strong it is, and how much faster it lets them through. Without steps, whoever has more
   * than `slides` for speed times bend slides outward, at so many meters per second.
   */
  step: { from: 0.5, least: 5, soon: 0.5, near: 4, again: 0.26, holds: 0.75, power: 0.7, faster: 1.6, slides: 5, wide: 1.5, most: 3.3 },
  /** Meters around where they were in which they look for where they are on the trail. */
  near: 40,
  /** Long, light and narrow skis without edges, which hold when pushed down. */
  skis: { turn: 1.5, drag: 1.3, edging: 0.7, carves: false, own: true, gravity: 9.81 },
};
