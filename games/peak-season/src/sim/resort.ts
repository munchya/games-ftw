import { seeded } from '../../../shared/random';
import { JOIN_RAIL, PARKING, TRAIN, type Way, WAY_NAMES, WAYS } from '../data/travel';
import { NIGHT, SKIES, SNOW, WEAR } from '../data/weather';
import { ADDS, BASICS, BUILDINGS, type BuildingType, HOTELS, MOUNTAIN_REACH, VILLAGE_GROWS } from '../data/buildings';
import { CROWD, GUEST_KINDS, type GuestKind, GUESTS, MOOD, NEEDS } from '../data/guests';
import { LIFTS, type LiftType } from '../data/lifts';
import { KOPAONIK, type Mountain, OLD_VILLAGE } from '../data/mountains';
import {
  CAMPAIGN, DAY_GUESTS, LAND_COSTS, LEVELS, LIFT_COSTS, type ModeName, PRICES, RESALE, RUNNING, SERVICE, SKI_DAYS, SLOPE_COST_PER_METER, WEEK,
} from '../data/money';
import { SLOPE_WIDTH, WIDTHS } from '../data/slopes';
import { VillageArea } from './area';
import { type BuildingPlan, planBuilding } from './building';
import { type Books, Business, emptyBooks, type Item, type Running } from './business';
import { GOALS } from './goals';
import { tonight } from './grooming';
import { type Land, pointsOf, type Work } from './land';
import { liftClash, type LiftPlan, planLift } from './lift';
import { buildNetwork, closest, type Edge, type Lift, type Network, type Slope } from './network';
import { findRoad, wayOut } from './road';
import { along, type PathPoint, planSlope, type SlopePlan, smoothPath } from './slope';
import { distance, type Point, type Terrain } from './terrain';
import { streetsFor } from './streets';
import { type SavedWeather, Weather } from './weather';

export const STEP = 1 / 60;

export type Complaint =
  | { kind: 'queue' | 'crowded'; id: number }
  | { kind: 'noSlopes'; guest: GuestKind }
  | { kind: 'fewSlopes' | 'hungry' | 'rental' | 'bumpy' | 'accident' | 'price' | 'snow' | 'travel' };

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
  /** How they came. */
  way: Way;
  /** Where they walk to at the end of their day: the hotel, or the village square. */
  exit?: Point;
  /** They sleep here and come out again in the morning. */
  stays?: boolean;
  /** Where day guests came from, if that wasn't the square. */
  home?: Point;
  /** They are on the ski bus. */
  bus?: boolean;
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
  /** Seconds it has run, for moving its chairs. */
  clock: number;
}

export interface SlopeState extends Slope, Owned {
  /** For each stretch from top to bottom, how much of the groomed snow is gone: 0 is fresh, 1 is all bumps. */
  wear: number[];
  /** The average of that. */
  worn: number;
  cannons: boolean;
  /** Centimeters of snow the cannons made. */
  made: number;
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
  /** The week it opens, if building it takes time. */
  opens?: number;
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
  slopes: { id?: number; name: string; price: number; points: Point[]; width?: number; wear?: number[]; cannons?: boolean; made?: number }[];
  buildings: { id?: number; name: string; price: number; type: BuildingType; at: Point; turn: number; style?: number; opens?: number }[];
  weather?: SavedWeather;
  contracts?: { bus: number; plane: number };
  rail?: Point[] | null;
  goals?: string[];
  arrived?: Record<Way, number>;
  nightDue?: boolean;
  /** Missing in saves from before the maps had real roads and houses. */
  village?: Point;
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
  /** Those who sleep and come out again in the morning. */
  asleep?: SavedGuest[];
  /** Guests waiting at each lift, in order. */
  queues: [number, number[]][];
}

const thingOf = (edge: Edge): number => (edge.kind === 'ski' ? edge.slope.id : edge.lift.id);
const startAt = (edge: Edge): number => (edge.kind === 'ski' ? edge.start : 0);

/** Skiers a lift can pick up every second. */
export const perSecond = (type: LiftType): number => ((LIFTS[type].capacity / 3600) * CROWD.loading) / CROWD.each;

/** Meters of slope each skier needs before it feels crowded. */
const ROOM = 22;
/** Typical time from the top of a lift back to its queue. */
const DOWNHILL_SECONDS = 29;
/** Meters of slope that wear down together. */
const STRETCH = 25;
/** Bumpier than this, and guests notice. */
const BUMPY = 0.6;
/** Complaints fade to about a third in this many seconds. */
const MEMORY = 90;
/** Guests get up as the lifts can take them: this part of what the village's lifts carry. */
const WAKING = 0.75;
/** Steps between looking at who pays for what. */
const BILL_EVERY = 15;

const clamp = (v: number, low: number, high: number): number => Math.min(high, Math.max(low, v));
const keyOf = (c: Complaint): string => `${c.kind}:${'id' in c ? c.id : 'guest' in c ? c.guest : ''}`;

/** Where a saved resort's village stands. */
export const villageOf = (mountain: Mountain, { village }: Pick<Saved, 'village'>): Point =>
  village && Number.isFinite(village.x) && Number.isFinite(village.z) ? village : mountain.id === 'kopaonik' ? OLD_VILLAGE : mountain.village;

/** A trip by ski bus: on foot to the street, along it, and on foot to the door. */
interface Trip {
  to: Point;
  /** Null if no street leads there. */
  path: PathPoint[] | null;
  /** Meters driven. */
  at: number;
  /** Where the guest was last, to notice a trip that was given up. */
  spot: Point;
}

export class Resort {
  readonly lifts: LiftState[] = [];
  readonly slopes: SlopeState[] = [];
  readonly buildings: BuildingState[] = [];
  readonly business: Business;
  /** The mountain road, from the village to the edge of the map. */
  readonly road: PathPoint[];
  guests: Guest[] = [];
  network: Network;
  /** Where the village is: all its houses and what was built next to them. */
  area: VillageArea;
  /** Average mood of the guests who left lately, or null before anyone has. */
  mood: number | null = null;
  /** Changes whenever something is built or removed. */
  version = 0;
  time = 0;
  /** The latest message for the player. */
  news: { text: string; at: number; kind: 'info' | 'goal' | 'storm' } | null = null;
  readonly weather: Weather;
  /** How good a bus and a flight contract there is; 0 is none. */
  contracts = { bus: 0, plane: 0 };
  /** The railway, from the station to the edge of the map. */
  rail: PathPoint[] | null = null;
  /** The points it was drawn through. */
  private railPoints: Point[] | null = null;
  /** Goals reached, by id. */
  readonly goals = new Set<string>();
  /** Skiers who have come each way so far. */
  arrived: Record<Way, number> = { car: 0, bus: 0, train: 0, plane: 0 };
  /** Night has come: the groomers still have to go out. */
  nightDue = false;
  /** The lifts have stopped for the day and everyone is on the way down. */
  closing = false;
  /** Seconds since the lifts stopped. */
  closedFor = 0;
  /** Skiers whose stay isn't over, in bed until the morning. */
  private asleep: Guest[] = [];
  private waking = 0;
  readonly mountain: Mountain;
  /** What lies on the mountain, or null on a map that doesn't know. */
  readonly land: Land | null;
  /** The resort as it was when this winter began. */
  seasonStart: Saved | null = null;
  private readonly trips = new WeakMap<Guest, Trip>();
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
    place: { mountain: Mountain; land: Land } | null = null,
  ) {
    this.mountain = place?.mountain ?? KOPAONIK;
    this.land = place?.land ?? null;
    this.random = seeded(seed);
    this.business = new Business(mode);
    this.business.wageLevel = this.mountain.costs;
    this.business.prices.pass = Math.round((this.business.prices.pass * this.mountain.wealth) / 2) * 2;
    this.weather = new Weather(mode, seed, terrain.height(village.x, village.z) + 120, this.mountain);
    const home = this.mountain.village;
    // The real road leads to the real village; anywhere else it finds its own way.
    this.road = this.land && home.x === village.x && home.z === village.z ? smoothPath([village, ...pointsOf(this.land.map.road).slice(1)]) : findRoad(terrain, village);
    this.network = buildNetwork(village, [], []);
    this.area = new VillageArea(village, terrain.size, this.land);
    this.seasonStart = this.save(false);
  }

  // Building

  liftCost({ type, length, rise, work }: Pick<LiftPlan, 'type' | 'length' | 'rise'> & { work?: Work | null }): number {
    const { base, perMeter, perRise } = LIFT_COSTS[type];
    return this.priced(base + perMeter * length + perRise * rise + this.landCost(work));
  }

  /** Cutting trees, clearing rock, and crossing roads and streams, before the resort's own price level. */
  private landCost(work?: Work | null): number {
    return work ? work.forest * LAND_COSTS.forest + work.scree * LAND_COSTS.scree + work.roads * LAND_COSTS.road + work.streams * LAND_COSTS.stream : 0;
  }

  /** Steep ground takes more work. */
  slopeCost({ length, steepest, width, work }: Pick<SlopePlan, 'length' | 'steepest' | 'width'> & { work?: Work | null }): number {
    return this.priced(SLOPE_COST_PER_METER * length * (1 + steepest) * (width / SLOPE_WIDTH) + this.landCost(work));
  }

  buildingCost(type: BuildingType, work?: Work | null): number {
    const joined = type === 'station' && this.mountain.railNear ? JOIN_RAIL : 1;
    return this.priced(BUILDINGS[type].cost * joined + this.landCost(work));
  }

  private priced(cost: number): number {
    return Math.round((cost * this.business.mode.costs * this.mountain.costs) / 1000) * 1000;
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

  /** What the player built where a lift should go, or null. */
  liftBlocked(a: Point, b: Point): string | null {
    const house = this.buildings.find(({ type, at }) => [a, b].some(p => distance(p, at) < BUILDINGS[type].radius + 10));
    return house ? `The ${house.name.toLowerCase()} is in the way` : liftClash(this.lifts, a, b);
  }

  planLift(type: LiftType, a: Point, b: Point): LiftPlan {
    const plan = planLift(this.terrain, type, a, b, this.land);
    const { staff, power } = LIFT_COSTS[type];
    return { ...plan, problem: plan.problem ?? this.liftBlocked(a, b) ?? this.refusal(this.liftCost(plan), staff, power) };
  }

  planSlope(points: Point[], width = SLOPE_WIDTH): SlopePlan {
    const plan = planSlope(this.terrain, points, width, this.land);
    return { ...plan, problem: plan.problem ?? this.blocked(plan) ?? this.refusal(this.slopeCost(plan), 0, 0) };
  }

  /** A railway from the station that keeps away from what has been built. */
  private findRail(at: Point): PathPoint[] {
    const lines = [this.road.filter(p => p.at > 80), ...this.slopes.map(s => s.path)];
    const rails = (this.land?.map.rails ?? []).map(line => smoothPath(pointsOf(line)));
    return wayOut(this.terrain, at, p => {
      const crossed = lines.some(path => closest(path, p).away < 70) ? 12 : 0;
      const built = this.buildings.some(b => distance(b.at, p) < 60) ? 12 : 0;
      const { land } = this;
      if (!land) return crossed + built;
      // Where there is a real railway already, the new one joins it.
      if (rails.some(path => closest(path, p).away < 45)) return crossed - 0.9;
      const ground = land.at(p);
      return crossed + built + (ground === 'water' ? 60 : ground === 'rock' ? 15 : 0) + (land.houseNear(p, 12) ? 12 : 0);
    });
  }

  private layRail(points: Point[]): void {
    this.railPoints = points.map(({ x, z }) => ({ x, z }));
    this.rail = smoothPath(this.railPoints);
  }

  planBuilding(type: BuildingType, at: Point): BuildingPlan {
    const plan = planBuilding(this.terrain, type, at, this);
    if (type === 'station' && this.buildings.some(b => b.type === type)) plan.problem ??= 'One station is enough';
    const { staff, power } = BUILDINGS[type];
    // Housing and power stations have to stay possible when staff or power has run out.
    const needs = type === 'housing' || type === 'power' ? [0, 0] : [staff, power];
    return { ...plan, problem: plan.problem ?? this.refusal(this.buildingCost(type, plan.work), needs[0], needs[1]) };
  }

  addLift(type: LiftType, a: Point, b: Point): LiftPlan {
    const plan = this.planLift(type, a, b);
    const price = this.liftCost(plan);
    if (!plan.problem && this.business.buy(price)) {
      this.lifts.push({ ...plan, id: this.nextId++, name: `Lift ${++this.built.lifts}`, price, queue: [], turn: 0, carried: 0, clock: 0 });
      this.changed();
    }
    return plan;
  }

  /** What stands where a slope should go, or null. */
  private blocked({ path, width }: Pick<SlopePlan, 'path' | 'width'>): string | null {
    const near = (points: readonly Point[], room: number) => points.some(p => closest(path, p).away < width / 2 + room);
    if (this.rail && near(this.rail.filter(p => p.at > 40), 4)) return 'The railway is in the way';
    const hit = this.buildings.find(b => near([b.at], BUILDINGS[b.type].radius * 0.6));
    return hit ? `The ${hit.name.toLowerCase()} is in the way` : null;
  }

  private wearOf(length: number, wear?: number[]): Pick<SlopeState, 'wear' | 'worn'> {
    const count = Math.max(1, Math.ceil(length / STRETCH));
    const fits = wear?.length === count && wear.every(w => w >= 0 && w <= 1);
    const now = fits ? [...wear] : Array<number>(count).fill(0);
    return { wear: now, worn: now.reduce((sum, w) => sum + w, 0) / count };
  }

  /** What it costs to give a slope another width; making it narrower is free. */
  widthCost(slope: SlopeState, width: number): number {
    return Math.max(0, this.slopeCost({ ...slope, width }) - this.slopeCost(slope));
  }

  /** Returns the problem, or null once it is done. */
  setWidth(id: number, width: number): string | null {
    const slope = this.slopes.find(s => s.id === id);
    if (!slope || width < WIDTHS.min || width > WIDTHS.max) return 'It can’t be that wide';
    if (width > slope.width) {
      const problem = this.blocked({ path: slope.path, width });
      if (problem) return problem;
      const land = this.land && planSlope(this.terrain, slope.points, width, this.land).problem;
      if (land) return land;
    }
    const cost = this.widthCost(slope, width);
    if (!this.business.buy(cost)) return 'Not enough money';
    slope.width = width;
    slope.price += cost;
    this.changed();
    return null;
  }

  cannonCost({ length }: Pick<SlopePlan, 'length'>): number {
    return this.priced(SNOW.cannon.costPerMeter * length);
  }

  addCannons(id: number): string | null {
    const slope = this.slopes.find(s => s.id === id);
    if (!slope || slope.cannons) return 'It has snow cannons already';
    const cost = this.cannonCost(slope);
    const problem = this.refusal(cost, 0, slope.length * SNOW.cannon.powerPerMeter);
    if (problem) return problem;
    this.business.buy(cost);
    slope.cannons = true;
    slope.price += cost;
    this.changed();
    return null;
  }

  /** Changes a bus or flight contract. Going up costs money at once, stopping is free. */
  setContract(way: 'bus' | 'plane', level: number): string | null {
    const now = this.contracts[way];
    if (level < 0 || level > this.mountain.contracts[way].length || Math.abs(level - now) !== 1) return 'There is no such contract';
    if (level > now && !this.business.buy(this.contractCost(way, level))) return 'Not enough money';
    this.contracts[way] = level;
    this.changed();
    return null;
  }

  contractCost(way: 'bus' | 'plane', level: number): number {
    return this.priced(this.mountain.contracts[way][level - 1].cost / this.mountain.costs);
  }

  addSlope(points: Point[], width = SLOPE_WIDTH): SlopePlan {
    const plan = this.planSlope(points, width);
    const price = this.slopeCost(plan);
    if (!plan.problem && this.business.buy(price)) {
      this.slopes.push({ ...plan, id: this.nextId++, name: `Slope ${++this.built.slopes}`, price, skiers: 0, ...this.wearOf(plan.length), cannons: false, made: 0 });
      this.changed();
    }
    return plan;
  }

  addBuilding(type: BuildingType, at: Point): BuildingPlan {
    const plan = this.planBuilding(type, at);
    const price = this.buildingCost(type, plan.work);
    if (!plan.problem && this.business.buy(price)) {
      const building: BuildingState = { id: this.nextId++, name: BUILDINGS[type].name, type, at, turn: plan.turn, style: this.nextStyle(type), price, guests: 0 };
      if (type === 'station') {
        building.opens = this.business.weeks + TRAIN.buildWeeks;
        this.layRail(this.findRail(at).filter((_, i, all) => i % 6 === 0 || i === all.length - 1));
      }
      this.buildings.push(building);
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
      if (this.buildings.find(b => b.id === id)?.type === 'station') this.rail = this.railPoints = null;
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

  /** How good a slope is to ski now, 0 to 1: smooth, and with enough snow. */
  condition(slope: SlopeState): number {
    return (1 - slope.worn) * (0.4 + 0.6 * this.cover(slope));
  }

  /** Centimeters of snow at the lower end of a slope, where there is least. */
  snowOn(slope: SlopeState): number {
    const end = slope.path[slope.path.length - 1];
    return this.weather.depthAt(this.terrain.height(end.x, end.z)) + slope.made;
  }

  /** 1 with enough snow on a slope, less if the ground shows. */
  cover(slope: SlopeState): number {
    return clamp(this.snowOn(slope) / SNOW.enough, 0, 1);
  }

  /** Whether trains are running yet. */
  get trainRuns(): boolean {
    return this.buildings.some(b => b.type === 'station' && this.business.weeks >= (b.opens ?? 0));
  }

  /** How many skiers can be here at once, by how they come. */
  get rooms(): Record<Way, number> {
    const level = (way: 'bus' | 'plane') => this.mountain.contracts[way][this.contracts[way] - 1]?.room ?? 0;
    return {
      car: PARKING.village + this.count('parking') * PARKING.each,
      bus: level('bus'),
      train: this.trainRuns ? TRAIN.room : 0,
      plane: level('plane'),
    };
  }

  /** Skiers here now, by how they came. */
  get came(): Record<Way, number> {
    const came = { car: 0, bus: 0, train: 0, plane: 0 };
    for (const { way } of this.everyone) came[way]++;
    return came;
  }

  /** Skiers on the mountain and in bed. */
  private get everyone(): Guest[] {
    return this.asleep.length > 0 ? [...this.guests, ...this.asleep] : this.guests;
  }

  /** Skiers who would like to come but have no way to get here. */
  get stranded(): number {
    return Math.max(0, this.demand - WAY_NAMES.reduce((sum, way) => sum + this.rooms[way], 0));
  }

  /** How many of the slopes ski patrol can watch, 0 to 1. */
  get patrolled(): number {
    return Math.min(1, (BASICS.slopesPatrolled + this.count('patrol') * ADDS.slopesPatrolled) / Math.max(1, this.slopes.length));
  }

  /** A day pass price most guests find right for this resort. */
  get fairPass(): number {
    const slopes = this.slopes.filter(s => !this.network.problems.has(s.id)).length;
    return (16 + 7 * (this.stars ?? 2.5) + 2.5 * Math.min(10, slopes)) * this.business.mode.tolerance * this.mountain.wealth;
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
    const { bus, plane } = this.mountain.contracts;
    const day = DAY_GUESTS * this.mountain.market * clamp(0.3 + 0.24 * (this.stars ?? 2.5), 0.4, 1.4);
    const staying = this.buildings.reduce((sum, b) => sum + this.bookings(b.type), 0);
    const reach =
      (bus[this.contracts.bus - 1]?.reach ?? 0) + (plane[this.contracts.plane - 1]?.reach ?? 0) + (this.trainRuns ? TRAIN.reach : 0);
    // Snow is the reason people come. In a thin winter many go elsewhere.
    const snow = clamp(0.55 + this.weather.snow / 110, 0.6, 1.12) * SKIES[this.weather.sky].draw;
    const price = clamp(2 - this.business.prices.pass / this.fairPass, 0.03, 1.4);
    const market = (day + reach + staying) * snow * price * (this.business.campaign > 0 ? CAMPAIGN.draw : 1);
    return Math.min(CROWD.max, comfortable * Math.min(1, snow), market);
  }

  // Time

  step(): void {
    if (this.business.closed) return;
    if (this.nightDue) {
      this.groomAll();
      this.openAgain();
    }
    if (!this.closing && this.lastCall) this.close();
    if (this.closing) this.closedFor += STEP;
    this.time += STEP;
    this.turnLifts();
    for (const entry of this.complaints.values()) entry.weight *= 1 - STEP / MEMORY;
    this.arrive();
    this.board();
    for (const guest of this.guests) this.move(guest);
    this.guests = this.guests.filter(g => g.place >= 0);
    this.countGuests();
    if (++this.steps % BILL_EVERY === 0) this.bill(STEP * BILL_EVERY);
  }

  /** Chairs only move while the lift runs: always by day, and until its last guest is off in the evening. */
  private turnLifts(): void {
    const busy = this.closing ? new Set(this.guests.flatMap(g => (g.edge && g.edge.kind !== 'ski' && g.doing !== 'walking' ? [g.edge.lift.id] : []))) : null;
    for (const lift of this.lifts) if (!busy || busy.has(lift.id)) lift.clock += STEP * (busy ? NIGHT.hurry.lift : 1);
  }

  /** Whether the evening before a night has come. */
  private get lastCall(): boolean {
    const { weeks, elapsed } = this.business;
    const left = (NIGHT.every - (weeks % NIGHT.every)) * WEEK - elapsed;
    return left < NIGHT.lastCall && this.slopes.length > 0;
  }

  /** The end of the ski day: nobody gets on a lift any more, unless it is the only way home. */
  close(): void {
    if (this.closing) return;
    this.closing = true;
    this.closedFor = 0;
    this.tell('The lifts stop for today. The last guests ski down.');
    for (const lift of this.lifts) lift.queue = [];
    for (const guest of this.guests) {
      if (guest.exit || guest.doing === 'riding' || guest.doing === 'skiing') continue;
      guest.table = null;
      this.decide(guest);
      if (!guest.exit) guest.thought = 'Last run of the day!';
    }
    this.countGuests();
  }

  /** Guests on their way home. Money and weather wait. Returns false once everyone is down. */
  stepClosing(): boolean {
    this.time += STEP;
    this.closedFor += STEP;
    this.turnLifts();
    this.board();
    for (const guest of this.guests) this.move(guest);
    this.guests = this.guests.filter(g => g.place >= 0);
    this.countGuests();
    return this.guests.length > 0;
  }

  /** Ski patrol brings down whoever is still up there. */
  fetchEveryone(): void {
    for (const lift of this.lifts) lift.queue = [];
    for (const guest of this.guests) if (guest.stays || (!guest.exit && this.wantsMore(guest))) this.sleep(guest);
    this.guests = [];
    this.countGuests();
  }

  /** A new day: guests who stay come out again, a few at a time. */
  openAgain(): void {
    this.closing = false;
  }

  private wantsMore(guest: Guest): boolean {
    return guest.runs < guest.runsWanted && guest.mood >= MOOD.leaveBelow;
  }

  private doorOf(guest: Guest): Point {
    return { ...(this.buildings.find(b => b.id === guest.hotel)?.at ?? guest.home ?? this.village) };
  }

  /** Guests who stay the night. */
  get sleepers(): readonly Guest[] {
    return this.asleep;
  }

  private sleep(guest: Guest): void {
    // Dinner first, at a restaurant in the village if one still has room.
    const eaten = (id: number) => this.asleep.reduce((sum, g) => sum + (g.fedBy === id ? 1 : 0), 0);
    const dinner = this.buildings.find(b => b.type === 'restaurant' && eaten(b.id) < BUILDINGS.restaurant.room! * NEEDS.dinners);
    if (dinner) {
      guest.fedBy = dinner.id;
      guest.hunger = 0;
    }
    this.asleep.push({ ...guest, at: this.doorOf(guest), edge: null, table: null, doing: 'walking', stays: true, exit: undefined, speed: 0, done: 0, waited: 0 });
  }

  private wakeUp(): void {
    if (this.asleep.length === 0) return;
    const ways = GUEST_KINDS.flatMap(kind => this.network.routes[kind].from[this.network.village]);
    const lifts = new Set(ways.flatMap(e => (e.kind === 'ride' ? [e.lift] : [])));
    this.waking += Math.max(0.5, [...lifts].reduce((sum, l) => sum + perSecond(l.type), 0) * WAKING) * STEP;
    if (this.waking < 1) return;
    this.waking--;
    const guest = this.asleep.shift()!;
    this.guests.push(guest);
    Object.assign(guest, { at: this.doorOf(guest), place: this.network.village, stays: false, thought: 'Good morning, mountain!' });
    // Everyone has breakfast at home.
    guest.hunger = Math.min(guest.hunger, this.random() * NEEDS.hungryAfter);
    guest.mood = Math.min(1, guest.mood + MOOD.rested);
    this.decide(guest);
  }

  // Snow

  private snowfall(seconds: number): void {
    const sky = this.weather.step(seconds);
    if (sky === 'storm') this.tell('A storm is coming in. Chairlifts and gondolas run slowly.', 'storm');
    const { cold } = this.weather;
    const falling = SKIES[this.weather.sky].snow;
    for (const slope of this.slopes) {
      const { perSecond, most } = SNOW.cannon;
      slope.made = clamp(slope.made + (cold ? (slope.cannons ? perSecond : 0) : -perSecond) * seconds, 0, most);
      // New snow fills some of the tracks.
      if (falling > 0) slope.wear.forEach((w, i) => (slope.wear[i] = Math.max(0, w - 0.006 * falling * seconds)));
      slope.worn = slope.wear.reduce((sum, w) => sum + w, 0) / slope.wear.length;
    }
  }

  /** Makes a slope smooth from `from` meters down to its end. */
  groom(slope: SlopeState, from: number): void {
    for (let i = Math.ceil(from / STRETCH); i < slope.wear.length; i++) slope.wear[i] = 0;
    if (from <= STRETCH * 0.6) slope.wear[0] = 0;
    slope.worn = slope.wear.reduce((sum, w) => sum + w, 0) / slope.wear.length;
  }

  /** Does the groomers' whole night at once. */
  groomAll(): void {
    for (const { slope, until } of tonight(this)) this.groom(slope, until);
    this.nightDue = false;
  }

  /** Every skier scrapes a bit of the smooth snow away. */
  private scrape(guest: Guest, slope: SlopeState, before: number, now: number): void {
    const i = Math.floor(now / STRETCH);
    if (Math.floor(before / STRETCH) === i || i >= slope.wear.length) return;
    const heavy = guest.kind === 'beginner' ? 0.8 : guest.kind === 'expert' ? 1.2 : 1;
    slope.wear[i] += (1 - slope.wear[i]) * WEAR * heavy * (SLOPE_WIDTH / slope.width) * (1.6 - 0.6 * this.cover(slope));
  }

  private checkGoals(): void {
    for (const goal of GOALS) {
      if (this.goals.has(goal.id) || goal.have(this) < goal.want) continue;
      this.goals.add(goal.id);
      this.business.money += goal.reward;
      this.tell(`Goal reached: ${goal.name}. Investors give you €${Math.round(goal.reward / 1000)}k.`, 'goal');
      // One at a time, so each can be read.
      return;
    }
  }

  private countGuests(): void {
    for (const slope of this.slopes) slope.skiers = 0;
    const serving = new Map<number, number>();
    const serve = (id: number | null | undefined) => id != null && serving.set(id, (serving.get(id) ?? 0) + 1);
    for (const { doing, edge, hotel, rental, school, table } of this.everyone) {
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
    // Whoever is still at breakfast has a pass already.
    business.earn('passes', this.everyone.length * days * pass);
    const types = new Map(this.buildings.map(b => [b.id, b.type]));
    for (const { hotel, rental, school, fedBy, way } of this.everyone) {
      const paid = days * WAYS[way].spend * this.mountain.wealth;
      // A bed is used once a night, not once for each visit.
      if (hotel !== null) business.earn('rooms', (paid * HOTELS[types.get(hotel)!]!.price * LEVELS[rooms].price) / 3, hotel);
      if (rental !== null) business.earn('rental', paid * PRICES.rental, rental);
      if (school !== null) business.earn('lessons', paid * PRICES.lesson, school);
      if (fedBy !== null) business.earn('food', paid * PRICES.meal * LEVELS[food].price, fedBy);
    }
    this.snowfall(seconds);
    this.checkGoals();
    if (this.stranded > 4) this.complain({ kind: 'travel' }, (this.stranded * seconds) / MEMORY);
    const end = business.run(seconds, this.running);
    if (!end) return;
    if (end === 'helped') this.tell('You ran out of money. The bank lent you more, without interest.');
    if (end === 'rescued') this.tell('You ran out of money. The bank gave you one rescue loan. There won’t be another.');
    if (end === 'closed') this.tell('The resort is out of money and has closed.');
    const opened = this.buildings.find(b => b.opens === business.weeks);
    if (opened) this.tell('The first train arrives! The railway is open.', 'goal');
    if (business.weeks % NIGHT.every === 0) {
      if (this.slopes.length > 0) this.nightDue = true;
      else this.openAgain();
    }
    if (business.week === 1) this.weather.startWinter();
    if (business.week === 1 && end === 'fine') {
      this.seasonStart = null;
      this.seasonStart = this.save(false);
      this.tell(`Winter ${business.winter} begins.`);
    }
  }

  tell(text: string, kind: 'info' | 'goal' | 'storm' = 'info'): void {
    this.news = { text, at: this.time, kind };
  }

  private arrive(): void {
    if (this.closing) return;
    this.wakeUp();
    const { rooms, came } = this;
    const free = WAY_NAMES.map(way => Math.max(0, rooms[way] - came[way]));
    const missing = Math.min(this.demand - this.everyone.length, free.reduce((sum, n) => sum + n, 0));
    if (missing <= 0) return;
    this.arriving += Math.min(3.4, 0.25 + missing / 30) * STEP;
    while (this.arriving >= 1 && this.guests.length < CROWD.max) {
      this.arriving--;
      if (!free.some(n => n > 0)) return;
      const k = this.pick(free);
      free[k]--;
      this.welcome(WAY_NAMES[k]);
    }
  }

  private welcome(way: Way): void {
    this.arrived[way]++;
    const kind = this.pickKind();
    const hotels = this.buildings.filter(b => b.guests < this.bookings(b.type));
    const free = hotels.reduce((sum, b) => sum + this.bookings(b.type) - b.guests, 0);
    const hotel = this.random() < free / (free + (way === 'plane' ? 4 : 25)) ? hotels[this.pick(hotels.map(b => this.bookings(b.type) - b.guests))] : undefined;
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
      way,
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
    // Day guests come straight to the part of the village where their lift is.
    const start = !hotel && guest.edge?.kind === 'ride' ? guest.edge.lift.bottom : null;
    if (start && distance(start, this.village) > CROWD.bus.from) {
      const turn = this.random() * Math.PI * 2;
      guest.home = { x: start.x + Math.cos(turn) * 70, z: start.z + Math.sin(turn) * 70 };
      guest.at = { ...guest.home };
    }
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

  private complain(complaint: Complaint, weight = 1): void {
    const key = keyOf(complaint);
    const entry = this.complaints.get(key);
    if (entry) entry.weight += weight;
    else this.complaints.set(key, { complaint, weight });
  }

  /** Ends a guest's day. They walk home from the village, or are gone at once if they are somewhere else. */
  private leave(guest: Guest): void {
    guest.edge = null;
    guest.table = null;
    // Only the evening sends them home: tomorrow they go on, and make up their mind later.
    guest.stays = this.closing && this.wantsMore(guest);
    const door = this.doorOf(guest);
    if (guest.place === this.network.village) {
      guest.exit = door;
      guest.doing = 'walking';
    } else {
      guest.place = -1;
      if (guest.stays) this.sleep(guest);
    }
    if (guest.stays) return;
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
  private restaurant(place: number, from: Point): BuildingState | undefined {
    const points = this.network.places[place].points;
    const open = this.buildings.filter(
      b =>
        b.guests < (BUILDINGS[b.type].room ?? 0) &&
        ((b.type === 'restaurant' && place === this.network.village) ||
          (b.type === 'mountainRestaurant' && points.some(p => distance(p, b.at) <= MOUNTAIN_REACH + 20))),
    );
    return open.sort((a, b) => distance(a.at, from) - distance(b.at, from))[0];
  }

  /** Picks the next lift, slope or meal at the place the guest has reached. */
  private decide(guest: Guest): void {
    const { village, routes } = this.network;
    const { from, home } = routes[guest.kind];
    const options = from[guest.place];
    const goingHome = this.closing || guest.runs >= guest.runsWanted || guest.mood < MOOD.leaveBelow;
    if (guest.place === village && (goingHome || options.length === 0)) {
      if (options.length === 0 && guest.runs === 0 && !this.closing) {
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
      const table = this.restaurant(guest.place, guest.at);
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
    const ride = distance(guest.at, edge.lift.bottom);
    // Lifts at the other end of the village are less tempting.
    const wait = this.waitSeconds(this.liftOf(edge.lift)) + (ride > CROWD.bus.from ? ride / CROWD.bus.speed / CROWD.timeScale : 0);
    return best / (1 + (wait / 12) ** 2);
  }

  private liftOf(lift: Lift): LiftState {
    return lift as LiftState;
  }

  private board(): void {
    const stormy = this.weather.sky === 'storm';
    for (const lift of this.lifts) {
      lift.turn = Math.min(1, lift.turn + perSecond(lift.type) * (stormy && lift.type !== 'button' ? SNOW.stormLifts : 1) * STEP);
      if (lift.turn < 1 || lift.queue.length === 0) continue;
      const guest = lift.queue.shift()!;
      guest.doing = 'riding';
      guest.done = 0;
      lift.turn -= 1;
      lift.carried++;
    }
  }

  /** The ski buses on the road now, each with the way it drives. */
  get skiBuses(): { path: PathPoint[]; at: number }[] {
    const buses: { path: PathPoint[]; at: number; spot: Point }[] = [];
    for (const guest of this.guests) {
      const trip = guest.bus && this.trips.get(guest);
      // Guests who are at the same spot sit in the same bus.
      if (trip && trip.path && !buses.some(b => distance(b.spot, guest.at) < 30)) buses.push({ path: trip.path, at: trip.at, spot: guest.at });
    }
    return buses;
  }

  /** The bus trip a guest is on, or a new one if it is far; null if no street leads there. */
  private tripOf(guest: Guest, to: Point): Trip | null {
    const now = this.trips.get(guest);
    if (now && distance(now.to, to) < 1 && distance(now.spot, guest.at) < 60) {
      now.spot = { ...guest.at };
      return now;
    }
    this.trips.delete(guest);
    if (!this.land || distance(guest.at, to) <= CROWD.bus.from || !this.area.has(guest.at)) return null;
    const path = streetsFor(this.land).route(guest.at, to);
    const trip = { to: { ...to }, path, at: 0, spot: { ...guest.at } };
    this.trips.set(guest, trip);
    return trip;
  }

  /** Moves a guest to a place in the village or next to a lift; true once they are there. */
  private walk(guest: Guest, to: Point): boolean {
    const trip = this.tripOf(guest, to);
    if (!trip?.path) return this.stroll(guest, to);
    const length = trip.path[trip.path.length - 1].at;
    if (trip.at === 0) {
      guest.bus = false;
      const every = this.closing ? CROWD.bus.evening : CROWD.bus.every;
      if (!this.stroll(guest, trip.path[0]) || Math.floor(this.time / every) === Math.floor((this.time - STEP) / every)) return false;
    }
    if (trip.at < length) {
      guest.bus = true;
      trip.at = Math.min(length, trip.at + CROWD.bus.speed * STEP * CROWD.timeScale * (this.closing ? NIGHT.hurry.bus : 1));
      guest.at = along(trip.path, trip.at);
      return false;
    }
    guest.bus = false;
    if (!this.stroll(guest, to, true)) return false;
    this.trips.delete(guest);
    return true;
  }

  /** Moves a guest on foot; true once they are there. */
  private stroll(guest: Guest, to: Point, short = false): boolean {
    const left = distance(guest.at, to);
    // Where no street leads, a bus nobody sees helps out.
    if (!short && left > CROWD.bus.from && this.area.has(guest.at)) guest.bus = true;
    const hurry = this.closing ? NIGHT.hurry[guest.bus ? 'bus' : 'walk'] : 1;
    const stride = (guest.bus ? CROWD.bus.speed : CROWD.walk) * hurry * STEP * CROWD.timeScale;
    if (left > stride) {
      guest.at = { x: guest.at.x + ((to.x - guest.at.x) * stride) / left, z: guest.at.z + ((to.z - guest.at.z) * stride) / left };
      return false;
    }
    guest.at = { ...to };
    guest.bus = false;
    return true;
  }

  private move(guest: Guest): void {
    if (guest.exit) {
      if (!this.walk(guest, guest.exit)) return;
      guest.place = -1;
      if (guest.stays) this.sleep(guest);
      return;
    }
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
        // Everyone understands that lifts are slow in a storm.
        if (guest.waited <= patience || this.weather.sky === 'storm') return;
        guest.mood -= MOOD.queueCost * STEP;
        if (before <= patience) this.upset(guest, 0, 'This queue is taking forever.', { kind: 'queue', id: edge.lift.id });
        return;
      }
      case 'riding': {
        if (edge.kind === 'ski') return;
        const { lift } = edge;
        guest.done += LIFTS[lift.type].speed * seconds * (this.closing ? NIGHT.hurry.lift : 1);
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
        guest.done += guest.speed * seconds * (this.closing ? NIGHT.hurry.ski : 1);
        this.scrape(guest, edge.slope as SlopeState, from, edge.start + guest.done);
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
    const slope = edge.slope as SlopeState;
    const { patrolled } = this;
    const stretch = slope.wear.slice(Math.floor(edge.start / STRETCH), Math.max(1, Math.ceil(edge.end / STRETCH)));
    const wear = stretch.reduce((sum, w) => sum + w, 0) / Math.max(1, stretch.length);
    const cover = this.cover(slope);
    // Half worn is still fine to ski.
    const smooth = clamp(1.5 - wear * 1.5, 0, 1) * (0.4 + 0.6 * cover);
    const liked = GUESTS[guest.kind].likes[slope.color] ?? 0;
    const share = Math.min(1, (edge.end - edge.start) / 900);
    const known = guest.seen.has(slope.id) ? MOOD.repeat : 1;
    guest.mood += (liked * (0.65 + 0.35 * smooth) - 0.35) * MOOD.run * share * known;
    if (liked > 0.7) guest.thought = `Loved that ${slope.color} slope!`;
    else if (liked < 0.5) guest.thought = `That ${slope.color} slope was too easy for me.`;
    if (!guest.seen.has(slope.id)) {
      guest.seen.add(slope.id);
      guest.mood += MOOD.newSlope * liked;
    }
    if (cover < 0.8 && this.random() < (1 - cover) * 0.4) this.upset(guest, -0.02, 'There is grass showing on the slope.', { kind: 'snow' });
    if (wear > BUMPY && this.random() < (wear - BUMPY) * 0.8) this.upset(guest, 0, 'So many bumps. Does nobody groom this?', { kind: 'bumpy' });
    if (this.random() < (1 - patrolled) * NEEDS.accident) {
      this.upset(guest, MOOD.accident, 'I fell, and nobody came to help.', { kind: 'accident' });
    }
    if (slope.skiers * ROOM * (SLOPE_WIDTH / slope.width) > slope.length) {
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
    const things = [
      ...this.buildings.filter(b => BUILDINGS[b.type].where === 'village').map(b => ({ id: b.id, ...b.at })),
      ...this.lifts.map(l => ({ id: l.id, ...l.bottom })),
    ].sort((a, b) => a.id - b.id);
    this.area = new VillageArea(this.village, this.terrain.size, this.land, things.map(({ x, z }) => ({ x, z, radius: VILLAGE_GROWS })));
    this.network = buildNetwork(this.village, this.lifts, this.slopes, p => this.area.has(p));
    this.running = [
      ...this.lifts.map(({ id, type, price }) => ({ id, staff: LIFT_COSTS[type].staff, power: LIFT_COSTS[type].power, upkeep: price * RUNNING.upkeep })),
      ...this.slopes.map(({ id, length, width, cannons }) => ({
        id, staff: 0, power: cannons ? Math.round(length * SNOW.cannon.powerPerMeter) : 0, upkeep: length * RUNNING.slopePerMeter * (width / SLOPE_WIDTH),
      })),
      ...this.buildings.map(({ id, type, price }) => ({ id, staff: BUILDINGS[type].staff, power: BUILDINGS[type].power, upkeep: price * RUNNING.upkeep, transport: type === 'station' ? TRAIN.weeklyCost : 0 })),
      ...(['bus', 'plane'] as const).map((way, i) => ({ id: -1 - i, staff: 0, power: 0, upkeep: 0, transport: this.mountain.contracts[way][this.contracts[way] - 1]?.weekly ?? 0 })),
    ];
    const standing = new Set(this.buildings.map(b => b.id));
    const edges = GUEST_KINDS.map(kind => this.network.routes[kind].from.flat());
    for (const guest of this.everyone) {
      for (const role of ['hotel', 'rental', 'school', 'fedBy'] as const) {
        if (guest[role] !== null && !standing.has(guest[role])) guest[role] = null;
      }
      if (guest.exit || guest.stays) continue;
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
    if (nearest < 0) {
      guest.place = -1;
      this.leave(guest);
    }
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
      slopes: this.slopes.map(({ id, name, price, points, width, wear, cannons, made }) => ({ id, name, price, points, width, wear: wear.map(w => Math.round(w * 1000) / 1000), cannons, made })),
      buildings: this.buildings.map(({ id, name, price, type, at, turn, style, opens }) => ({ id, name, price, type, at, turn, style, ...(opens === undefined ? {} : { opens }) })),
      weather: this.weather.save(),
      contracts: { ...this.contracts },
      rail: this.railPoints,
      goals: [...this.goals],
      arrived: { ...this.arrived },
      nightDue: this.nightDue,
      ...(this.land ? { village: this.village } : {}),
      ...(live ? { live: this.saveLive() } : {}),
      ...(this.seasonStart ? { seasonStart: this.seasonStart } : {}),
    };
  }

  private saveLive(): Live {
    const { elapsed, now, items, lastItems } = this.business;
    const pack = ({ edge, table, seen, ...rest }: Guest): SavedGuest => ({
      ...rest,
      edge: edge && { kind: edge.kind, id: thingOf(edge), start: startAt(edge), to: edge.to },
      table: table?.id ?? null,
      seen: [...seen],
    });
    return {
      time: this.time,
      elapsed,
      now: { ...now },
      items: [...items],
      lastItems: [...lastItems],
      complaints: [...this.complaints.values()].map(({ complaint, weight }) => ({ complaint, weight })),
      guests: this.guests.filter(g => !g.stays).map(pack),
      asleep: [...this.asleep, ...this.guests.filter(g => g.stays)].map(pack),
      queues: this.lifts.map(l => [l.id, l.queue.map(g => g.id)]),
    };
  }

  /** Rebuilds a saved resort. Throws if the data makes no sense. */
  static load(terrain: Terrain, village: Point, seed: number, saved: Saved, place: { mountain: Mountain; land: Land } | null = null): Resort {
    if (saved.version !== 1) throw new Error('Unknown save version');
    const resort = new Resort(terrain, village, seed, saved.mode, place);
    const { business } = resort;
    Object.assign(business, structuredClone(saved.business));
    if (![business.money, business.loan, business.weeks, business.campaign, business.prices.pass, saved.left].every(Number.isFinite)) {
      throw new Error('Broken numbers in the save');
    }
    resort.mood = saved.mood === null ? null : clamp(Number(saved.mood), 0, 1);
    resort.left = saved.left;
    resort.built = { ...saved.built };
    // Saves from before a cost existed don't have a line for it.
    if (business.last) business.last = { ...emptyBooks(), ...business.last };
    if (saved.weather) resort.weather.restore(saved.weather);
    if (saved.contracts) {
      for (const way of ['bus', 'plane'] as const) resort.contracts[way] = clamp(Math.floor(saved.contracts[way]) || 0, 0, resort.mountain.contracts[way].length);
    }
    if (saved.rail && saved.rail.length > 1) resort.layRail(saved.rail);
    for (const goal of saved.goals ?? []) resort.goals.add(goal);
    Object.assign(resort.arrived, saved.arrived);
    resort.nightDue = saved.nightDue ?? false;
    const ids = [...saved.lifts, ...saved.slopes, ...saved.buildings, ...(saved.live?.guests ?? []), ...(saved.live?.asleep ?? [])].map(o => o.id ?? 0);
    resort.nextId = ids.reduce((high, id) => Math.max(high, id), 0) + 1;
    for (const { type, bottom, top, id, ...rest } of saved.lifts) {
      const plan = planLift(terrain, type, bottom, top);
      if (!plan.problem) resort.lifts.push({ ...plan, ...rest, id: id ?? resort.nextId++, queue: [], turn: 0, clock: 0 });
    }
    for (const { points, id, width, wear, cannons = false, made = 0, ...rest } of saved.slopes) {
      const plan = planSlope(terrain, points, clamp(width ?? SLOPE_WIDTH, WIDTHS.min, WIDTHS.max));
      if (!plan.problem) resort.slopes.push({ ...plan, ...rest, id: id ?? resort.nextId++, skiers: 0, ...resort.wearOf(plan.length, wear), cannons, made });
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
    Object.assign(business, { elapsed: live.elapsed, now: { ...emptyBooks(), ...live.now }, items: new Map(live.items), lastItems: new Map(live.lastItems) });
    for (const entry of live.complaints) this.complaints.set(keyOf(entry.complaint), entry);
    const edges = Object.fromEntries(
      GUEST_KINDS.map(kind => [kind, [...network.routes[kind].from.flat(), ...network.routes[kind].home].filter(e => e != null)]),
    ) as Record<GuestKind, Edge[]>;
    for (const { edge, table, seen, ...rest } of live.guests) {
      const way = edge && edges[rest.kind].find(e => e.kind === edge.kind && thingOf(e) === edge.id && Math.abs(startAt(e) - edge.start) < 1 && e.to === edge.to);
      const eats = this.buildings.find(b => b.id === table) ?? null;
      // A guest whose way can't be found has gone home.
      if (way || eats) this.guests.push({ ...rest, way: rest.way ?? 'car', edge: way ?? null, table: eats, seen: new Set(seen) });
    }
    this.asleep = (live.asleep ?? []).map(({ seen, ...rest }) => ({ ...rest, edge: null, table: null, exit: undefined, seen: new Set(seen) }));
    const byId = new Map(this.guests.map(g => [g.id, g]));
    for (const [id, waiting] of live.queues) {
      const lift = this.lifts.find(l => l.id === id);
      if (lift) lift.queue = waiting.flatMap(g => byId.get(g) ?? []);
    }
    this.countGuests();
  }
}
