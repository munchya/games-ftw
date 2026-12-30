import type { GuestKind } from './guests';
import type { SlopeColor } from './slopes';

/** Cross-country trails: loops from the village. */
export const TRAIL = {
  /** Meters across: two pairs of tracks and room to skate between them. */
  width: 8,
  /** Meters from the middle to the tracks on each side. */
  tracks: 2.9,
  /** Shortest and longest, in meters. */
  least: 800,
  most: 6000,
  /** Steepness counts over this many meters, and may be this much at most. */
  sustained: 60,
  steepest: 0.18,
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
  power: { stride: 2.95, pole: 2.8 },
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
  /** Bends tighter than this many meters are skied in the middle, from this many meters before them: tracks end there. */
  tight: { radius: 14, before: 18, after: 5 },
  /** To pass someone, skiers change lanes when there is somebody this many meters ahead, and go back when they are this far behind. */
  pass: { ahead: 15, behind: 3, room: 1.7, speed: 2.4 },
  /** Meters around where they were in which they look for where they are on the trail. */
  near: 40,
  /** Long, light and narrow skis without edges, which hold when pushed down. */
  skis: { turn: 1.5, drag: 1.3, edging: 0.7, carves: false, own: true, gravity: 9.81 },
};
