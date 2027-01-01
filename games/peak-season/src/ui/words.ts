import { boards, CROWD } from '../data/guests';
import { fits } from '../sim/crowding';
import type { Accident, Favor, Pair } from '../sim/patrol';
import type { Lesson } from '../sim/school';
import type { Guest } from '../sim/resort';
import type { Work } from '../sim/land';

/** What the land needs first, in a few words, like "cuts forest, 2 stream crossings". Empty if nothing. */
export function describeWork(work: Work | null): string {
  if (!work) return '';
  const count = (n: number, thing: string) => (n > 0 ? [n === 1 ? `1 ${thing}` : `${n} ${thing}s`] : []);
  return [
    ...(work.forest > 50 ? ['cuts forest'] : []),
    ...(work.scree > 50 ? ['clears loose rock'] : []),
    ...count(work.roads, 'road bridge'),
    ...count(work.streams, 'stream crossing'),
  ].join(', ');
}

/** What a slope feels like to ski. */
export const feel = (condition: number): string =>
  condition > 0.85 ? 'Fresh' : condition > 0.65 ? 'Good' : condition > 0.45 ? 'Full of tracks' : condition > 0.25 ? 'Bumpy' : 'Worn out';

/** How full a slope is, where 1 is full. */
export const crowd = (full: number): string => (full > 1 ? 'too crowded' : full > 0.75 ? 'nearly full' : full > 0.5 ? 'busy' : 'plenty of room');

/** People a slope has room for, in round numbers. */
export const roomOn = (slope: Parameters<typeof fits>[0]): number => Math.round((fits(slope) * CROWD.each) / 10) * 10;

/** What shape a lift is in, from how old it has become. */
export const shape = (age: number): string => (age < 0.25 ? 'like new' : age < 0.5 ? 'good' : age < 0.75 ? 'worn' : 'needs service');

/** What a guest does now. */
export function doing(guest: Guest): string {
  const { doing: what, bus, edge, exit } = guest;
  if (bus) return 'on the ski bus';
  if (guest.hurt) return { waiting: 'hurt, waiting for ski patrol', helped: 'hurt, ski patrol is there', sled: 'on the sled of ski patrol' }[guest.hurt];
  if (guest.stopped) return { ski: 'without a ski, it slid away', binding: 'stuck with a broken binding', tired: 'taking a break, very tired', way: 'looking for the way', fast: 'talking to ski patrol', pole: 'skiing' }[guest.stopped];
  const use = edge?.kind === 'ski' ? edge.slope.use : undefined;
  if (what === 'skiing' && guest.fallen) return 'getting up after a fall';
  if (what === 'touring') return 'walking up on skis';
  if (what === 'skiing' && boards(guest) && (use === 'ski' || use === 'powder')) return use === 'powder' ? 'snowboarding off the slopes' : 'snowboarding';
  if (what === 'skiing' && use === 'trail') return 'cross-country skiing';
  if (what === 'skiing') return use === 'sledge' ? 'sledging' : use === 'powder' ? 'skiing off the slopes' : use === 'park' ? 'in the snow park' : 'skiing';
  if (what === 'riding') return 'on the lift';
  if (what === 'queuing') return 'waiting for the lift';
  return exit ? 'on the way home' : what;
}

/** What a pair of ski patrol does now. */
export function onPatrol({ doing, rest }: Pair, call: Accident | undefined, favor?: Favor): string {
  if (call) return { waiting: 'on the way to an accident', helped: 'helping somebody', sled: 'bringing somebody down' }[call.state];
  if (favor) return favor.along ? 'skiing down with somebody tired' : { ski: 'bringing back a lost ski', binding: 'fixing a binding', tired: 'cheering up somebody tired', way: 'showing somebody the way', fast: 'talking to a fast skier', pole: 'putting up a loose marker' }[favor.kind];
  if (rest > 0) return 'looking around';
  return { in: 'inside', walking: 'on the way to the next lift or slope', riding: 'on the lift', skiing: 'on patrol', helping: 'helping somebody' }[doing];
}

/** What a class of the ski school does now. */
export function inClass({ legs, stop }: Lesson): string {
  const leg = legs[legs.length - 1];
  if (!leg) return 'inside';
  if (leg.kind === 'walk') return leg.home ? 'on the way back to the school' : 'on the way to the next lift or slope';
  if (leg.kind !== 'ski') return 'on the lift';
  return stop && stop.left > 0 && stop.left < stop.seconds ? 'listening to the instructor' : 'skiing behind the instructor';
}

/** A share in words, like +20% or −15%. */
export const percent = (by: number): string => `${by < 0 ? '−' : '+'}${Math.round(Math.abs(by) * 100)}%`;

/** How good the place of a building is. */
export const spotName = (by: number): string => (by >= 0.3 ? 'Great spot' : by > 0.001 ? 'Good spot' : by < -0.001 ? 'Bad spot' : 'Ordinary spot');

const QUIET = [221, 208, 246];
const BUSY = [76, 29, 149];
/** From pale to dark violet, a color no slope has. `part` goes from 0 to 1. */
export const busyColor = (part: number): string => `rgb(${QUIET.map((from, i) => Math.round(from + (BUSY[i] - from) * part)).join(', ')})`;
