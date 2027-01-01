import { ACCIDENT, CLOSURE, FAVOR, type FavorKind, FAVORS, PATROL } from '../data/patrol';
import { boards, CROWD, GUESTS, MOOD } from '../data/guests';
import { LIFTS } from '../data/lifts';
import { NIGHT } from '../data/weather';
import { fullness } from './crowding';
import type { Edge } from './network';
import type { Guest, LiftState, Resort, SlopeState } from './resort';
import { along } from './slope';
import { distance, type Point } from './terrain';

type Ski = Extract<Edge, { kind: 'ski' }>;

/** Somebody is hurt and can't ski on. */
export interface Accident {
  guest: number;
  slope: number;
  /** Meters from the top of the slope. */
  at: number;
  /** On which side of the slope they lie: 1 or -1. */
  side: number;
  /** Seconds until help was there, or so far. */
  waited: number;
  /** Seconds of help so far. */
  helped: number;
  state: 'waiting' | 'helped' | 'sled';
  /** The pair on the way or there. */
  pair: number | null;
}

/** Somebody at the edge of a slope who could use a hand, or a marker that has come loose. */
export interface Favor extends Spot {
  kind: FavorKind;
  guest: number | null;
  slope: number;
  waited: number;
  helped: number;
  /** The pair that has stopped for it. */
  pair: number | null;
  /** They ski down together. */
  along: boolean;
}

/** Two patrollers, who go everywhere together. */
export interface Pair {
  id: number;
  /** In their station or the village while `in`. */
  doing: 'in' | 'walking' | 'riding' | 'skiing' | 'helping';
  at: Point;
  edge: Edge | null;
  place: number;
  /** Meters covered on the current lift or slope. */
  done: number;
  speed: number;
  /** Seconds they still look around. */
  rest: number;
  /** Meters down the slope at which they stop next. */
  stop: number;
  /** In a car through the village. */
  car: boolean;
  /** The way on foot, and the next point of it. */
  way: Point[] | null;
  next: number;
  /** When they were last on each slope, by its id. */
  seen: Map<number, number>;
  /** Where they last stopped for somebody. */
  left: Left | null;
}

/** Where a slope is closed on one side. */
export type Closure = Pick<Accident, 'at' | 'side'>;
/** The same for anything on a slope; at the `edge` it is hardly in the way. */
export type Spot = Closure & { edge?: boolean; /** How much others are out of its way, 0 to 1. All of it if missing. */ much?: number };
/** A spot on a slope from which somebody skied on. */
export type Left = Spot & { slope: number };

const smooth = (v: number): number => {
  const f = Math.min(1, Math.max(0, v));
  return f * f * (3 - 2 * f);
};
/** How far from the middle of a slope such a spot is. */
export const asideOf = ({ side, edge }: Spot, width: number): number => side * (edge ? width / 2 - FAVOR.edge : width / 4);
/** How much skiers have to be out of the way `past` meters after an accident, 0 to 1. */
const near = (past: number): number => smooth((past + CLOSURE.before) / (CLOSURE.before - CLOSURE.above - 2)) * (1 - smooth((past - CLOSURE.below) / (CLOSURE.after - CLOSURE.below)));

/** Where someone skis who wanted to be `side` meters from the middle: everybody squeezes past on the open side, in the same order. */
export function keepClear(closures: readonly Spot[], at: number, side: number, width: number): number {
  for (const c of closures) {
    const much = near(at - c.at) * (c.much ?? 1);
    if (much === 0) continue;
    const half = Math.max(width / 2, Math.abs(side));
    // Seen so that the closed side is the positive one.
    const own = side * c.side;
    const open = Math.abs(asideOf(c, width)) - (c.edge ? FAVOR.room : CLOSURE.room);
    side += (-half + ((own + half) * (open + half)) / (2 * half) - own) * c.side * much;
  }
  return side;
}

const NONE: readonly Closure[] = [];

/** Ski patrol: pairs who ski all day, and help wherever somebody gets hurt. */
export class Patrol {
  readonly pairs: Pair[] = [];
  readonly accidents: Accident[] = [];
  readonly favors: Favor[] = [];
  /** Markers that were put up again. */
  readonly poles: Left[] = [];
  /** Guests who have just skied on from the edge, by their id. */
  readonly gone = new Map<number, Left>();
  /** The slope the player has a race on. */
  racing: number | null = null;
  private told = -Infinity;
  private nextId = 1;

  /** `random` is their own dice, so nothing else changes. */
  constructor(private readonly resort: Resort, private readonly random: () => number, private readonly luck: () => number) {}

  /** Pairs at work today. */
  get size(): number {
    return PATROL.pairs + this.resort.buildings.filter(b => b.type === 'patrol').length * PATROL.perStation;
  }
  get free(): Pair[] {
    return this.pairs.filter(p => !this.callOf(p));
  }
  callOf(pair: Pair): Accident | undefined {
    return this.accidents.find(a => a.pair === pair.id);
  }
  of(guest: number): Accident | undefined {
    return this.accidents.find(a => a.guest === guest);
  }
  /** Where others have to ski around somebody on a slope. */
  closuresOn(slope: number): readonly Closure[] {
    return this.accidents.length === 0 ? NONE : this.accidents.filter(a => a.slope === slope && a.state !== 'sled');
  }

  /** Everything others ski around on a slope, also what closes nothing. */
  spotsOn(slope: number): readonly Spot[] {
    const closures = this.closuresOn(slope);
    return this.favors.length === 0 ? closures : [...closures, ...this.favors.filter(f => f.slope === slope && !f.along)];
  }
  favorOf(pair: Pair): Favor | undefined {
    return this.favors.find(f => f.pair === pair.id);
  }
  favorFor(guest: number): Favor | undefined {
    return this.favors.find(f => f.guest === guest);
  }
  /** What a free pair on its way down will stop for next. */
  nextFavor(pair: Pair): Favor | undefined {
    const { edge } = pair;
    if (edge?.kind !== 'ski' || pair.doing !== 'skiing' || this.resort.closing || this.callOf(pair)) return undefined;
    const from = edge.start + pair.done - 1;
    return this.favors.filter(f => f.pair === null && f.slope === edge.slope.id && f.at >= from && f.at < edge.end).sort((a, b) => a.at - b.at)[0];
  }

  /** Whether someone who skied `meters` more has to stop at the edge because of something small. */
  stops(guest: Guest, slope: SlopeState, at: number, meters: number): boolean {
    const { resort, favors, accidents } = this;
    const luck = this.luck();
    const chance = (meters / 1000) * FAVOR.perKm;
    if (slope.use !== 'ski' || luck >= chance * FAVOR.seen || resort.closing || this.racing === slope.id || favors.length > Math.min(FAVOR.most, this.pairs.length)) return false;
    if (at < ACCIDENT.ends || at > slope.length - ACCIDENT.ends || [...favors, ...accidents].some(o => o.slope === slope.id && Math.abs(o.at - at) < FAVOR.apart)) return false;
    const [least, most] = FAVOR.ahead;
    const seen = this.free.some(p => p.doing === 'skiing' && p.edge?.kind === 'ski' && p.edge.slope.id === slope.id && p.edge.end > at && at - p.edge.start - p.done > least && at - p.edge.start - p.done < most && !this.favorOf(p));
    if (!seen && luck >= chance) return false;
    const kinds: FavorKind[] = ['binding', 'way', ...(boards(guest) ? [] : ['ski' as const]), ...(guest.kind === 'beginner' ? ['tired' as const, 'tired' as const] : []), ...(guest.kind === 'expert' && seen ? ['fast' as const, 'fast' as const] : [])];
    this.ask(guest, slope, at, kinds[Math.floor(this.luck() * kinds.length)]);
    return true;
  }

  /** A guest stops at the edge and needs a hand. */
  ask(guest: Guest, slope: SlopeState, at: number, kind: FavorKind, side = this.luck() < 0.5 ? -1 : 1): void {
    guest.stopped = kind;
    guest.fallen = undefined;
    guest.speed = 0;
    guest.thought = FAVORS[kind].ask;
    this.gone.delete(guest.id);
    this.favors.push({ kind, guest: guest.id, slope: slope.id, at, side, edge: true, waited: 0, helped: 0, pair: null, along: false });
  }

  private attend(favor: Favor, seconds: number): void {
    const guest = this.resort.guests.find(g => g.id === favor.guest);
    const pair = this.pairs.find(p => p.id === favor.pair);
    if (favor.guest !== null && !guest) return this.leaveAt(favor);
    if (!pair) {
      favor.waited += seconds;
      // Whoever sees ski patrol come waits for them.
      const coming = this.pairs.some(p => this.nextFavor(p) === favor);
      if (favor.waited > FAVOR.alone * (coming ? 2 : 1) || this.resort.closing) this.leaveAt(favor);
      return;
    }
    // A real accident goes first.
    if (this.callOf(pair) || this.resort.closing) return this.leaveAt(favor);
    if (favor.along) {
      const { edge, done } = pair;
      if (!guest || edge?.kind !== 'ski' || edge.slope.id !== favor.slope || pair.doing !== 'skiing') return this.leaveAt(favor, true);
      guest.done = Math.max(guest.done, done - PATROL.behind / 2);
      guest.at = along(edge.slope.path, edge.start + guest.done);
      guest.speed = pair.speed;
      if (edge.end - edge.start - done < 50) this.leaveAt(favor, true);
      return;
    }
    favor.helped += seconds;
    if (favor.helped < FAVORS[favor.kind].seconds) return;
    if (favor.kind !== 'tired' || guest?.edge !== pair.edge) return this.leaveAt(favor, true);
    favor.along = true;
    pair.rest = 0;
  }

  /** Everybody skis on. */
  private leaveAt(favor: Favor, helped = false): void {
    const i = this.favors.indexOf(favor);
    if (i >= 0) this.favors.splice(i, 1);
    const { slope, at, side, kind, along: together } = favor;
    const left = { slope, at, side, edge: true };
    const pair = this.pairs.find(p => p.id === favor.pair);
    if (pair) {
      pair.rest = 0;
      if (!together) pair.left = left;
    }
    if (kind === 'pole') {
      this.poles.push(left);
      if (this.poles.length > FAVOR.poles) this.poles.shift();
    }
    const guest = this.resort.guests.find(g => g.id === favor.guest);
    if (!guest) return;
    guest.stopped = undefined;
    if (!together) this.gone.set(guest.id, left);
    if (!helped) guest.thought = 'It’s fine, on we go.';
    else if (kind === 'fast') guest.thought = FAVORS.fast.thanks;
    else {
      guest.mood = Math.min(1, guest.mood + FAVOR.mood);
      this.resort.note(guest, FAVORS[kind].thanks, 1);
    }
  }

  /** Whether someone who skied `meters` more, and is now `at` meters down a slope, got hurt. */
  strikes(guest: Guest, slope: SlopeState, at: number, meters: number): boolean {
    const { resort, accidents } = this;
    // The dice fall every time, so that nothing else depends on who lies where.
    const luck = this.random();
    if (slope.use !== 'ski' || luck >= (meters / 1000) * ACCIDENT.perKm * 6) return false;
    if (resort.closing || resort.business.weeks < ACCIDENT.calmWeeks || accidents.length >= ACCIDENT.most || this.racing === slope.id) return false;
    if (at < ACCIDENT.ends || at > slope.length - ACCIDENT.ends || accidents.some(a => a.slope === slope.id && Math.abs(a.at - at) < ACCIDENT.apart)) return false;
    const colors = Object.keys(GUESTS[guest.kind].likes);
    const risk = 1 + slope.worn * ACCIDENT.worn + Math.min(1.5, fullness(slope)) * ACCIDENT.crowded + (colors[colors.length - 1] === slope.color ? ACCIDENT.hard : 0);
    if (luck >= (meters / 1000) * ACCIDENT.perKm * risk) return false;
    this.hurt(guest, slope, at);
    return true;
  }

  /** Somebody on a slope gets hurt. */
  hurt(guest: Guest, slope: SlopeState, at: number, side = this.random() < 0.5 ? -1 : 1, waited = 0): void {
    guest.hurt = 'waiting';
    guest.fallen = undefined;
    guest.speed = 0;
    guest.thought = 'Ouch, my knee! I can’t get up.';
    this.accidents.push({ guest: guest.id, slope: slope.id, at, side, waited, helped: 0, state: 'waiting', pair: null });
  }

  /** The player races on this slope, so nobody lies there any more. Null is the end of the race. */
  race(slope: number | null): void {
    this.racing = slope;
    for (const f of this.favors.filter(o => o.slope === slope)) this.leaveAt(f);
    for (const a of this.accidents.filter(o => o.slope === slope && o.state !== 'sled')) this.end(a, true);
  }

  step(seconds: number): void {
    const { resort } = this;
    while (this.pairs.length < this.size) {
      const k = this.pairs.length;
      this.pairs.push({ id: this.nextId++, doing: 'in', at: { ...resort.village }, edge: null, place: resort.network.village, done: 0, speed: 0, rest: k * PATROL.rest, stop: 0, car: false, way: null, next: 1, seen: new Map(), left: null });
    }
    for (let i = this.pairs.length - 1; i >= 0 && this.pairs.length > this.size; i--) if (!this.callOf(this.pairs[i])) this.pairs.splice(i, 1);
    for (const accident of [...this.accidents]) this.tend(accident, seconds);
    for (const favor of [...this.favors]) this.attend(favor, seconds);
    for (const [id, { slope, at }] of this.gone) {
      const edge = resort.guests.find(g => g.id === id)?.edge;
      if (edge?.kind !== 'ski' || edge.slope.id !== slope || (resort.guests.find(g => g.id === id)!.done + edge.start) > at + 70) this.gone.delete(id);
    }
    for (const pair of this.pairs) this.move(pair, seconds);
  }

  private tend(accident: Accident, seconds: number): void {
    const { resort } = this;
    const guest = resort.guests.find(g => g.id === accident.guest);
    if (!guest) return this.drop(accident);
    if (accident.state === 'waiting') {
      const before = accident.waited;
      accident.waited += seconds;
      const { heard, patience } = ACCIDENT;
      const enough = resort.closing ? ACCIDENT.evening : ACCIDENT.enough;
      if (accident.pair === null && accident.waited >= heard.far + (heard.watched - heard.far) * resort.patrolled) this.send(accident);
      if (before < patience && accident.waited >= patience) {
        resort.upset(guest, 0, 'I’m lying here, and nobody comes to help.', { kind: 'accident' });
        if (accident.pair === null && this.pairs.length > 0 && this.free.length === 0 && resort.time - this.told > 60) {
          this.told = resort.time;
          resort.tell('Somebody is hurt, but every ski patrol is busy. Another station would bring two more pairs.', 'storm');
        }
      }
      if (accident.waited > enough && accident.pair === null) this.end(accident);
    } else if (accident.state === 'helped') {
      accident.helped += seconds * (resort.skill('treats') ?? 1) * (resort.closing ? 2 : 1);
      const pair = this.pairs.find(p => p.id === accident.pair);
      if (!pair) return this.end(accident);
      if (accident.helped < ACCIDENT.help) return;
      accident.state = guest.hurt = 'sled';
      guest.thought = 'They pull me down on a sled. Almost fun!';
      pair.doing = 'skiing';
    }
  }

  /** The closest free pair goes there. */
  private send(accident: Accident): void {
    const away = this.ways(accident);
    if (!away) return;
    let [best, least] = [null as Pair | null, Infinity];
    for (const pair of this.free) {
      const time = this.timeTo(pair, accident, away);
      if (time < least) [best, least] = [pair, time];
    }
    if (!best) return;
    accident.pair = best.id;
    best.rest = 0;
    // Whoever stands between two ways takes the right one.
    if (best.doing === 'in' || best.doing === 'walking') this.decide(best);
  }

  private timeTo(pair: Pair, accident: Accident, away: number[]): number {
    const { edge, done, doing, place } = pair;
    if (!edge || doing === 'in' || doing === 'walking') return away[place] ?? Infinity;
    if (edge.kind !== 'ski') return (this.liftOf(edge).broken === null ? 0 : 60) + (edge.lift.length - done) / (LIFTS[edge.lift.type].speed * CROWD.timeScale) + away[edge.to];
    const at = edge.start + done;
    const ahead = edge.slope.id === accident.slope && accident.at >= at && accident.at <= edge.end;
    return ((ahead ? accident.at : edge.end) - at) / (PATROL.speed.call * CROWD.timeScale) + (ahead ? 0 : away[edge.to]);
  }

  private liftOf(edge: Exclude<Edge, Ski>): LiftState {
    return edge.lift as LiftState;
  }
  private leadsTo(edge: Edge, { slope, at }: Accident): edge is Ski {
    return edge.kind === 'ski' && edge.slope.id === slope && at >= edge.start && at <= edge.end;
  }
  private secondsOn(edge: Edge): number {
    if (edge.kind === 'ski') return (edge.end - edge.start) / (PATROL.speed.call * CROWD.timeScale);
    return edge.lift.length / (LIFTS[edge.lift.type].speed * CROWD.timeScale) + (this.liftOf(edge).broken === null ? 1 : 60);
  }

  /** Seconds from every place to somebody hurt, or null if no slope leads there any more. */
  private ways(accident: Accident): number[] | null {
    const { places, edges } = this.resort.network;
    const last = edges.find(e => this.leadsTo(e, accident)) as Ski | undefined;
    if (!last) return null;
    const seconds = Array<number>(places.length).fill(Infinity);
    seconds[last.from] = (accident.at - last.start) / (PATROL.speed.call * CROWD.timeScale);
    for (let better = true; better; ) {
      better = false;
      for (const e of edges) {
        const total = seconds[e.to] + this.secondsOn(e);
        if (total >= seconds[e.from]) continue;
        seconds[e.from] = total;
        better = true;
      }
    }
    return seconds;
  }

  /** Where the pair goes next from the place it is at. */
  private decide(pair: Pair): void {
    const { network } = this.resort;
    const call = this.callOf(pair);
    let edge: Edge | null = null;
    if (call?.state === 'waiting') {
      const away = this.ways(call);
      const from = network.edges.filter(e => e.from === pair.place);
      const cost = (e: Edge) => (this.leadsTo(e, call) ? 0 : this.secondsOn(e) + away![e.to]);
      if (away && away[pair.place] < Infinity) edge = from.reduce<Edge | null>((a, b) => (!a || cost(b) < cost(a) ? b : a), null);
      // Something was removed on the way: another pair may still get there.
      if (!edge) call.pair = null;
    } else if (call) {
      if (pair.place === network.village) return this.deliver(pair, call);
      edge = network.routes.expert.home[pair.place];
      if (!edge) return this.deliver(pair, call);
    }
    edge ??= this.resort.closing ? network.routes.expert.home[pair.place] : this.round(pair);
    pair.edge = edge;
    pair.done = 0;
    pair.way = null;
    pair.car = false;
    pair.doing = edge ? 'walking' : 'in';
  }

  /** A next lift or slope for a normal day: busy and steep ones, where they haven't been for long, and where no other pair is. */
  private round(pair: Pair): Edge | null {
    const { resort } = this;
    const from = (place: number) => resort.open.expert.from[place] ?? [];
    const slope = (e: Edge): number => {
      if (e.kind !== 'ski' || e.slope.use === 'sledge') return 0;
      const others = this.pairs.filter(p => p !== pair && p.edge?.kind === 'ski' && p.edge.slope.id === e.slope.id).length;
      const since = Math.min(1, (resort.time - (pair.seen.get(e.slope.id) ?? -Infinity)) / 90);
      return ((0.3 + Math.min(1.5, fullness(e.slope as SlopeState)) + e.slope.steepest) * (0.1 + since)) / (1 + 2 * others);
    };
    const options = from(pair.place);
    const weights = options.map(e => (e.kind === 'ski' ? slope(e) : e.kind === 'ride' && this.liftOf(e).broken === null ? Math.max(0.02, ...from(e.to).map(slope)) : 0) + 0.002);
    let left = this.random() * weights.reduce((sum, w) => sum + w, 0);
    return options.find((_, i) => (left -= weights[i]) < 0) ?? options[0] ?? null;
  }

  private start(edge: Edge): Point {
    return edge.kind === 'ski' ? along(edge.slope.path, edge.start) : edge.kind === 'ride' ? edge.lift.bottom : edge.lift.top;
  }

  private move(pair: Pair, seconds: number): void {
    const { resort } = this;
    const { closing } = resort;
    const call = this.callOf(pair);
    const real = seconds * CROWD.timeScale;
    if (pair.doing === 'helping') {
      if (!call || call.state === 'waiting') this.decideAt(pair);
      return;
    }
    if (pair.rest > 0 && !call) {
      pair.rest = Math.max(0, pair.rest - seconds);
      if (!closing) return;
    }
    if (pair.doing === 'in') {
      if (!closing || call) this.decide(pair);
      return;
    }
    const { edge } = pair;
    if (!edge) return this.decide(pair);
    if (pair.doing === 'walking') {
      const to = this.start(edge);
      if (!pair.way) {
        pair.way = distance(pair.at, to) < 1 ? [pair.at, to] : resort.walks.route(pair.at, to);
        pair.next = 1;
        pair.car = distance(pair.at, to) > PATROL.drive.far;
      }
      let stride = (pair.car ? PATROL.drive.speed : PATROL.skate) * real * (closing || call ? 2 : 1);
      for (; pair.next < pair.way.length; pair.next++) {
        const goal = pair.way[pair.next];
        const left = distance(pair.at, goal);
        if (left > stride) {
          pair.at = { x: pair.at.x + ((goal.x - pair.at.x) * stride) / left, z: pair.at.z + ((goal.z - pair.at.z) * stride) / left };
          return;
        }
        stride -= left;
        pair.at = { ...goal };
      }
      pair.at = { ...to };
      pair.car = false;
      pair.way = null;
      pair.done = 0;
      pair.speed = 2;
      pair.doing = edge.kind === 'ski' ? 'skiing' : 'riding';
      if (edge.kind === 'ski') pair.stop = edge.start + this.pause();
    } else if (edge.kind !== 'ski') {
      const { lift } = edge;
      if (this.liftOf(edge).broken !== null) return;
      pair.done += LIFTS[lift.type].speed * real * (closing ? NIGHT.hurry.lift : 1);
      const f = Math.min(1, pair.done / lift.length);
      const [a, b] = edge.kind === 'ride' ? [lift.bottom, lift.top] : [lift.top, lift.bottom];
      pair.at = { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f };
      if (f === 1) {
        // With more of them, somebody is always up there and close to whatever happens.
        if (!call) pair.rest = this.random() * Math.min(PATROL.stay, PATROL.rest * (1 + this.pairs.length) / 2);
        this.arrive(pair, edge.to);
      }
    } else {
      const { slope } = edge;
      const { speed } = PATROL;
      const from = edge.start + pair.done;
      const target = call?.state === 'waiting' && this.leadsTo(edge, call) && call.at >= from - 2 ? call.at : null;
      const favor = this.nextFavor(pair);
      const tired = this.favorOf(pair)?.along;
      const wanted = tired ? FAVOR.along : call ? (call.state === 'sled' ? speed.sled : speed.call) : speed.patrol;
      const most = Math.min(wanted, 2.5 + ((target ?? favor?.at ?? slope.length) - from) * 0.12);
      pair.speed = Math.max(1.5, pair.speed + Math.min(3 * real, Math.max(-6 * real, most - pair.speed)));
      pair.done += pair.speed * real * (closing ? NIGHT.hurry.ski : 1);
      pair.seen.set(slope.id, resort.time);
      const at = Math.min(target ?? favor?.at ?? edge.end, edge.start + pair.done);
      pair.done = at - edge.start;
      pair.at = along(slope.path, at);
      if (at === target) this.help(pair, call!);
      else if (favor && at === favor.at) {
        favor.pair = pair.id;
        pair.rest = FAVORS[favor.kind].seconds + 1;
        pair.speed = 0;
        pair.stop = at + this.pause();
      } else if (at > pair.stop && at < edge.end - 60 && !closing) {
        pair.stop = at + this.pause();
        if (call || favor || tired) return this.follow(pair, call);
        if (slope.use === 'ski' && this.racing !== slope.id && this.luck() < FAVOR.pole && ![...this.poles, ...this.accidents, ...this.favors].some(o => o.slope === slope.id && Math.abs(o.at - at - 40) < 80) && at + 40 < edge.end - 40) {
          this.favors.push({ kind: 'pole', guest: null, slope: slope.id, at: at + 40, side: this.luck() < 0.5 ? -1 : 1, edge: true, waited: 0, helped: 0, pair: null, along: false });
          return;
        }
        pair.rest = PATROL.look * (0.5 + this.random());
        pair.speed = 0;
      } else if (at >= edge.end) this.arrive(pair, edge.to);
    }
    this.follow(pair, call);
  }

  /** Meters until they stop again to look around. */
  private pause(): number {
    return PATROL.every * (0.5 + this.random());
  }

  private follow(pair: Pair, call: Accident | undefined): void {
    if (call?.state === 'sled' && this.callOf(pair)) this.carry(pair, call);
  }

  /** The guest on the sled is wherever the pair is. */
  private carry(pair: Pair, { guest: id }: Accident): void {
    const guest = this.resort.guests.find(g => g.id === id);
    if (!guest) return;
    guest.at = { ...pair.at };
    guest.edge = pair.edge;
    guest.done = pair.done;
    guest.speed = 0;
    guest.doing = pair.doing === 'skiing' || pair.doing === 'riding' ? pair.doing : 'walking';
  }

  private arrive(pair: Pair, place: number): void {
    pair.place = place;
    this.decide(pair);
  }

  /** They are there: one closes the spot, the other looks after the guest. */
  private help(pair: Pair, accident: Accident): void {
    const { resort } = this;
    const guest = resort.guests.find(g => g.id === accident.guest);
    if (!guest) return this.drop(accident);
    pair.doing = 'helping';
    pair.speed = 0;
    accident.state = guest.hurt = 'helped';
    const { patience, enough } = ACCIDENT;
    if (accident.waited <= patience) {
      guest.mood = Math.min(1, guest.mood + 0.02);
      resort.note(guest, 'I hurt my knee, but ski patrol was there in no time.', 1);
    } else {
      const late = Math.min(1, (accident.waited - patience) / (enough - patience));
      resort.upset(guest, MOOD.accident * late * (resort.skill('accident') ?? 1), 'I was hurt, and it took ages until somebody came.', { kind: 'accident' });
    }
  }

  /** Down in the village. Their day is over, but nothing worse happened. */
  private deliver(pair: Pair, accident: Accident): void {
    const guest = this.resort.guests.find(g => g.id === accident.guest);
    this.drop(accident);
    if (guest) {
      guest.at = { ...pair.at };
      guest.place = pair.place;
      guest.runs = Math.max(guest.runs, guest.runsWanted);
      guest.doing = 'walking';
      guest.thought = 'The doctor says it’s only a sprain.';
      this.resort.leave(guest);
    }
    this.decide(pair);
  }

  /** It is over without ski patrol: friends help them up, or a race begins. */
  private end(accident: Accident, fine = false): void {
    const { resort } = this;
    const guest = resort.guests.find(g => g.id === accident.guest);
    const pair = this.pairs.find(p => p.id === accident.pair);
    this.drop(accident);
    if (guest && !fine) resort.upset(guest, MOOD.accident * (resort.skill('accident') ?? 1), 'I was hurt, and my friends had to carry me down.', { kind: 'accident' });
    if (pair?.doing === 'helping') this.decideAt(pair);
  }

  private drop(accident: Accident): void {
    const i = this.accidents.indexOf(accident);
    if (i >= 0) this.accidents.splice(i, 1);
    const guest = this.resort.guests.find(g => g.id === accident.guest);
    if (guest) guest.hurt = undefined;
  }

  /** A pair in the middle of a slope skis on, if it is still there. */
  private decideAt(pair: Pair): void {
    if (pair.edge?.kind === 'ski') pair.doing = 'skiing';
    else this.decide(pair);
  }

  /** Something was built or removed: everyone goes on with whatever still exists. */
  reconnect(): void {
    const { resort } = this;
    for (const favor of [...this.favors]) this.leaveAt(favor);
    for (let i = this.poles.length - 1; i >= 0; i--) if (!resort.slopes.some(s => s.id === this.poles[i].slope)) this.poles.splice(i, 1);
    const { edges, places } = resort.network;
    for (const pair of this.pairs) {
      const old = pair.edge;
      const at = old?.kind === 'ski' ? old.start + pair.done : 0;
      const same = old && edges.find(e => (old.kind === 'ski' ? e.kind === 'ski' && e.slope.id === old.slope.id && at >= e.start && at <= e.end : e.kind === old.kind && e.lift.id === old.lift.id));
      pair.way = null;
      if (same && (pair.doing === 'skiing' || pair.doing === 'riding' || pair.doing === 'helping')) {
        pair.edge = same;
        pair.place = same.from;
        if (same.kind === 'ski') pair.done = at - same.start;
        continue;
      }
      let least = Infinity;
      places.forEach(({ points }, i) => points.forEach(p => {
        const away = distance(p, pair.at);
        if (away < least) [least, pair.place] = [away, i];
      }));
      pair.edge = null;
      if (pair.doing !== 'in') pair.doing = 'walking';
    }
    for (const accident of [...this.accidents]) {
      const guest = resort.guests.find(g => g.id === accident.guest);
      const pair = this.pairs.find(p => p.id === accident.pair);
      if (!guest) this.drop(accident);
      else if (accident.state === 'sled' ? !pair?.edge : !edges.some(e => this.leadsTo(e, accident)) || resort.slopes.find(s => s.id === accident.slope)?.use !== 'ski') {
        this.drop(accident);
        resort.rescue(guest);
      } else if (accident.state === 'sled') this.carry(pair!, accident);
      else {
        guest.edge = edges.find(e => this.leadsTo(e, accident))!;
        guest.done = accident.at - (guest.edge as Ski).start;
      }
    }
    for (const pair of this.pairs) if (pair.doing === 'helping' && !this.callOf(pair)) this.decideAt(pair);
  }

  /** Everyone is down, and ski patrol goes in for the night. */
  goIn(): void {
    for (const accident of [...this.accidents]) this.drop(accident);
    for (const favor of [...this.favors]) this.leaveAt(favor);
    // The groomers need the whole slope.
    this.poles.length = 0;
    this.gone.clear();
    this.pairs.forEach((pair, i) => Object.assign(pair, { doing: 'in', at: { ...this.resort.village }, place: this.resort.network.village, edge: null, way: null, car: false, done: 0, rest: i * PATROL.rest }));
  }

  save(): Pick<Accident, 'guest' | 'slope' | 'at' | 'side' | 'waited'>[] {
    return this.accidents.filter(a => a.state !== 'sled').map(({ guest, slope, at, side, waited }) => ({ guest, slope, at, side, waited }));
  }
  restore(saved: ReturnType<Patrol['save']>): void {
    for (const { guest: id, slope: on, at, side, waited } of saved) {
      const guest = this.resort.guests.find(g => g.id === id);
      const slope = this.resort.slopes.find(s => s.id === on);
      if (guest?.doing !== 'skiing' || guest.edge?.kind !== 'ski' || guest.edge.slope.id !== on || slope?.use !== 'ski' || ![at, waited].every(Number.isFinite)) continue;
      this.hurt(guest, slope, guest.edge.start + guest.done, side < 0 ? -1 : 1, waited);
    }
  }
}
