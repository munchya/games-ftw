import { CROWD } from '../data/guests';
import { LIFTS } from '../data/lifts';
import { SCHOOL, TALKS } from '../data/school';
import { NIGHT } from '../data/weather';
import type { Edge, Lift, Slope } from './network';
import type { Spot } from './patrol';
import { type LiftState, type Resort } from './resort';
import { along } from './slope';
import { distance, type Point } from './terrain';

/** A part of their way. `from` is how far the class had come when it began. */
export type Leg = { from: number; length: number } & (
  | { kind: 'walk'; way: Point[]; home: boolean }
  | { kind: 'ride' | 'down'; lift: Lift; to: number }
  | { kind: 'ski'; slope: Slope; start: number; to: number }
);
/** Where the instructor explains something: with everybody at the edge of a slope. */
export interface Stop {
  slope: number;
  at: number;
  side: number;
  /** Seconds of it in all, and how many are left. */
  seconds: number;
  left: number;
  /** How much others make room for them, 0 to 1. */
  much: number;
}
/** An instructor and whoever learns from them, one behind the other. */
export interface Lesson {
  id: number;
  /** The building they come from. */
  school: number;
  kids: boolean;
  pupils: number;
  /** Counts classes, because each one has other pupils. */
  round: number;
  /** Seconds until they come out. They are inside while `legs` is empty. */
  wait: number;
  /** Meters the first one has come in all. Everyone else is a few meters behind, on exactly the same way. */
  covered: number;
  legs: Leg[];
  /** Where they are walking to. */
  ahead: Edge | null;
  /** Slopes they have skied. */
  runs: number;
  speed: number;
  /** The next or current stop, and the one before it. */
  stop: Stop | null;
  last: Stop | null;
  /** What the instructor said last. */
  says: string;
}

/** Where somebody is who has come this far on the way of a class. Null if they are inside. */
export function placeOf({ legs }: Pick<Lesson, 'legs'>, covered: number): { leg: Leg; done: number } | null {
  if (legs.length === 0 || covered < legs[0].from) return null;
  let leg = legs[0];
  for (const l of legs) if (l.from <= covered) leg = l;
  const done = Math.min(leg.length, covered - leg.from);
  return leg.kind === 'walk' && leg.home && done >= lengthOf(leg.way) ? null : { leg, done };
}
const lengthOf = (way: Point[]): number => way.reduce((sum, p, i) => (i ? sum + distance(way[i - 1], p) : 0), 0);
/** The point `meters` along a way on foot. */
export function onWay(way: Point[], meters: number): Point {
  for (let i = 1; i < way.length; i++) {
    const long = distance(way[i - 1], way[i]);
    if (meters <= long && long > 0) return { x: way[i - 1].x + ((way[i].x - way[i - 1].x) * meters) / long, z: way[i - 1].z + ((way[i].z - way[i - 1].z) * meters) / long };
    meters -= long;
  }
  return way[way.length - 1];
}
/** The same for any part of their way, in the middle of a slope or lift. */
export function pointOf(leg: Leg, done: number): Point {
  if (leg.kind === 'walk') return onWay(leg.way, done);
  if (leg.kind === 'ski') return along(leg.slope.path, leg.start + done);
  const { bottom, top } = leg.lift;
  const f = (leg.kind === 'ride' ? done : leg.length - done) / leg.length;
  return { x: bottom.x + (top.x - bottom.x) * f, z: bottom.z + (top.z - bottom.z) * f };
}

/** Classes of the ski schools. They have people of their own, so no guest goes missing anywhere. */
export class School {
  readonly lessons: Lesson[] = [];
  private nextId = 1;

  /** `random` is their own dice, so nothing else changes. */
  constructor(private readonly resort: Resort, private readonly random: () => number) {}

  /** Classes of one school, or of all of them. */
  of(school: number): Lesson[] {
    return this.lessons.filter(l => l.school === school);
  }
  /** Whether there is a way up and an easy slope down. */
  get hasSlope(): boolean {
    return this.weigh(this.resort.network.village).some(o => o.weight > 0);
  }
  /** Where others have to ski around a class. */
  spotsOn(slope: number): Spot[] {
    const spots: Spot[] = [];
    for (const { stop, last, kids } of this.lessons) {
      for (const s of [stop, last]) {
        if (!s || s.slope !== slope || s.much <= 0) continue;
        // A whole row of kids is longer than one person.
        for (const up of kids ? [0, 26] : [4]) spots.push({ at: s.at - up, side: s.side, edge: true, much: s.much });
      }
    }
    return spots;
  }

  /** Lifts somebody of a class is on. */
  get lifts(): number[] {
    return this.lessons.flatMap(({ legs, covered }) => legs.flatMap(l => ((l.kind === 'ride' || l.kind === 'down') && l.from + l.length > covered - SCHOOL.tail ? [l.lift.id] : [])));
  }

  step(seconds: number): void {
    this.enroll();
    for (const lesson of this.lessons) this.move(lesson, seconds);
  }

  private between([least, most]: readonly [number, number]): number {
    return least + this.random() * (most - least);
  }

  /** Every school that is open has its classes. */
  private enroll(): void {
    const { buildings, business } = this.resort;
    const open = buildings.filter(b => b.type === 'school' && (b.opens ?? 0) <= business.weeks);
    for (let i = this.lessons.length - 1; i >= 0; i--) if (!buildings.some(b => b.id === this.lessons[i].school)) this.lessons.splice(i, 1);
    for (const { id } of open) {
      if (this.lessons.some(l => l.school === id)) continue;
      for (let i = 0; i < SCHOOL.alone + SCHOOL.groups; i++) {
        // Kids come first, and then they take turns.
        const kids = i % 2 === 0 ? i / 2 < SCHOOL.groups : (i - 1) / 2 >= SCHOOL.alone;
        this.lessons.push({ id: this.nextId++, school: id, kids, pupils: kids ? SCHOOL.kids[0] : 1, round: 0, wait: 1 + i * SCHOOL.apart, covered: 0, legs: [], ahead: null, runs: 0, speed: 0, stop: null, last: null, says: '' });
      }
    }
  }

  private doorOf(lesson: Lesson): Point {
    return this.resort.buildings.find(b => b.id === lesson.school)?.at ?? this.resort.village;
  }

  private move(lesson: Lesson, seconds: number): void {
    const { resort } = this;
    const { closing } = resort;
    const { stop, last } = lesson;
    if (last) {
      last.much = Math.max(0, last.much - seconds / 1.5);
      if (last.much === 0 && !this.covers(lesson, last)) lesson.last = null;
    }
    const leg = lesson.legs[lesson.legs.length - 1];
    if (!leg) {
      lesson.wait -= seconds;
      if (lesson.wait > 0 || closing) return;
      const first = this.choose(resort.network.village);
      if (!first) {
        lesson.wait = 3;
        return;
      }
      const [few, many] = SCHOOL.kids;
      Object.assign(lesson, { round: lesson.round + 1, runs: 0, speed: 0, pupils: lesson.kids ? few + Math.floor(this.random() * (many - few + 1)) : 1 });
      return this.take(lesson, first, this.doorOf(lesson));
    }
    const real = seconds * CROWD.timeScale;
    const end = leg.from + leg.length;
    // Nobody leaves the others behind on a chair that doesn't move.
    if (lesson.legs.some(l => (l.kind === 'ride' || l.kind === 'down') && (l.lift as LiftState).broken != null && l.from <= lesson.covered && l.from + l.length > lesson.covered - SCHOOL.tail / 2)) return;
    if (leg.kind === 'walk') lesson.covered += SCHOOL.walk * real * (closing ? 2 : 1);
    else if (leg.kind !== 'ski') lesson.covered += LIFTS[leg.lift.type].speed * real * (closing ? NIGHT.hurry.lift : 1);
    else {
      const at = leg.start + lesson.covered - leg.from;
      const ahead = stop && stop.left > 0 ? stop.at - at : Infinity;
      if (stop && ahead < 110) stop.much = Math.min(1, stop.much + seconds / 1.5);
      if (stop && ahead <= 0.05) {
        lesson.speed = 0;
        stop.left = closing ? 0 : Math.max(0, stop.left - seconds);
        if (stop.left > 0) return;
        lesson.last = stop;
        lesson.stop = this.plan(lesson, leg, at);
      }
      const wanted = SCHOOL.speed[lesson.kids ? 'kids' : 'alone'] * (closing ? SCHOOL.hurry : 1);
      const most = Math.min(wanted, 0.8 + Math.max(0, ahead) * 0.16);
      lesson.speed = Math.max(0.6, lesson.speed + Math.min(1.5 * real, Math.max(-4 * real, most - lesson.speed)));
      lesson.covered = Math.min(lesson.covered + lesson.speed * real, ahead > 0 && ahead < Infinity ? lesson.covered + ahead : Infinity);
    }
    if (lesson.covered < end) return;
    lesson.covered = end;
    this.arrive(lesson, leg);
  }

  /** Whether anybody is still close to where they stopped. */
  private covers({ legs, covered }: Lesson, { slope, at }: Stop): boolean {
    return legs.some(l => l.kind === 'ski' && l.slope.id === slope && covered - (l.from + at - l.start) < 250);
  }

  private arrive(lesson: Lesson, leg: Leg): void {
    const { resort } = this;
    const at = pointOf(leg, leg.length);
    if (leg.kind === 'walk') {
      if (leg.home) {
        Object.assign(lesson, { legs: [], stop: null, last: null, wait: this.between(SCHOOL.pause) });
      } else if (lesson.ahead) {
        const next = lesson.ahead;
        lesson.ahead = null;
        this.begin(lesson, next);
      }
      return;
    }
    if (leg.kind === 'ski' && leg.slope.length > 150) lesson.runs++;
    const { village } = resort.network;
    const done = resort.closing || lesson.runs >= SCHOOL.runs;
    if (leg.to === village && done) return this.goHome(lesson, at);
    const next = done ? resort.open.beginner.home[leg.to] : (this.choose(leg.to) ?? resort.open.beginner.home[leg.to]);
    if (!next) return this.goHome(lesson, at);
    this.take(lesson, next, at);
  }

  private goHome(lesson: Lesson, from: Point): void {
    const way = this.resort.walks.route(from, this.doorOf(lesson));
    this.add(lesson, { kind: 'walk', way, home: true, from: lesson.covered, length: lengthOf(way) + SCHOOL.tail });
  }

  /** To where it starts, and then on it. */
  private take(lesson: Lesson, edge: Edge, from: Point): void {
    const to = edge.kind === 'ski' ? along(edge.slope.path, edge.start) : edge.kind === 'ride' ? edge.lift.bottom : edge.lift.top;
    if (distance(from, to) < 1) return this.begin(lesson, edge);
    const way = this.resort.walks.route(from, to);
    lesson.ahead = edge;
    this.add(lesson, { kind: 'walk', way, home: false, from: lesson.covered, length: lengthOf(way) });
  }

  private begin(lesson: Lesson, edge: Edge): void {
    const from = lesson.covered;
    if (edge.kind !== 'ski') return this.add(lesson, { kind: edge.kind, lift: edge.lift, to: edge.to, from, length: edge.lift.length });
    const leg = { kind: 'ski' as const, slope: edge.slope, start: edge.start, to: edge.to, from, length: edge.end - edge.start };
    this.add(lesson, leg);
    lesson.speed = 1.5;
    if (lesson.stop) lesson.last = lesson.stop;
    lesson.stop = this.plan(lesson, leg, edge.start);
  }

  private add(lesson: Lesson, leg: Leg): void {
    lesson.legs.push(leg);
    while (lesson.legs.length > 1 && lesson.legs[1].from < lesson.covered - 300) lesson.legs.shift();
  }

  /** The next stop on a slope, or null if there is no good place for it. */
  private plan({ id, kids }: Lesson, { slope, start, length }: Leg & { kind: 'ski' }, from: number): Stop | null {
    const { resort } = this;
    const at = Math.max(from, start) + SCHOOL.every * (0.6 + this.random() * 0.8);
    const first = this.random() < 0.5 ? -1 : 1;
    const seconds = this.between(SCHOOL.talk);
    if (resort.closing || at < start + SCHOOL.ends || at > start + length - SCHOOL.ends) return null;
    if (resort.patrol.racing === slope.id || resort.patrol.spotsOn(slope.id).some(s => Math.abs(s.at - at) < SCHOOL.clear)) return null;
    const taken = this.lessons.flatMap(l => (l.id !== id && l.stop?.slope === slope.id && Math.abs(l.stop.at - at) < SCHOOL.clear ? [l.stop.side] : []));
    const side = [first, -first].find(s => !taken.includes(s));
    if (side === undefined) return null;
    const says: readonly string[] = TALKS[kids ? 'kids' : 'alone'];
    const lesson = this.lessons.find(l => l.id === id)!;
    lesson.says = says[(says.indexOf(lesson.says) + 1 + Math.floor(this.random() * (says.length - 1))) % says.length];
    return { slope: slope.id, at, side, seconds, left: seconds, much: 0 };
  }

  /** Every way on from here, and how good it is for a class: easy slopes, and lifts that lead to one. */
  private weigh(place: number): { edge: Edge; weight: number }[] {
    const { resort } = this;
    const from = (p: number) => resort.open.beginner.from[p] ?? [];
    const easy = (e: Edge): number => {
      if (e.kind !== 'ski' || (e.slope.use ?? 'ski') !== 'ski' || resort.patrol.racing === e.slope.id) return 0;
      const others = this.lessons.filter(l => { const leg = l.legs[l.legs.length - 1]; return leg?.kind === 'ski' && leg.slope.id === e.slope.id; }).length;
      return SCHOOL.likes[e.slope.color] / (1 + others * 2);
    };
    const works = (e: Edge) => e.kind === 'ride' && (e.lift as LiftState).broken == null;
    return from(place).map(edge => {
      if (edge.kind === 'ski') return { edge, weight: easy(edge) };
      if (!works(edge)) return { edge, weight: 0 };
      // From the top there may be another lift to the easy slope.
      return { edge, weight: Math.max(0, ...from(edge.to).map(n => (n.kind === 'ski' ? easy(n) : works(n) ? 0.2 * Math.max(0, ...from(n.to).map(easy)) : 0))) };
    });
  }

  private choose(place: number): Edge | null {
    const options = this.weigh(place);
    const sum = options.reduce((all, o) => all + o.weight, 0);
    if (sum === 0) return null;
    let left = this.random() * sum;
    return options.find(o => (left -= o.weight) < 0)?.edge ?? null;
  }

  /** The player races on this slope, so classes there ski on and stop somewhere else. */
  race(slope: number | null): void {
    for (const lesson of this.lessons) if (lesson.stop?.slope === slope) lesson.stop = null;
  }

  /** Something was built or removed: whoever can goes on, and the others start again at the school. */
  reconnect(): void {
    const { edges } = this.resort.network;
    for (const lesson of this.lessons) {
      const leg = lesson.legs[lesson.legs.length - 1];
      if (!leg) continue;
      const done = lesson.covered - leg.from;
      const same = (kind: Edge['kind'], id: number, at: number) => edges.find(e => (e.kind === 'ski' ? kind === 'ski' && e.slope.id === id && at >= e.start && at <= e.end : e.kind === kind && e.lift.id === id));
      const { ahead } = lesson;
      const wanted = leg.kind === 'walk' ? ahead : null;
      const edge = leg.kind === 'walk' ? wanted && same(wanted.kind, wanted.kind === 'ski' ? wanted.slope.id : wanted.lift.id, wanted.kind === 'ski' ? wanted.start : 0) : same(leg.kind, leg.kind === 'ski' ? leg.slope.id : leg.lift.id, leg.kind === 'ski' ? leg.start + done : 0);
      const gone = lesson.legs.some(l => (l.kind === 'ski' ? !this.resort.slopes.some(s => s.id === l.slope.id) : l.kind !== 'walk' && !this.resort.lifts.some(o => o.id === l.lift.id)));
      if (gone || (!edge && !(leg.kind === 'walk' && leg.home))) {
        this.inside(lesson, this.between(SCHOOL.pause));
        continue;
      }
      if (leg.kind === 'walk') lesson.ahead = edge ?? null;
      else if (edge) {
        leg.to = edge.to;
        if (leg.kind === 'ski' && edge.kind === 'ski') {
          leg.length = edge.end - leg.start;
          if (lesson.stop && lesson.stop.at > edge.end - SCHOOL.ends / 2) lesson.stop = null;
        }
      }
    }
  }

  private inside(lesson: Lesson, wait: number): void {
    Object.assign(lesson, { legs: [], ahead: null, stop: null, last: null, speed: 0, wait });
  }

  /** The night begins, and nobody is out any more. */
  goIn(): void {
    this.lessons.forEach((lesson, i) => this.inside(lesson, 1 + (i % (SCHOOL.alone + SCHOOL.groups)) * SCHOOL.apart));
  }
}
