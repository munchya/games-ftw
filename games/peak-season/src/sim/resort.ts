import { seeded } from '../../../shared/random';
import { ADDS, BASICS, BUILDINGS, type BuildingType, HOTELS, MOUNTAIN_REACH } from '../data/buildings';
import { CROWD, GUEST_KINDS, type GuestKind, GUESTS, MOOD, NEEDS } from '../data/guests';
import { LIFTS, type LiftType } from '../data/lifts';
import {
  CAMPAIGN, DAY_GUESTS, LEVELS, LIFT_COSTS, type ModeName, PRICES, RESALE, RUNNING, SERVICE, SKI_DAYS, SLOPE_COST_PER_METER, WEEK,
} from '../data/money';
import { type BuildingPlan, planBuilding } from './building';
import { type Books, Business, type Item, type Running } from './business';
import { type LiftPlan, planLift } from './lift';
import { buildNetwork, type Edge, type Lift, type Network, type Slope } from './network';
import { findRoad } from './road';
import { along, type PathPoint, planSlope, type SlopePlan } from './slope';
import { distance, type Point, type Terrain } from './terrain';

export const STEP = 1 / 60;

export type Complaint =
  | { kind: 'queue' | 'crowded'; id: number }
  | { kind: 'noSlopes'; guest: GuestKind }
  | { kind: 'fewSlopes' | 'hungry' | 'rental' | 'bumpy' | 'accident' | 'price' };

export interface Guest {
  id: number;
  kind: GuestKind;
  doing: 'walking' | 'queuing' | 'riding' | 'skiing' | 'eating';
  at: Point;
  /** The lift or slope they are on or walking to. */
  edge: Edge | null;
  place: number;
  /** Meters covered on the current lift or slope. */
  done: number;
  /** Meters per second on skis. */
  speed: number;
  /** Seconds in the current queue, or at the table. */
  waited: number;
  mood: number;
  runs: number;
  runsWanted: number;
  seen: Set<number>;
  thought: string;
  /** Which side of the slope they like, -1 to 1. */
  lane: number;
  /** Seconds since the last meal. */
  hunger: number;
  /** The restaurant they are walking to or eating in. */
  table: BuildingState | null;
  /** Buildings they pay, by id. */
  hotel: number | null;
  rental: number | null;
  school: number | null;
  fedBy: number | null;
}

interface Owned {
  id: number;
  name: string;
  /** What it cost to build. */
  price: number;
}

export interface LiftState extends Lift, Owned {
  queue: Guest[];
  /** Part of the next place on the lift that has come around. */
  turn: number;
  carried: number;
}

export interface SlopeState extends Slope, Owned {
  /** Skiers on it now. */
  skiers: number;
}

export interface BuildingState extends Owned {
  type: BuildingType;
  at: Point;
  turn: number;
  /** Which of the looks for this type it has. */
  style: number;
  /** Skiers it is serving now. */
  guests: number;
}

/** What gets written to the browser's storage. */
export interface Saved {
  version: 1;
  mode: ModeName;
  business: Pick<Business, 'money' | 'loan' | 'rescue' | 'prices' | 'campaign' | 'weeks' | 'last'>;
  mood: number | null;
  left: number;
  built: { lifts: number; slopes: number };
  // Ids are missing in saves from the first version.
  lifts: { id?: number; name: string; price: number; type: LiftType; bottom: Point; top: Point; carried: number }[];
  slopes: { id?: number; name: string; price: number; points: Point[] }[];
  buildings: { id?: number; name: string; price: number; type: BuildingType; at: Point; turn: number; style?: number }[];
  /** Everything that was going on at that moment. A resort can also be opened without it. */
  live?: Live;
  seasonStart?: Saved;
}

type SavedGuest = Omit<Guest, 'edge' | 'table' | 'seen'> & {
  edge: { kind: Edge['kind']; id: number; start: number; to: number } | null;
  table: number | null;
  seen: number[];
};

interface Live {
  time: number;
  elapsed: number;
  now: Books;
  items: [number, Item][];
  lastItems: [number, Item][];
  complaints: { complaint: Complaint; weight: number }[];
  guests: SavedGuest[];
  /** Guests waiting at each lift, in order. */
  queues: [number, number[]][];
}

const thingOf = (edge: Edge): number => (edge.kind === 'ski' ? edge.slope.id : edge.lift.id);
const startAt = (edge: Edge): number => (edge.kind === 'ski' ? edge.start : 0);

/** Skiers a lift can pick up every second. */
export const perSecond = (type: LiftType): number => ((LIFTS[type].capacity / 3600) * CROWD.timeScale) / CROWD.each;

/** Meters of slope each skier needs before it feels crowded. */
const ROOM = 22;
/** Typical time from the top of a lift back to its queue. */
const DOWNHILL_SECONDS = 24;
/** Complaints fade to about a third in this many seconds. */
const MEMORY = 90;
/** Steps between looking at who pays for what. */
const BILL_EVERY = 15;

const clamp = (v: number, low: number, high: number): number => Math.min(high, Math.max(low, v));
const keyOf = (c: Complaint): string => `${c.kind}:${'id' in c ? c.id : 'guest' in c ? c.guest : ''}`;

export class Resort {
  readonly lifts: LiftState[] = [];
  readonly slopes: SlopeState[] = [];
  readonly buildings: BuildingState[] = [];
  readonly business: Business;
  /** The mountain road, from the village to the edge of the map. */
  readonly road: PathPoint[];
  guests: Guest[] = [];
  network: Network;
  /** Average mood of the guests who left lately, or null before anyone has. */
  mood: number | null = null;
  /** Changes whenever something is built or removed. */
  version = 0;
  time = 0;
  /** The latest message for the player. */
  news: { text: string; at: number } | null = null;
  /** The resort as it was when this winter began. */
  seasonStart: Saved | null = null;
  private readonly random: () => number;
  private readonly complaints = new Map<string, { complaint: Complaint; weight: number }>();
  private nextId = 1;
  private arriving = 0;
  /** Guests who have gone home. */
  private left = 0;
  private built = { lifts: 0, slopes: 0 };
  private running: Running[] = [];
  private steps = 0;

  constructor(
    readonly terrain: Terrain,
    readonly village: Point,
    seed = 1,
    mode: ModeName = 'bluebird',
  ) {
    this.random = seeded(seed);
    this.business = new Business(mode);
    this.road = findRoad(terrain, village);
    this.network = buildNetwork(village, [], []);
    this.seasonStart = this.save(false);
  }

  // Building

  liftCost({ type, length, rise }: Pick<LiftPlan, 'type' | 'length' | 'rise'>): number {
    const { base, perMeter, perRise } = LIFT_COSTS[type];
    return this.priced(base + perMeter * length + perRise * rise);
  }

  /** Steep ground takes more work. */
  slopeCost({ length, steepest }: Pick<SlopePlan, 'length' | 'steepest'>): number {
    return this.priced(SLOPE_COST_PER_METER * length * (1 + steepest));
  }

  buildingCost(type: BuildingType): number {
    return this.priced(BUILDINGS[type].cost);
  }

  private priced(cost: number): number {
    return Math.round((cost * this.business.mode.costs) / 1000) * 1000;
  }

  get staff(): { used: number; room: number } {
    return { used: this.sum('staff'), room: BASICS.staff + this.count('housing') * ADDS.staff };
  }

  get power(): { used: number; room: number } {
    return { used: this.sum('power'), room: BASICS.power + this.count('power') * ADDS.power };
  }

  private sum(what: 'staff' | 'power'): number {
    return this.running.reduce((sum, r) => sum + r[what], 0);
  }

  private count(type: BuildingType): number {
    return this.buildings.filter(b => b.type === type).length;
  }

  /** Why the resort can't take on something new, or null. */
  private refusal(cost: number, staff: number, power: number): string | null {
    if (cost > this.business.money) return 'Not enough money';
    if (staff > 0 && this.staff.used + staff > this.staff.room) return 'Not enough homes for staff: build staff housing';
    if (power > 0 && this.power.used + power > this.power.room) return 'Not enough electricity: build a power station';
    return null;
  }

  planLift(type: LiftType, a: Point, b: Point): LiftPlan {
    const plan = planLift(this.terrain, type, a, b);
    const { staff, power } = LIFT_COSTS[type];
    return { ...plan, problem: plan.problem ?? this.refusal(this.liftCost(plan), staff, power) };
  }

  planSlope(points: Point[]): SlopePlan {
    const plan = planSlope(this.terrain, points);
    return { ...plan, problem: plan.problem ?? this.refusal(this.slopeCost(plan), 0, 0) };
  }

  planBuilding(type: BuildingType, at: Point): BuildingPlan {
    const plan = planBuilding(this.terrain, type, at, this);
    const { staff, power } = BUILDINGS[type];
    // Housing and power stations have to stay possible when staff or power has run out.
    const needs = type === 'housing' || type === 'power' ? [0, 0] : [staff, power];
    return { ...plan, problem: plan.problem ?? this.refusal(this.buildingCost(type), needs[0], needs[1]) };
  }

  addLift(type: LiftType, a: Point, b: Point): LiftPlan {
    const plan = this.planLift(type, a, b);
    const price = this.liftCost(plan);
    if (!plan.problem && this.business.buy(price)) {
      this.lifts.push({ ...plan, id: this.nextId++, name: `Lift ${++this.built.lifts}`, price, queue: [], turn: 0, carried: 0 });
      this.changed();
    }
    return plan;
  }

  addSlope(points: Point[]): SlopePlan {
    const plan = this.planSlope(points);
    const price = this.slopeCost(plan);
    if (!plan.problem && this.business.buy(price)) {
      this.slopes.push({ ...plan, id: this.nextId++, name: `Slope ${++this.built.slopes}`, price, skiers: 0 });
      this.changed();
    }
    return plan;
  }

  addBuilding(type: BuildingType, at: Point): BuildingPlan {
    const plan = this.planBuilding(type, at);
    const price = this.buildingCost(type);
    if (!plan.problem && this.business.buy(price)) {
      this.buildings.push({ id: this.nextId++, name: BUILDINGS[type].name, type, at, turn: plan.turn, style: this.nextStyle(type), price, guests: 0 });
      this.changed();
    }
    return plan;
  }

  /** The first look no other building of this type has yet. */
  nextStyle(type: BuildingType): number {
    const taken = new Set(this.buildings.filter(b => b.type === type).map(b => b.style));
    let style = 0;
    while (taken.has(style)) style++;
    return style;
  }

  /** Why something has to stay, or null if it can be removed. */
  keepReason(id: number): string | null {
    const type = this.buildings.find(b => b.id === id)?.type;
    const mine = this.running.find(r => r.id === id);
    if (type === 'housing' && this.staff.used - mine!.staff > this.staff.room - ADDS.staff) return 'Your staff still live here';
    if (type === 'power' && this.power.used > this.power.room - ADDS.power) return 'The resort needs its electricity';
    return null;
  }

  /** Removes something for half its price. */
  remove(id: number): boolean {
    if (this.keepReason(id)) return false;
    for (const list of [this.lifts, this.slopes, this.buildings] as Owned[][]) {
      const i = list.findIndex(item => item.id === id);
      if (i < 0) continue;
      this.business.refund(list[i].price * RESALE);
      list.splice(i, 1);
      for (const [key, { complaint }] of this.complaints) if ('id' in complaint && complaint.id === id) this.complaints.delete(key);
      this.changed();
      return true;
    }
    return false;
  }

  // What the player gets to see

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

  /** How much of the slopes the groomers manage, 0 to 1. */
  get groomed(): number {
    const meters = this.slopes.reduce((sum, s) => sum + s.length, 0);
    return Math.min(1, (BASICS.metersGroomed + this.count('groomer') * ADDS.metersGroomed) / Math.max(1, meters));
  }

  /** How many of the slopes ski patrol can watch, 0 to 1. */
  get patrolled(): number {
    return Math.min(1, (BASICS.slopesPatrolled + this.count('patrol') * ADDS.slopesPatrolled) / Math.max(1, this.slopes.length));
  }

  /** A day pass price most guests find right for this resort. */
  get fairPass(): number {
    const slopes = this.slopes.filter(s => !this.network.problems.has(s.id)).length;
    return (16 + 7 * (this.stars ?? 2.5) + 2.5 * Math.min(10, slopes)) * this.business.mode.tolerance;
  }

  /** Skiers a hotel can attract at the moment. */
  bookings(type: BuildingType): number {
    const hotel = HOTELS[type];
    if (!hotel) return 0;
    const full = clamp(0.4 + ((this.stars ?? 2.5) - hotel.stars) * 0.8, 0.08, 1);
    return BUILDINGS[type].room! * Math.min(1, full * LEVELS[this.business.prices.rooms].draw);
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
    const variety = Math.min(1.1, 0.68 + 0.08 * slopes);
    const comfortable = room * variety * (0.5 + 0.55 * (this.mood ?? 0.5));
    const day = DAY_GUESTS * clamp(0.3 + 0.24 * (this.stars ?? 2.5), 0.4, 1.4);
    const staying = this.buildings.reduce((sum, b) => sum + this.bookings(b.type), 0);
    const price = clamp(2 - this.business.prices.pass / this.fairPass, 0.03, 1.4);
    const market = (day + staying) * price * (this.business.campaign > 0 ? CAMPAIGN.draw : 1);
    return Math.min(CROWD.max, comfortable, market);
  }

  // Time

  step(): void {
    if (this.business.closed) return;
    this.time += STEP;
    for (const entry of this.complaints.values()) entry.weight *= 1 - STEP / MEMORY;
    this.arrive();
    this.board();
    for (const guest of this.guests) this.move(guest);
    this.guests = this.guests.filter(g => g.place >= 0);
    this.countGuests();
    if (++this.steps % BILL_EVERY === 0) this.bill(STEP * BILL_EVERY);
  }

  private countGuests(): void {
    for (const slope of this.slopes) slope.skiers = 0;
    const serving = new Map<number, number>();
    const serve = (id: number | null | undefined) => id != null && serving.set(id, (serving.get(id) ?? 0) + 1);
    for (const { doing, edge, hotel, rental, school, table } of this.guests) {
      if (doing === 'skiing' && edge?.kind === 'ski') (edge.slope as SlopeState).skiers++;
      serve(hotel);
      serve(rental);
      serve(school);
      serve(table?.id);
    }
    for (const b of this.buildings) b.guests = serving.get(b.id) ?? 0;
  }

  private bill(seconds: number): void {
    const { business } = this;
    const { pass, rooms, food } = business.prices;
    const days = (CROWD.each * SKI_DAYS * seconds) / WEEK;
    business.earn('passes', this.guests.length * days * pass);
    for (const b of this.buildings) {
      const hotel = HOTELS[b.type];
      // A bed is used once a night, not once for each visit.
      if (hotel) business.earn('rooms', (b.guests * days * hotel.price * LEVELS[rooms].price) / 3, b.id);
      if (b.type === 'rental') business.earn('rental', b.guests * days * PRICES.rental, b.id);
      if (b.type === 'school') business.earn('lessons', b.guests * days * PRICES.lesson, b.id);
    }
    for (const { fedBy } of this.guests) {
      if (fedBy !== null) business.earn('food', days * PRICES.meal * LEVELS[food].price, fedBy);
    }
    const end = business.run(seconds, this.running);
    if (!end) return;
    if (end === 'helped') this.tell('You ran out of money. The bank lent you more, without interest.');
    if (end === 'rescued') this.tell('You ran out of money. The bank gave you one rescue loan. There won’t be another.');
    if (end === 'closed') this.tell('The resort is out of money and has closed.');
    if (business.week === 1 && end === 'fine') {
      this.seasonStart = null;
      this.seasonStart = this.save(false);
      this.tell(`Winter ${business.winter} begins.`);
    }
  }

  tell(text: string): void {
    this.news = { text, at: this.time };
  }

  private arrive(): void {
    const missing = this.demand - this.guests.length;
    if (missing <= 0) return;
    this.arriving += Math.min(4, 0.3 + missing / 25) * STEP;
    while (this.arriving >= 1 && this.guests.length < CROWD.max) {
      this.arriving--;
      this.welcome();
    }
  }

  private welcome(): void {
    const kind = this.pickKind();
    const hotels = this.buildings.filter(b => b.guests < this.bookings(b.type));
    const free = hotels.reduce((sum, b) => sum + this.bookings(b.type) - b.guests, 0);
    const hotel = this.random() < free / (free + 25) ? hotels[this.pick(hotels.map(b => this.bookings(b.type) - b.guests))] : undefined;
    const guest: Guest = {
      id: this.nextId++,
      kind,
      doing: 'walking',
      at: hotel ? { ...hotel.at } : { x: this.village.x + (this.random() - 0.5) * 60, z: this.village.z + (this.random() - 0.5) * 60 },
      edge: null,
      place: this.network.village,
      done: 0,
      speed: 0,
      waited: 0,
      mood: MOOD.start + (this.random() - 0.5) * 0.1,
      runs: 0,
      runsWanted: 4 + Math.floor(this.random() * 5),
      seen: new Set(),
      thought: 'Ready to ski!',
      lane: this.random() * 2 - 1,
      hunger: this.random() * 40,
      table: null,
      hotel: hotel?.id ?? null,
      rental: null,
      school: null,
      fedBy: null,
    };
    if (hotel) hotel.guests++;
    this.guests.push(guest);
    if (this.random() < NEEDS.rental[kind]) {
      const shop = this.withRoom('rental');
      if (shop) guest.rental = shop.id;
      else this.upset(guest, MOOD.noSkis, 'There is nowhere to rent skis.', { kind: 'rental' });
    }
    if (kind === 'beginner' && this.random() < NEEDS.lesson) {
      const school = this.withRoom('school');
      if (school) {
        guest.school = school.id;
        guest.mood += MOOD.lesson;
        guest.thought = 'My first ski lesson!';
      }
    }
    const { pass } = this.business.prices;
    if (pass > this.fairPass * 1.2) this.upset(guest, MOOD.tooExpensive, 'That ski pass cost a fortune.', { kind: 'price' });
    this.decide(guest);
  }

  private withRoom(type: BuildingType): BuildingState | undefined {
    const found = this.buildings.find(b => b.type === type && b.guests < BUILDINGS[type].room!);
    if (found) found.guests++;
    return found;
  }

  private upset(guest: Guest, mood: number, thought: string, complaint: Complaint): void {
    guest.mood += mood;
    guest.thought = thought;
    this.complain(complaint);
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
    const { service, rooms, food } = this.business.prices;
    const feel =
      SERVICE[service].mood + (guest.hotel === null ? 0 : LEVELS[rooms].mood) + (guest.fedBy === null ? 0 : LEVELS[food].mood);
    const mood = clamp(guest.mood + feel, 0, 1);
    // Unhappy guests leave first, so early on an average opinion counts as well.
    const sofar = this.mood ?? 0.5;
    this.mood = sofar + (mood - sofar) * Math.max(0.02, 1 / (this.left + 15));
    this.left++;
  }

  /** A restaurant with a free table close to where the guest is. */
  private restaurant(place: number): BuildingState | undefined {
    const points = this.network.places[place].points;
    return this.buildings.find(
      b =>
        b.guests < (BUILDINGS[b.type].room ?? 0) &&
        ((b.type === 'restaurant' && place === this.network.village) ||
          (b.type === 'mountainRestaurant' && points.some(p => distance(p, b.at) <= MOUNTAIN_REACH + 20))),
    );
  }

  /** Picks the next lift, slope or meal at the place the guest has reached. */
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
    if (!goingHome && guest.hunger > NEEDS.hungryAfter) {
      const table = this.restaurant(guest.place);
      if (table) {
        table.guests++;
        guest.table = table;
        guest.edge = null;
        guest.doing = 'walking';
        guest.thought = 'Time for something warm.';
        return;
      }
    }
    const edge = goingHome ? home[guest.place] : options[this.pick(options.map(e => this.appeal(guest, e)))];
    // Something was removed and there is no way on: ski patrol takes them home.
    if (!edge) return this.leave(guest);
    if (goingHome && guest.mood >= MOOD.leaveBelow) guest.thought = 'What a day. Heading home.';

    guest.edge = edge;
    guest.done = 0;
    guest.waited = 0;
    guest.doing = 'walking';
    if (edge.kind === 'ski' && distance(this.startOf(edge), guest.at) < 1) guest.doing = 'skiing';
    else guest.speed = 0;
  }

  private startOf(edge: Edge): Point {
    if (edge.kind === 'ski') return along(edge.slope.path, edge.start);
    return edge.kind === 'ride' ? edge.lift.bottom : edge.lift.top;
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

  /** Moves a guest on foot; true once they are there. */
  private walk(guest: Guest, to: Point): boolean {
    const left = distance(guest.at, to);
    const stride = CROWD.walk * STEP * CROWD.timeScale;
    if (left > stride) {
      guest.at = { x: guest.at.x + ((to.x - guest.at.x) * stride) / left, z: guest.at.z + ((to.z - guest.at.z) * stride) / left };
      return false;
    }
    guest.at = { ...to };
    return true;
  }

  private move(guest: Guest): void {
    guest.hunger += STEP;
    if (guest.hunger > NEEDS.crossAfter && guest.hunger - STEP <= NEEDS.crossAfter) {
      guest.fedBy = null;
      this.upset(guest, MOOD.hungry, 'I’m starving. Is there no food here?', { kind: 'hungry' });
    }
    if (guest.table) return this.dine(guest, guest.table);
    const { edge } = guest;
    if (!edge) return;
    const seconds = STEP * CROWD.timeScale;
    switch (guest.doing) {
      case 'walking':
        if (!this.walk(guest, this.startOf(edge))) return;
        if (edge.kind === 'ride') {
          guest.doing = 'queuing';
          this.liftOf(edge.lift).queue.push(guest);
        } else guest.doing = edge.kind === 'ski' ? 'skiing' : 'riding';
        return;
      case 'queuing': {
        if (edge.kind !== 'ride') return;
        const { patience } = this.business.mode;
        const before = guest.waited;
        guest.waited += STEP;
        if (guest.waited <= patience) return;
        guest.mood -= MOOD.queueCost * STEP;
        if (before <= patience) this.upset(guest, 0, 'This queue is taking forever.', { kind: 'queue', id: edge.lift.id });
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
        const { path, length } = edge.slope;
        const from = edge.start + guest.done;
        const [a, b] = [along(path, from - 8), along(path, from + 8)];
        const grade = (this.terrain.height(a.x, a.z) - this.terrain.height(b.x, b.z)) / 16;
        // Faster where it is steep, slower on the flat, and braking before the end.
        const wanted = GUESTS[guest.kind].speed * clamp(0.5 + 2.2 * grade, 0.45, 1.5);
        const target = Math.min(wanted, 2.5 + (length - from) * 0.09);
        guest.speed = Math.max(1.5, guest.speed + clamp(target - guest.speed, -5 * seconds, 2.2 * seconds));
        guest.done += guest.speed * seconds;
        const at = Math.min(edge.end, edge.start + guest.done);
        guest.at = along(path, at);
        if (at < edge.end) return;
        this.finishRun(guest, edge);
        this.arriveAt(guest, edge.to);
      }
    }
  }

  private dine(guest: Guest, table: BuildingState): void {
    if (guest.doing === 'walking') {
      if (!this.walk(guest, table.at)) return;
      guest.doing = 'eating';
      guest.waited = 0;
    }
    guest.waited += STEP;
    if (guest.waited < NEEDS.meal) return;
    guest.hunger = 0;
    guest.fedBy = table.id;
    guest.table = null;
    guest.mood = Math.min(1, guest.mood + 0.03);
    guest.thought = 'That was delicious.';
    this.decide(guest);
  }

  private finishRun(guest: Guest, edge: Extract<Edge, { kind: 'ski' }>): void {
    const { slope } = edge;
    const { groomed, patrolled } = this;
    const liked = GUESTS[guest.kind].likes[slope.color] ?? 0;
    const share = Math.min(1, (edge.end - edge.start) / 900);
    const known = guest.seen.has(slope.id) ? MOOD.repeat : 1;
    guest.mood += (liked * (0.65 + 0.35 * groomed) - 0.35) * MOOD.run * share * known;
    if (liked > 0.7) guest.thought = `Loved that ${slope.color} slope!`;
    else if (liked < 0.5) guest.thought = `That ${slope.color} slope was too easy for me.`;
    if (!guest.seen.has(slope.id)) {
      guest.seen.add(slope.id);
      guest.mood += MOOD.newSlope * liked;
    }
    if (this.random() < (1 - groomed) * 0.25) this.upset(guest, 0, 'So many bumps. Does nobody groom this?', { kind: 'bumpy' });
    if (this.random() < (1 - patrolled) * NEEDS.accident) {
      this.upset(guest, MOOD.accident, 'I fell, and nobody came to help.', { kind: 'accident' });
    }
    if ((slope as SlopeState).skiers * ROOM > slope.length) {
      this.upset(guest, -MOOD.crowdedSlope * share, 'Too many people on that slope.', { kind: 'crowded', id: slope.id });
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
    this.running = [
      ...this.lifts.map(({ id, type, price }) => ({ id, staff: LIFT_COSTS[type].staff, power: LIFT_COSTS[type].power, upkeep: price * RUNNING.upkeep })),
      ...this.slopes.map(({ id, length }) => ({ id, staff: 0, power: 0, upkeep: length * RUNNING.slopePerMeter })),
      ...this.buildings.map(({ id, type, price }) => ({ id, staff: BUILDINGS[type].staff, power: BUILDINGS[type].power, upkeep: price * RUNNING.upkeep })),
    ];
    const standing = new Set(this.buildings.map(b => b.id));
    const edges = GUEST_KINDS.map(kind => this.network.routes[kind].from.flat());
    for (const guest of this.guests) {
      for (const role of ['hotel', 'rental', 'school', 'fedBy'] as const) {
        if (guest[role] !== null && !standing.has(guest[role])) guest[role] = null;
      }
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
        guest.table = null;
        this.rescue(guest);
      }
    }
    this.guests = this.guests.filter(g => g.place >= 0);
    this.countGuests();
  }

  /** Walks a guest to the nearest place they can go on from, or home if there is none nearby. */
  private rescue(guest: Guest): void {
    const { places, routes, village } = this.network;
    let nearest = -1;
    let away = 500;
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

  // Saving

  /** `live` adds what is going on right now, so the game can continue at the same moment. */
  save(live = true): Saved {
    const { money, loan, rescue, prices, campaign, weeks, last, modeName } = this.business;
    return {
      version: 1,
      mode: modeName,
      business: { money, loan, rescue, prices: { ...prices }, campaign, weeks, last },
      mood: this.mood,
      left: this.left,
      built: { ...this.built },
      lifts: this.lifts.map(({ id, name, price, type, bottom, top, carried }) => ({ id, name, price, type, bottom, top, carried })),
      slopes: this.slopes.map(({ id, name, price, points }) => ({ id, name, price, points })),
      buildings: this.buildings.map(({ id, name, price, type, at, turn, style }) => ({ id, name, price, type, at, turn, style })),
      ...(live ? { live: this.saveLive() } : {}),
      ...(this.seasonStart ? { seasonStart: this.seasonStart } : {}),
    };
  }

  private saveLive(): Live {
    const { elapsed, now, items, lastItems } = this.business;
    return {
      time: this.time,
      elapsed,
      now: { ...now },
      items: [...items],
      lastItems: [...lastItems],
      complaints: [...this.complaints.values()].map(({ complaint, weight }) => ({ complaint, weight })),
      guests: this.guests.map(({ edge, table, seen, ...rest }) => ({
        ...rest,
        edge: edge && { kind: edge.kind, id: thingOf(edge), start: startAt(edge), to: edge.to },
        table: table?.id ?? null,
        seen: [...seen],
      })),
      queues: this.lifts.map(l => [l.id, l.queue.map(g => g.id)]),
    };
  }

  /** Rebuilds a saved resort. Throws if the data makes no sense. */
  static load(terrain: Terrain, village: Point, seed: number, saved: Saved): Resort {
    if (saved.version !== 1) throw new Error('Unknown save version');
    const resort = new Resort(terrain, village, seed, saved.mode);
    const { business } = resort;
    Object.assign(business, structuredClone(saved.business));
    if (![business.money, business.loan, business.weeks, business.campaign, business.prices.pass, saved.left].every(Number.isFinite)) {
      throw new Error('Broken numbers in the save');
    }
    resort.mood = saved.mood === null ? null : clamp(Number(saved.mood), 0, 1);
    resort.left = saved.left;
    resort.built = { ...saved.built };
    const ids = [...saved.lifts, ...saved.slopes, ...saved.buildings, ...(saved.live?.guests ?? [])].map(o => o.id ?? 0);
    resort.nextId = ids.reduce((high, id) => Math.max(high, id), 0) + 1;
    for (const { type, bottom, top, id, ...rest } of saved.lifts) {
      const plan = planLift(terrain, type, bottom, top);
      if (!plan.problem) resort.lifts.push({ ...plan, ...rest, id: id ?? resort.nextId++, queue: [], turn: 0 });
    }
    for (const { points, id, ...rest } of saved.slopes) {
      const plan = planSlope(terrain, points);
      if (!plan.problem) resort.slopes.push({ ...plan, ...rest, id: id ?? resort.nextId++, skiers: 0 });
    }
    for (const b of saved.buildings) {
      if (!BUILDINGS[b.type]) throw new Error('Unknown building');
      resort.buildings.push({ ...b, id: b.id ?? resort.nextId++, style: b.style ?? resort.nextStyle(b.type), guests: 0 });
    }
    resort.changed();
    if (saved.live) resort.resume(structuredClone(saved.live));
    const { seasonStart, live: _, ...now } = saved;
    resort.seasonStart = seasonStart ?? now;
    return resort;
  }

  private resume(live: Live): void {
    const { business, network } = this;
    if (![live.time, live.elapsed, ...Object.values(live.now)].every(Number.isFinite)) throw new Error('Broken numbers in the save');
    this.time = live.time;
    Object.assign(business, { elapsed: live.elapsed, now: live.now, items: new Map(live.items), lastItems: new Map(live.lastItems) });
    for (const entry of live.complaints) this.complaints.set(keyOf(entry.complaint), entry);
    const edges = Object.fromEntries(
      GUEST_KINDS.map(kind => [kind, [...network.routes[kind].from.flat(), ...network.routes[kind].home].filter(e => e != null)]),
    ) as Record<GuestKind, Edge[]>;
    for (const { edge, table, seen, ...rest } of live.guests) {
      const way = edge && edges[rest.kind].find(e => e.kind === edge.kind && thingOf(e) === edge.id && Math.abs(startAt(e) - edge.start) < 1 && e.to === edge.to);
      const eats = this.buildings.find(b => b.id === table) ?? null;
      // A guest whose way can't be found has gone home.
      if (way || eats) this.guests.push({ ...rest, edge: way ?? null, table: eats, seen: new Set(seen) });
    }
    const byId = new Map(this.guests.map(g => [g.id, g]));
    for (const [id, waiting] of live.queues) {
      const lift = this.lifts.find(l => l.id === id);
      if (lift) lift.queue = waiting.flatMap(g => byId.get(g) ?? []);
    }
    this.countGuests();
  }
}
