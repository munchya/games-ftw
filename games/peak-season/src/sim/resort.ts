import { seeded } from '../../../shared/random';
import { CROWD, GUEST_KINDS, type GuestKind, GUESTS, MOOD } from '../data/guests';
import { LIFTS, type LiftType } from '../data/lifts';
import { type LiftPlan, planLift } from './lift';
import { buildNetwork, type Edge, type Lift, type Network, type Slope } from './network';
import { along, planSlope, type SlopePlan } from './slope';
import { distance, type Point, type Terrain } from './terrain';

export const STEP = 1 / 60;

export type Complaint =
  | { kind: 'queue'; id: number }
  | { kind: 'crowded'; id: number }
  | { kind: 'noSlopes'; guest: GuestKind }
  | { kind: 'fewSlopes' };

export interface Guest {
  id: number;
  kind: GuestKind;
  doing: 'walking' | 'queuing' | 'riding' | 'skiing';
  at: Point;
  /** The lift or slope they are on or walking to. */
  edge: Edge | null;
  place: number;
  /** Meters covered on the current lift or slope. */
  done: number;
  /** Seconds in the current queue. */
  waited: number;
  mood: number;
  runs: number;
  runsWanted: number;
  seen: Set<number>;
  thought: string;
  /** Which side of the slope they like, -1 to 1. */
  lane: number;
}

export interface LiftState extends Lift {
  name: string;
  queue: Guest[];
  /** Part of the next place on the lift that has come around. */
  turn: number;
  carried: number;
}

export interface SlopeState extends Slope {
  name: string;
  /** Skiers on it now. */
  skiers: number;
}

/** Skiers a lift can pick up every second. */
export const perSecond = (type: LiftType): number => ((LIFTS[type].capacity / 3600) * CROWD.timeScale) / CROWD.each;

/** Meters of slope each skier needs before it feels crowded. */
const ROOM = 22;
/** Typical time from the top of a lift back to its queue. */
const DOWNHILL_SECONDS = 20;
/** Complaints fade to about a third in this many seconds. */
const MEMORY = 90;

const keyOf = (c: Complaint): string => `${c.kind}:${'id' in c ? c.id : 'guest' in c ? c.guest : ''}`;

export class Resort {
  readonly lifts: LiftState[] = [];
  readonly slopes: SlopeState[] = [];
  guests: Guest[] = [];
  network: Network;
  /** Average mood of the guests who left lately, or null before anyone has. */
  mood: number | null = null;
  /** Changes whenever something is built or removed. */
  version = 0;
  time = 0;
  private readonly random: () => number;
  private readonly complaints = new Map<string, { complaint: Complaint; weight: number }>();
  private nextId = 1;
  private arriving = 0;
  /** Guests who have gone home. */
  private left = 0;
  private liftsBuilt = 0;
  private slopesBuilt = 0;

  constructor(
    readonly terrain: Terrain,
    readonly village: Point,
    seed = 1,
  ) {
    this.random = seeded(seed);
    this.network = buildNetwork(village, [], []);
  }

  addLift(type: LiftType, a: Point, b: Point): LiftPlan {
    const plan = planLift(this.terrain, type, a, b);
    if (!plan.problem) {
      this.lifts.push({ ...plan, id: this.nextId++, name: `Lift ${++this.liftsBuilt}`, queue: [], turn: 0, carried: 0 });
      this.changed();
    }
    return plan;
  }

  addSlope(points: Point[]): SlopePlan {
    const plan = planSlope(this.terrain, points);
    if (!plan.problem) {
      this.slopes.push({ ...plan, id: this.nextId++, name: `Slope ${++this.slopesBuilt}`, skiers: 0 });
      this.changed();
    }
    return plan;
  }

  remove(id: number): boolean {
    for (const list of [this.lifts, this.slopes] as { id: number }[][]) {
      const i = list.findIndex(item => item.id === id);
      if (i < 0) continue;
      list.splice(i, 1);
      for (const [key, { complaint }] of this.complaints) if ('id' in complaint && complaint.id === id) this.complaints.delete(key);
      this.changed();
      return true;
    }
    return false;
  }

  /** People on the mountain, not skiers drawn. */
  get people(): number {
    return this.guests.length * CROWD.each;
  }

  /** 1 to 5 stars, or null before anyone has left. */
  get stars(): number | null {
    return this.mood === null ? null : 1 + 4 * this.mood;
  }

  /** What guests complain about most, worst first, in people. */
  get worries(): { complaint: Complaint; people: number }[] {
    return [...this.complaints.values()]
      .map(({ complaint, weight }) => ({ complaint, people: Math.round(weight) * CROWD.each }))
      .filter(w => w.people > 0)
      .sort((a, b) => b.people - a.people);
  }

  waitSeconds(lift: LiftState): number {
    return lift.queue.length / perSecond(lift.type);
  }

  step(): void {
    this.time += STEP;
    for (const entry of this.complaints.values()) entry.weight *= 1 - STEP / MEMORY;
    this.arrive();
    this.board();
    for (const guest of this.guests) this.move(guest);
    this.guests = this.guests.filter(g => g.place >= 0);
    for (const slope of this.slopes) slope.skiers = 0;
    for (const { doing, edge } of this.guests) {
      if (doing === 'skiing' && edge?.kind === 'ski') (edge.slope as SlopeState).skiers++;
    }
  }

  /** Skiers the resort attracts at the moment. */
  get demand(): number {
    const usable = this.lifts.filter(l => !this.network.problems.has(l.id));
    if (usable.length === 0) return 0;
    const slopes = this.slopes.filter(s => !this.network.problems.has(s.id)).length;
    // A lift keeps busy the skiers it carries plus those on their way back down.
    const room = usable.reduce(
      (sum, l) => sum + perSecond(l.type) * (l.length / LIFTS[l.type].speed / CROWD.timeScale + DOWNHILL_SECONDS),
      0,
    );
    const variety = Math.min(1.1, 0.75 + 0.08 * slopes);
    return Math.min(CROWD.max, room * variety * (0.5 + 0.55 * (this.mood ?? 0.5)));
  }

  private arrive(): void {
    const missing = this.demand - this.guests.length;
    if (missing <= 0) return;
    this.arriving += Math.min(4, 0.3 + missing / 25) * STEP;
    while (this.arriving >= 1 && this.guests.length < CROWD.max) {
      this.arriving--;
      const kind = this.pickKind();
      const guest: Guest = {
        id: this.nextId++,
        kind,
        doing: 'walking',
        at: { x: this.village.x + (this.random() - 0.5) * 90, z: this.village.z + (this.random() - 0.5) * 90 },
        edge: null,
        place: this.network.village,
        done: 0,
        waited: 0,
        mood: MOOD.start + (this.random() - 0.5) * 0.1,
        runs: 0,
        runsWanted: 4 + Math.floor(this.random() * 5),
        seen: new Set(),
        thought: 'Ready to ski!',
        lane: this.random() * 2 - 1,
      };
      this.guests.push(guest);
      this.decide(guest);
    }
  }

  /** Word gets around: few come if nothing suits them. */
  private pickKind(): GuestKind {
    const { routes, village } = this.network;
    const weights = GUEST_KINDS.map(kind => GUESTS[kind].share * (routes[kind].from[village].length > 0 ? 1 : 0.12));
    return GUEST_KINDS[this.pick(weights)];
  }

  private pick(weights: number[]): number {
    let left = this.random() * weights.reduce((sum, w) => sum + w, 0);
    for (let i = 0; i < weights.length; i++) {
      left -= weights[i];
      if (left < 0) return i;
    }
    return weights.length - 1;
  }

  private complain(complaint: Complaint): void {
    const key = keyOf(complaint);
    const entry = this.complaints.get(key);
    if (entry) entry.weight++;
    else this.complaints.set(key, { complaint, weight: 1 });
  }

  private leave(guest: Guest): void {
    guest.place = -1;
    guest.edge = null;
    const mood = Math.min(1, Math.max(0, guest.mood));
    this.mood = this.mood === null ? mood : this.mood + (mood - this.mood) * Math.max(0.02, 1 / (this.left + 1));
    this.left++;
  }

  /** Picks the next lift or slope at the place the guest has reached. */
  private decide(guest: Guest): void {
    const { village, routes } = this.network;
    const { from, home } = routes[guest.kind];
    const options = from[guest.place];
    const goingHome = guest.runs >= guest.runsWanted || guest.mood < MOOD.leaveBelow;
    if (guest.place === village && (goingHome || options.length === 0)) {
      if (options.length === 0 && guest.runs === 0) {
        guest.mood = 0.25;
        this.complain({ kind: 'noSlopes', guest: guest.kind });
      } else if (guest.runs >= 4 && guest.seen.size < 3) {
        guest.mood -= 0.08;
        this.complain({ kind: 'fewSlopes' });
      }
      this.leave(guest);
      return;
    }
    const edge = goingHome ? home[guest.place] : options[this.pick(options.map(e => this.appeal(guest, e)))];
    // Something was removed and there is no way on: ski patrol takes them home.
    if (!edge) return this.leave(guest);
    if (goingHome && guest.mood >= MOOD.leaveBelow) guest.thought = 'What a day. Heading home.';

    const start = edge.kind === 'ski' ? along(edge.slope.path, edge.start) : edge.kind === 'ride' ? edge.lift.bottom : edge.lift.top;
    guest.edge = edge;
    guest.done = 0;
    guest.waited = 0;
    guest.doing = 'walking';
    if (edge.kind === 'ski' && distance(start, guest.at) < 1) guest.doing = 'skiing';
  }

  private appeal(guest: Guest, edge: Edge): number {
    const { likes } = GUESTS[guest.kind];
    const enjoy = (e: Edge): number =>
      e.kind === 'ski' ? (likes[e.slope.color] ?? 0) ** 2 * (guest.seen.has(e.slope.id) ? 1 : 1.8) : 0;
    if (edge.kind === 'ski') return 0.02 + enjoy(edge);
    if (edge.kind === 'down') return 0.02;
    const best = Math.max(0.05, ...this.network.routes[guest.kind].from[edge.to].map(enjoy));
    const wait = this.waitSeconds(this.liftOf(edge.lift));
    return best / (1 + (wait / 12) ** 2);
  }

  private liftOf(lift: Lift): LiftState {
    return lift as LiftState;
  }

  private board(): void {
    for (const lift of this.lifts) {
      lift.turn = Math.min(1, lift.turn + perSecond(lift.type) * STEP);
      if (lift.turn < 1 || lift.queue.length === 0) continue;
      const guest = lift.queue.shift()!;
      guest.doing = 'riding';
      guest.done = 0;
      lift.turn -= 1;
      lift.carried++;
    }
  }

  private move(guest: Guest): void {
    const edge = guest.edge;
    if (!edge) return;
    const seconds = STEP * CROWD.timeScale;
    switch (guest.doing) {
      case 'walking': {
        const start = edge.kind === 'ski' ? along(edge.slope.path, edge.start) : edge.kind === 'ride' ? edge.lift.bottom : edge.lift.top;
        const left = distance(guest.at, start);
        const stride = CROWD.walk * seconds;
        if (left > stride) {
          guest.at = {
            x: guest.at.x + ((start.x - guest.at.x) * stride) / left,
            z: guest.at.z + ((start.z - guest.at.z) * stride) / left,
          };
          return;
        }
        guest.at = { ...start };
        if (edge.kind === 'ride') {
          guest.doing = 'queuing';
          this.liftOf(edge.lift).queue.push(guest);
        } else guest.doing = edge.kind === 'ski' ? 'skiing' : 'riding';
        return;
      }
      case 'queuing': {
        if (edge.kind !== 'ride') return;
        const before = guest.waited;
        guest.waited += STEP;
        if (guest.waited <= MOOD.patience) return;
        guest.mood -= MOOD.queueCost * STEP;
        if (before <= MOOD.patience) {
          guest.thought = 'This queue is taking forever.';
          this.complain({ kind: 'queue', id: edge.lift.id });
        }
        return;
      }
      case 'riding': {
        if (edge.kind === 'ski') return;
        const { lift } = edge;
        guest.done += LIFTS[lift.type].speed * seconds;
        const f = Math.min(1, guest.done / lift.length);
        const [a, b] = edge.kind === 'ride' ? [lift.bottom, lift.top] : [lift.top, lift.bottom];
        guest.at = { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f };
        if (f < 1) return;
        if (edge.kind === 'ride') guest.runs++;
        this.arriveAt(guest, edge.to);
        return;
      }
      case 'skiing': {
        if (edge.kind !== 'ski') return;
        guest.done += GUESTS[guest.kind].speed * seconds;
        const at = Math.min(edge.end, edge.start + guest.done);
        guest.at = along(edge.slope.path, at);
        if (at < edge.end) return;
        this.finishRun(guest, edge);
        this.arriveAt(guest, edge.to);
      }
    }
  }

  private finishRun(guest: Guest, edge: Extract<Edge, { kind: 'ski' }>): void {
    const { slope } = edge;
    const liked = GUESTS[guest.kind].likes[slope.color] ?? 0;
    const share = Math.min(1, (edge.end - edge.start) / 900);
    guest.mood += (liked - 0.35) * MOOD.run * share * (guest.seen.has(slope.id) ? MOOD.repeat : 1);
    if (liked > 0.7) guest.thought = `Loved that ${slope.color} slope!`;
    else if (liked < 0.5) guest.thought = `That ${slope.color} slope was too easy for me.`;
    if (!guest.seen.has(slope.id)) {
      guest.seen.add(slope.id);
      guest.mood += MOOD.newSlope * liked;
    }
    if ((slope as SlopeState).skiers * ROOM > slope.length) {
      guest.mood -= MOOD.crowdedSlope * share;
      guest.thought = 'Too many people on that slope.';
      this.complain({ kind: 'crowded', id: slope.id });
    }
    guest.mood = Math.min(1, guest.mood);
  }

  private arriveAt(guest: Guest, place: number): void {
    guest.place = place;
    this.decide(guest);
  }

  /** Reconnects everything after building, keeping guests on whatever still exists. */
  private changed(): void {
    this.version++;
    this.network = buildNetwork(this.village, this.lifts, this.slopes);
    // Every way that exists, including ones only reachable by guests already up there.
    const edges = GUEST_KINDS.map(kind => this.network.routes[kind].from.flat());
    for (const lift of this.lifts) lift.queue = lift.queue.filter(g => g.edge?.kind === 'ride');
    for (const guest of this.guests) {
      const old = guest.edge;
      const covered = old?.kind === 'ski' ? old.start + guest.done : 0;
      const same = old && edges[GUEST_KINDS.indexOf(guest.kind)].find(e =>
        old.kind === 'ski'
          ? e.kind === 'ski' && e.slope.id === old.slope.id && covered >= e.start && covered <= e.end
          : e.kind === old.kind && e.lift.id === old.lift.id,
      );
      if (same && guest.doing !== 'walking') {
        guest.edge = same;
        if (same.kind === 'ski') guest.done = covered - same.start;
      } else {
        for (const lift of this.lifts) lift.queue = lift.queue.filter(g => g !== guest);
        this.rescue(guest);
      }
    }
    this.guests = this.guests.filter(g => g.place >= 0);
  }

  /** Walks a guest to the nearest place they can go on from, or home if there is none nearby. */
  private rescue(guest: Guest): void {
    const { places, routes, village } = this.network;
    let nearest = -1;
    let away = 400;
    places.forEach(({ points }, i) => {
      if (i !== village && routes[guest.kind].from[i].length === 0) return;
      for (const p of points) {
        const d = distance(p, guest.at);
        if (d < away) [nearest, away] = [i, d];
      }
    });
    guest.doing = 'walking';
    if (nearest < 0) this.leave(guest);
    else this.arriveAt(guest, nearest);
  }
}
