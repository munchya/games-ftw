import { seeded } from '../../../shared/random';
import { JOIN_RAIL, PARKING, TRAIN, type Way, WAY_NAMES, WAYS } from '../data/travel';
import { NIGHT, SKIES, SNOW, WEAR } from '../data/weather';
import { ADDS, BASICS, BUILDINGS, type BuildingType, HOTELS, MOUNTAIN_REACH, VILLAGE_GROWS } from '../data/buildings';
import { BOARD, boards, CROWD, enjoys, FALL, GUEST_KINDS, type GuestKind, GUESTS, MOOD, NEEDS } from '../data/guests';
import { AVALANCHE, POWDER, REPAIR, TOUR } from '../data/hazards';
import { LIFT_TYPES, LIFTS, type LiftType } from '../data/lifts';
import { CLOSURE, type FavorKind } from '../data/patrol';
import { KOPAONIK, type Mountain, OLD_VILLAGE } from '../data/mountains';
import {
  CAMPAIGN, DAY_GUESTS, WEEKS_IN_WINTER, LAND_COSTS, LEVELS, LIFT_COSTS, type ModeName, PRICES, RESALE, RUNNING, SERVICE, SKI_DAYS, SLOPE_COST_PER_METER, WEEK,
} from '../data/money';
import { type BuiltUse, PARK_COST_PER_METER, SLEDGE, SLOPE_WIDTH, USES, WIDENED, WIDTHS } from '../data/slopes';
import { STREET } from '../data/street';
import { NORDIC, TRAIL } from '../data/trail';
import { VillageArea } from './area';
import { type BuildingPlan, planBuilding } from './building';
import { OLD_HOUSE } from '../data/footprints';
import { ROLE_NAMES, type Role, ROLES, type Skill } from '../data/crew';
import { CHALLENGES } from '../data/challenges';
import { type ChallengeState, judge, mountainFor } from './challenge';
import { addWeek, KEPT, mended, newSeason, resumeSeason, type Review, review, type Season } from './season';
import { type Books, Business, emptyBooks, type Item, type Running } from './business';
import { Events, type SavedEvents } from './events';
import { CHEERS } from '../data/events';
import { LEVEL_NAMES, type LevelName, LEVELS as RACES, type RaceKind } from '../data/race';
import { SHOW } from '../data/tricks';
import type { Best } from './race';
import { fits, fullness, pressure } from './crowding';
import { GOALS } from './goals';
import { Groups, type SavedGroups } from './groups';
import { EVENING_OUT, type GroupId, GROUPS, PICKY } from '../data/groups';
import { changesNearby, isRated, kindsAround, rateSpot, type Spot } from './spots';
import { tonight } from './grooming';
import { type Land, pointsOf, type Work, type Gone, type House } from './land';
import { liftClash, type LiftPlan, planLift } from './lift';
import { buildNetwork, closest, type Edge, type Lift, type Network, type Routes, routesWithout, type Slope } from './network';
import { Patrol, type Spot as Crossing } from './patrol';
import { School } from './school';
import { above, type PowderLine, powderLines, slideFrom } from './powder';
import { lotsAlong, neededFor, type OwnStreet, streetAround, type StreetPlan, withStreets } from './lanes';
import { goneFrom, type Layout, layoutOf, type Lot, standingOf } from './layout';
import { boxAt, boxOf, overlap } from './footprint';
import { findRoad, wayOut } from './road';
import { along, type PathPoint, planSlope, type SlopePlan, smoothPath } from './slope';
import { type Memory, remember } from './stories';
import { distance, type Point, type Terrain } from './terrain';
import { footpathsFor, streetsFor } from './streets';
import { planTrail, runsAlong, type TrailPlan } from './trail';
import { Walks } from './walks';
import { type SavedWeather, Weather } from './weather';

export const STEP = 1 / 60;

export type Complaint =
  | { kind: 'queue' | 'crowded'; id: number }
  | { kind: 'noSlopes'; guest: GuestKind }
  | { kind: 'fewSlopes' | 'hungry' | 'rental' | 'bumpy' | 'accident' | 'price' | 'snow' | 'travel' | 'avalanche' | 'stopped' };

export interface Guest {
  id: number;
  kind: GuestKind;
  doing: 'walking' | 'queuing' | 'riding' | 'skiing' | 'eating' | 'touring';
  /** Meters skied on each slope, by its id, since they last took a lift. */
  skied?: Record<number, number>;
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
  /** What they will tell at home. */
  diary: Memory[];
  /** Seconds until they are back on their feet after a fall. */
  fallen?: number;
  /** They can't ski on, and wait for ski patrol, have them there, or lie on their sled. */
  hurt?: 'waiting' | 'helped' | 'sled';
  /** They stand at the edge of the slope because of something small. */
  stopped?: FavorKind;
  /** They came to walk up the mountain on touring skis. */
  tour?: boolean;
  /** Who they are. Left out for weekenders. */
  group?: GroupId;
  /** The bar and the spa they go to in the evening, by id. */
  evenings?: number[];
}

/** Loose snow on its way down. */
export interface Slide {
  path: Point[];
  /** When it broke loose. */
  time: number;
  /** Set off from the air. */
  helicopter: boolean;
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
  /** 0 is new, 1 is worn out. */
  age: number;
  /** Seconds until it runs again, or null while it runs. */
  broken: number | null;
  /** The repair crew is on the way or at work. */
  crew: boolean;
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
  use: BuiltUse | 'trail';
  /** Seconds of ski patrol work until it is safe again; 0 is open. */
  closed: number;
  /** Runs skied on it, this week first and then the weeks before. */
  runs: number[];
  /** The player's best race of each kind on it. */
  best?: Partial<Record<RaceKind, Best>>;
  /** The player's medals, by kind and level of the race. */
  cups?: Cups;
  /** The player's best run through it as a snow park. */
  show?: { score: number; trick: string };
}

/** A cross-country trail: a loop with a start in the village. It is groomed, worn and raced on like a slope. */
export type TrailState = SlopeState & Pick<TrailPlan, 'climb' | 'lowest'> & { use: 'trail' };
const isNordic = ({ group }: Guest): boolean => group === 'nordic';
const isTrail = (slope: SlopeState): slope is TrailState => slope.use === 'trail';
/** Whether a lift station here would stand on a trail, or so close that skiers run into it. */
const onTrail = (path: PathPoint[], station: Point): boolean => closest(path, station).away < TRAIL.width / 2 + TRAIL.station;

/** 1 is gold. The prize is paid once a winter; a better medal pays the rest. `now` is the best one of that winter. */
export type Cups = Record<string, { rank: number; winter: number; paid: number; now?: number }>;
export const cupKey = (kind: RaceKind, level: LevelName): string => `${kind}-${level}`;
/** The medal of a snow park. */
export const PARK_CUP = 'park';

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

export interface StreetState extends Owned, OwnStreet {
  /** The week it was built. */
  since: number;
}

/** Weeks for which runs are counted. */
export const RUN_WEEKS = 4;
/** Meters on a slope that make it a run. */
const RUN_COUNTS = 100;
const weekly = (runs?: number[]): number[] =>
  runs?.length && runs.every(n => Number.isFinite(n) && n >= 0) ? runs.slice(0, RUN_WEEKS) : [0];

/** What gets written to the browser's storage. */
export interface Saved {
  version: 1;
  mode: ModeName;
  business: Pick<Business, 'money' | 'loan' | 'rescue' | 'prices' | 'campaign' | 'weeks' | 'last'>;
  mood: number | null;
  left: number;
  built: { lifts: number; slopes: number; trails?: number; streets?: number };
  // Ids are missing in saves from the first version.
  lifts: { id?: number; name: string; price: number; type: LiftType; bottom: Point; top: Point; carried: number; age?: number; broken?: number | null; crew?: boolean }[];
  /** Whether slopes already have their newer, larger widths. */
  wide?: boolean;
  /** Whether buildings already stand in line with their streets. */
  lined?: boolean;
  slopes: { id?: number; name: string; price: number; points: Point[]; width?: number; wear?: number[]; cannons?: boolean; made?: number; use?: BuiltUse; closed?: number; runs?: number[]; best?: SlopeState['best']; cups?: Cups; show?: SlopeState['show'] }[];
  /** Missing in saves from before there were cross-country trails. */
  trails?: { id: number; name: string; price: number; points: Point[]; wear: number[]; runs: number[]; best?: SlopeState['best']; cups?: Cups }[];
  buildings: { id?: number; name: string; price: number; type: BuildingType; at: Point; turn: number; style?: number; opens?: number }[];
  /** Missing in saves from before the player could build streets. */
  streets?: { id: number; name: string; price: number; points: Point[]; since: number }[];
  weather?: SavedWeather;
  contracts?: { bus: number; plane: number };
  rail?: Point[] | null;
  goals?: string[];
  /** Missing in saves from before there were groups of guests. */
  groups?: SavedGroups;
  arrived?: Record<Way, number>;
  nightDue?: boolean;
  events?: SavedEvents;
  crew?: Partial<Record<Role, string>>;
  season?: Season;
  winters?: Review[];
  challenge?: ChallengeState;
  offPiste?: boolean;
  offRuns?: number[];
  /** Slopes made safe since the danger rose. */
  safe?: number[] | null;
  /** Missing in saves from before the maps had real roads and houses. */
  village?: Point;
  /** Everything that was going on at that moment. A resort can also be opened without it. */
  live?: Live;
  seasonStart?: Saved;
}

type SavedGuest = Omit<Guest, 'edge' | 'table' | 'seen' | 'diary'> & {
  diary?: Memory[];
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
  /** Who is hurt, and where. */
  hurt?: ReturnType<Patrol['save']>;
  /** Guests waiting at each lift, in order. */
  queues: [number, number[]][];
}

const thingOf = (edge: Edge): number => (edge.kind === 'ski' ? edge.slope.id : edge.lift.id);
const startAt = (edge: Edge): number => (edge.kind === 'ski' ? edge.start : 0);

/** Skiers a lift can pick up every second. */
export const perSecond = (type: LiftType): number => ((LIFTS[type].capacity / 3600) * CROWD.loading) / CROWD.each;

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
/** Meters that a building of an older save may move to stand in line. */
const LINE_UP = 45;

interface Trip {
  to: Point;
  /** Null if no street leads there. */
  path: PathPoint[] | null;
  /** Meters driven. */
  at: number;
  /** Where the guest was last, to notice a trip that was given up. */
  spot: Point;
}
/** A way on foot. */
interface Stroll {
  to: Point;
  way: Point[];
  /** The point of it that comes next. */
  next: number;
  spot: Point;
  /** What it leads around: new buildings need another way. */
  walks: Walks;
}

export class Resort {
  readonly lifts: LiftState[] = [];
  readonly slopes: SlopeState[] = [];
  /** Cross-country trails. No lift leads to them, so they stay out of the network. */
  readonly trails: TrailState[] = [];
  /** Runs off the slopes, week by week like those on each slope. */
  offRuns = [0];
  readonly buildings: BuildingState[] = [];
  /** Streets the player added to the village. */
  readonly streets: StreetState[] = [];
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
  readonly events: Events;
  /** Who is in charge of what, by the id of the person. */
  crew: Partial<Record<Role, string>> = {};
  /** This winter so far, and all that are over, the last one at the end. */
  season: Season;
  winters: Review[] = [];
  /** A winter that has just ended, until the player has seen it. */
  over: Review | null = null;
  challenge: ChallengeState | null = null;
  /** The week in which the player last skied where guests could see it. */
  private seen = -1;
  /** Whether guests may ski off the slopes. */
  offPiste = true;
  /** What guests can use now, without closed slopes. */
  open: Record<GuestKind, Routes>;
  /** Loose snow sliding down, for showing it. */
  slides: Slide[] = [];
  /** The guest the player looks at, who is remembered after leaving. */
  watched: number | null = null;
  farewell: { guest: Guest; stars: number } | null = null;
  /** Slopes made safe since the danger rose, or null while there is none. */
  private safe: Set<number> | null = null;
  private lines: { version: number; all: PowderLine[] } | null = null;
  private readonly parties = new Map<number, { line: PowderLine; until: number; left: number }>();
  private nextTour = 0;
  /** Chance for everything that came later, so older parts of the game keep theirs. */
  private readonly luck: () => number;
  /** Its own dice, so that a fall changes nothing else. */
  private readonly slips: () => number;
  /** Their own dice for the groups of guests, too. */
  private readonly faces: () => number;
  /** And for cross-country skiers. */
  private readonly tracks: () => number;
  private nordicArriving = 0;
  readonly groups: Groups;
  readonly patrol: Patrol;
  readonly school: School;
  /** How good the place of each building is, by its id. */
  private spots = new Map<number, Spot>();
  /** How many different places are on the street of each building. */
  private kinds = new Map<number, number>();
  private readonly trips = new WeakMap<Guest, Trip>();
  private readonly strolls = new WeakMap<Guest, Stroll>();
  private around: { version: number; standing: Set<Lot>; walks: Walks | null; gone: Gone | null } | null = null;
  private readonly random: () => number;
  private readonly complaints = new Map<string, { complaint: Complaint; weight: number }>();
  private nextId = 1;
  private arriving = 0;
  /** Guests who have gone home. */
  private left = 0;
  private built = { lifts: 0, slopes: 0, trails: 0, streets: 0 };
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
    this.luck = seeded(seed + 501);
    this.slips = seeded(seed + 907);
    this.faces = seeded(seed + 1303);
    this.tracks = seeded(seed + 1709);
    this.groups = new Groups(this);
    this.patrol = new Patrol(this, seeded(seed + 2203), seeded(seed + 2609));
    this.school = new School(this, seeded(seed + 3011));
    this.events = new Events(this);
    this.business = new Business(mode);
    this.business.wageLevel = this.mountain.costs;
    this.business.prices.pass = Math.round((this.business.prices.pass * this.mountain.wealth) / 2) * 2;
    this.weather = new Weather(mode, seed, terrain.height(village.x, village.z) + 120, this.mountain);
    const home = this.mountain.village;
    // The real road leads to the real village; anywhere else it finds its own way.
    this.road = this.land && home.x === village.x && home.z === village.z ? smoothPath([village, ...pointsOf(this.land.map.road).slice(1)]) : findRoad(terrain, village);
    this.network = buildNetwork(village, [], []);
    this.open = this.network.routes;
    this.area = new VillageArea(village, terrain.size, this.land);
    this.season = newSeason(this);
    this.seasonStart = this.save(false);
  }

  /** Everything the groomers look after: slopes and trails. */
  get groomed(): SlopeState[] {
    return [...this.slopes, ...this.trails];
  }
  /** A slope or a trail. */
  runOf(id: number): SlopeState | undefined {
    return this.slopes.find(s => s.id === id) ?? this.trails.find(t => t.id === id);
  }

  // The people in charge

  /** What the people in charge change about something, or undefined. */
  skill(what: keyof Skill): number | undefined {
    for (const role of ROLE_NAMES) {
      const id = this.crew[role];
      const value = id && ROLES[role].bosses.find(b => b.id === id)?.skill[what];
      if (value) return value;
    }
    return undefined;
  }

  /** Puts someone in charge, or nobody. Returns the problem, or null once it is done. */
  hire(role: Role, id: string | null): string | null {
    const { bosses, needs } = ROLES[role];
    if (id === null) delete this.crew[role];
    else if (!bosses.some(b => b.id === id)) return 'Nobody has that name';
    else if (needs && this.count(needs) === 0) return `Build a ${BUILDINGS[needs].name.toLowerCase()} first`;
    else this.crew[role] = id;
    this.countRunning();
    return null;
  }

  // The player on skis

  /** The hardest race the player may enter: a medal opens the next one. */
  unlocked(level: LevelName): boolean {
    const i = LEVEL_NAMES.indexOf(level);
    return i === 0 || this.groomed.some(s => Object.entries(s.cups ?? {}).some(([key]) => LEVEL_NAMES.findIndex(l => key.endsWith(`-${l}`)) >= i - 1));
  }

  /** How many gold, silver and bronze medals the player has. */
  get medals(): [number, number, number] {
    const all: [number, number, number] = [0, 0, 0];
    for (const { cups } of this.groomed) for (const { rank } of Object.values(cups ?? {})) all[rank - 1]++;
    return all;
  }

  /** The player came first, second or third. Returns the prize in euros. */
  award(slope: SlopeState, kind: RaceKind, level: LevelName, rank: number): number {
    return this.medal(slope, cupKey(kind, level), RACES[level].prizes, rank);
  }
  /** The same for a run through a snow park. Gold makes it famous. */
  awardPark(slope: SlopeState, rank: number): number {
    const famous = this.famousPark !== null;
    const prize = this.medal(slope, PARK_CUP, SHOW.prizes, rank);
    if (!famous && this.famousPark) this.tell(`The snow park on ${slope.name} is famous! More good skiers and snowboarders come until the winter ends.`, 'goal');
    return prize;
  }
  /** A snow park where the player won gold this winter. */
  get famousPark(): SlopeState | null {
    return this.slopes.find(s => s.use === 'park' && s.cups?.[PARK_CUP]?.now === 1 && s.cups[PARK_CUP].winter === this.business.winter && !this.network.problems.has(s.id)) ?? null;
  }

  private medal(slope: SlopeState, key: string, prizes: [number, number, number], rank: number): number {
    const { winter } = this.business;
    const cups = (slope.cups ??= {});
    const old = cups[key];
    const worth = Math.round((prizes[rank - 1] * this.mountain.wealth) / 1000) * 1000;
    const paid = old?.winter === winter ? old.paid : 0;
    const prize = Math.max(0, worth - paid);
    if (prize > 0) {
      this.season.medals[rank - 1]++;
      this.business.earn('events', prize, slope.id);
      this.talk();
    }
    cups[key] = { rank: Math.min(rank, old?.rank ?? 3), winter, paid: Math.max(paid, worth), now: Math.min(rank, old?.winter === winter ? (old.now ?? 3) : 3) };
    judge(this);
    return prize;
  }

  /** People talk about the player's new record. Returns whether that is news. */
  record(): boolean {
    this.season.records++;
    return this.talk();
  }
  /** The player won a medal. Returns for how many weeks more guests come, or 0 if people already talk about something as large. */
  cheer(level: LevelName): number {
    return this.talk(CHEERS[level]) ? CHEERS[level].weeks : 0;
  }
  private talk({ draw, weeks, reputation } = CHEERS.village): boolean {
    const { events } = this;
    const news = events.buzz === 0 || draw > events.loud;
    if (news) this.reputation(reputation);
    // Something smaller neither makes the talk louder nor longer than it would be on its own.
    events.loud = events.buzz === 0 ? draw : Math.max(events.loud, draw);
    events.buzz = Math.max(events.buzz, weeks);
    return news;
  }

  /** Guests like to see the boss on the slopes, but not more than once a week. */
  greet(): boolean {
    if (this.seen === this.business.weeks) return false;
    this.seen = this.business.weeks;
    this.reputation(0.006);
    return true;
  }

  groomCost({ length, width }: Pick<SlopeState, 'length' | 'width'>): number {
    return this.priced(4000 + 6 * length * (width / SLOPE_WIDTH));
  }
  /** Sends a groomer at once instead of at night. */
  groomNow(id: number): string | null {
    const slope = this.runOf(id);
    if (!slope) return 'This slope is gone';
    if (!this.business.buy(this.groomCost(slope))) return 'Not enough money';
    this.groom(slope, 0);
    return null;
  }

  /** As if nobody had groomed a slope for a long time. */
  ruin(slope: SlopeState, wear: number): void {
    slope.wear.fill(wear);
    slope.worn = wear;
  }

  beginSeason(): void {
    this.season = newSeason(this);
    this.seasonStart = null;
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
  slopeCost({ length, steepest, width, work }: Pick<SlopePlan, 'length' | 'steepest' | 'width'> & { work?: Work | null }, use: BuiltUse = 'ski'): number {
    return this.priced(SLOPE_COST_PER_METER * length * (1 + steepest) * (width / SLOPE_WIDTH) + (use === 'park' ? PARK_COST_PER_METER * length : 0) + this.landCost(work));
  }

  /** Trails are narrow and follow the ground, so there is less to build. */
  trailCost({ length, work }: Pick<TrailPlan, 'length' | 'work'>): number {
    const land = work && { ...work, roads: work.roads * TRAIL.crossing, streams: work.streams * TRAIL.crossing };
    return this.priced(TRAIL.costPerMeter * length + this.landCost(land));
  }

  buildingCost(type: BuildingType, work?: Work | null): number {
    const joined = type === 'station' && this.mountain.railNear ? JOIN_RAIL : 1;
    return this.priced(BUILDINGS[type].cost * joined + this.landCost(work));
  }

  private priced(cost: number): number {
    return Math.round((cost * this.business.mode.costs * this.mountain.costs) / 1000) * 1000;
  }

  get staff(): { used: number; room: number } {
    return { used: this.sum('staff'), room: BASICS.staff + this.count('housing') * ADDS.staff + this.homesUp() * STREET.staff };
  }
  /** Small houses that stand along the player's streets, where staff live. Only those of one street with `id`. */
  homesUp(id?: number): number {
    if (this.streets.length === 0) return 0;
    const { standing } = this;
    return this.streets.reduce((sum, s) => sum + (id === undefined || s.id === id ? s.lots.reduce((n, l) => n + (standing.has(l) ? 1 : 0), 0) : 0), 0);
  }
  /** How many of them a building would replace. */
  replaces(type: BuildingType, { at, turn }: Pick<BuildingPlan, 'at' | 'turn'>): number {
    const box = boxOf({ type, style: this.nextStyle(type), at, turn });
    const { standing } = this;
    return this.streets.reduce((sum, s) => sum + s.lots.filter(l => standing.has(l) && overlap(box, boxAt(OLD_HOUSE, l.at, l.turn), 1)).length, 0);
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
    if (house) return `The ${house.name.toLowerCase()} is in the way`;
    return liftClash(this.lifts, a, b) ?? (this.trails.some(t => [a, b].some(p => onTrail(t.path, p))) ? 'A trail is in the way' : null);
  }

  planLift(type: LiftType, a: Point, b: Point): LiftPlan {
    const plan = planLift(this.terrain, type, a, b, this.land);
    const { staff, power } = LIFT_COSTS[type];
    return { ...plan, problem: plan.problem ?? this.liftBlocked(a, b) ?? this.refusal(this.liftCost(plan), staff, power) };
  }

  /** Between houses a slope only gets as wide as there is room for, so its width can be less than asked. */
  planSlope(points: Point[], width = SLOPE_WIDTH, use: BuiltUse = 'ski'): SlopePlan {
    const asked = this.fixedSlope(points, width, use);
    if (use === 'sledge' || !asked.problem?.endsWith('in the way')) return asked;
    for (let less = width - WIDTHS.step; less >= WIDTHS.min; less -= WIDTHS.step) {
      const plan = this.fixedSlope(points, less, use);
      if (!plan.problem?.endsWith('in the way')) return plan;
    }
    return asked;
  }

  private fixedSlope(points: Point[], width: number, use: BuiltUse): SlopePlan {
    const plan = planSlope(this.terrain, points, use === 'sledge' ? SLEDGE.width : width, this.land);
    const steep = use === 'sledge' && plan.steepest > SLEDGE.steepest ? 'Too steep for sledges, try going around' : null;
    return { ...plan, problem: plan.problem ?? steep ?? this.blocked(plan) ?? this.besideTrail(plan) ?? this.refusal(this.slopeCost(plan, use), 0, 0) };
  }

  planTrail(points: Point[]): TrailPlan {
    const plan = planTrail(this.terrain, points, p => this.area.has(p), this.land);
    if (plan.path.length === 0) return plan;
    const { path } = plan;
    const slope = this.slopes.some(s => runsAlong(path, s.path, s.width / 2)) ? 'A slope is in the way' : null;
    const square = closest(path, this.village).away < TRAIL.square ? 'The village square is in the way' : null;
    const station = this.lifts.some(l => [l.bottom, l.top].some(p => onTrail(path, p))) ? 'A lift station is in the way' : null;
    return { ...plan, problem: plan.problem ?? square ?? station ?? this.blocked(plan) ?? slope ?? this.besideTrail(plan) ?? this.refusal(this.trailCost(plan), 0, 0) };
  }

  /** Anything may cross a trail, but not take its place. */
  private besideTrail({ path, width }: Pick<SlopePlan, 'path' | 'width'>): string | null {
    return this.trails.some(t => runsAlong(t.path, path, (width + t.width) / 2)) ? 'A trail is in the way' : null;
  }

  /** A railway from the station that keeps away from what has been built. */
  private findRail(at: Point): PathPoint[] {
    const lines = [this.road.filter(p => p.at > 80), ...this.groomed.map(s => s.path)];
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

  /** The streets and old houses the village had when the player came. */
  get oldLayout(): Layout {
    return layoutOf(this.terrain, this.village, this.road, this.land);
  }
  /** The same with the streets that the player built since. */
  get layout(): Layout {
    return withStreets(this.oldLayout, this.streets);
  }

  /** What is left of the old village. */
  get standing(): ReadonlySet<Lot> {
    if (this.around?.version !== this.version) this.around = { version: this.version, standing: standingOf(this.layout, this), walks: null, gone: null };
    return this.around!.standing;
  }

  /** Tells which houses of the map had to make way. */
  get gone(): Gone {
    void this.standing;
    if (!this.around!.gone) {
      const [goes, known] = [goneFrom(this), new Map<House, boolean>()];
      this.around!.gone = house => {
        let gone = known.get(house);
        if (gone === undefined) known.set(house, (gone = goes(house)));
        return gone;
      };
    }
    return this.around!.gone;
  }

  /** Ways on foot around all houses. */
  get walks(): Walks {
    const { standing } = this;
    return (this.around!.walks ??= new Walks({ village: this.village, land: this.land, road: this.road, layout: this.layout, standing, groomed: this.groomed, streets: this.streets, buildings: this.buildings }));
  }

  streetCost({ length, work, houses = [] }: Pick<StreetPlan, 'length'> & { work?: Work | null; houses?: StreetPlan['houses'] }): number {
    return this.priced(STREET.perMeter * length + this.landCost(work) + houses.reduce((sum, h) => sum + h.w * h.d * Math.max(1, h.floors) * STREET.house, 0));
  }

  planStreet(points: Point[]): StreetPlan {
    const plan = streetAround(points, this);
    return { ...plan, problem: plan.problem ?? this.refusal(this.streetCost(plan), 0, 0) };
  }

  addStreet(points: Point[]): StreetPlan {
    const plan = this.planStreet(points);
    const price = this.streetCost(plan);
    if (!plan.problem && this.business.buy(price)) {
      this.pave(plan.points, { id: this.nextId++, name: `Street ${++this.built.streets}`, price, since: this.business.weeks });
      this.changed();
    }
    return plan;
  }

  private pave(points: Point[], rest: Owned & { since: number }): void {
    const path = smoothPath(points);
    const street: StreetState = { ...rest, points, path, half: STREET.half, main: false, length: path[path.length - 1].at, lots: lotsAlong(path, this), homes: 0 };
    street.homes = this.homesBy(street);
    this.streets.push(street);
  }

  /** How many of the houses along a street are finished. */
  private homesBy({ lots, since }: StreetState): number {
    return Math.floor(lots.length * clamp((this.business.weeks - since) / STREET.weeks, 0, 1));
  }

  planBuilding(type: BuildingType, at: Point): BuildingPlan {
    const plan = planBuilding(this.terrain, type, at, this, this.nextStyle(type));
    if (type === 'station' && this.buildings.some(b => b.type === type)) plan.problem ??= 'One station is enough';
    const group = this.groups.lockedBy(type);
    if (group) plan.problem = `You can build this once ${GROUPS[group].name.toLowerCase()} come`;
    const { staff, power } = BUILDINGS[type];
    // Housing and power stations have to stay possible when staff or power has run out.
    const needs = type === 'housing' || type === 'power' ? [0, 0] : [staff, power];
    // Those who lived in small houses there need another home.
    const homeless = needs[0] > 0 && !plan.problem ? this.replaces(type, plan) * STREET.staff : 0;
    return { ...plan, problem: plan.problem ?? this.refusal(this.buildingCost(type, plan.work), needs[0] + homeless, needs[1]) };
  }

  /** How good a place would be for a building, and what that changes for its neighbors. */
  spotAt(type: BuildingType, at: Point): { spot: Spot | null; nearby: { id: number; at: Point; by: number }[] } {
    const { harm } = this.business.mode;
    return { spot: isRated(type) ? rateSpot(type, at, this, harm, undefined, this.nextStyle(type)) : null, nearby: changesNearby(type, at, this, harm, this.nextStyle(type)) };
  }

  /** How good the place of a building is, or null if that doesn't matter for it. */
  spotOf(id: number): Spot | null {
    return this.spots.get(id) ?? null;
  }

  private rateSpots(): void {
    this.spots = new Map(this.buildings.filter(b => isRated(b.type)).map(b => [b.id, rateSpot(b.type, b.at, this, this.business.mode.harm, b.id, b.style)]));
    this.kinds = new Map(this.buildings.map(b => [b.id, kindsAround(b.type, b.at, this, b.id, b.style)]));
  }
  /** The most different places there are together on any street. */
  get liveliest(): number {
    return Math.max(0, ...this.kinds.values());
  }
  /** The same for one of the player's streets. */
  livelyOf(id: number): number {
    const path = this.streets.find(s => s.id === id)?.path;
    return path ? Math.max(0, ...this.buildings.map(b => kindsAround(b.type, b.at, this, b.id, b.style, path))) : 0;
  }

  addLift(type: LiftType, a: Point, b: Point): LiftPlan {
    const plan = this.planLift(type, a, b);
    const price = this.liftCost(plan);
    if (!plan.problem && this.business.buy(price)) {
      this.lifts.push({ ...plan, id: this.nextId++, name: `Lift ${++this.built.lifts}`, price, queue: [], turn: 0, carried: 0, clock: 0, age: 0, broken: null, crew: false });
      this.changed();
    }
    return plan;
  }

  // Looking after lifts

  /** The better kinds a lift can be turned into, where it stands. */
  betterThan({ type }: Pick<LiftState, 'type'>): LiftType[] {
    return LIFT_TYPES.slice(LIFT_TYPES.indexOf(type) + 1);
  }

  /** The new lift, minus what the old one is still worth. */
  upgradeCost(lift: LiftState, type: LiftType): number {
    return Math.max(50_000, this.liftCost({ ...lift, type, work: null }) - Math.round((lift.price * RESALE) / 1000) * 1000);
  }

  /** Turns a lift into a better kind. Returns the problem, or null once it is done. */
  upgradeLift(id: number, type: LiftType): string | null {
    const lift = this.lifts.find(l => l.id === id);
    if (!lift || !this.betterThan(lift).includes(type)) return 'This lift can’t become that';
    const cost = this.upgradeCost(lift, type);
    const [now, next] = [LIFT_COSTS[lift.type], LIFT_COSTS[type]];
    const problem = planLift(this.terrain, type, lift.bottom, lift.top).problem ?? this.refusal(cost, next.staff - now.staff, next.power - now.power);
    if (problem) return problem;
    this.business.buy(cost);
    Object.assign(lift, { type, price: this.liftCost({ ...lift, type, work: null }), age: 0, broken: null, crew: false });
    this.changed();
    return null;
  }

  serviceCost({ price }: Pick<LiftState, 'price'>): number {
    return Math.max(5000, Math.round((price * REPAIR.service) / 1000) * 1000);
  }

  /** Makes a lift as good as new, so it rarely stops. */
  serviceLift(id: number): string | null {
    const lift = this.lifts.find(l => l.id === id);
    if (!lift || lift.broken !== null) return 'Repair it first';
    if (!this.business.buy(this.serviceCost(lift))) return 'Not enough money';
    lift.age = 0;
    return null;
  }

  get crewCost(): number {
    return this.priced(REPAIR.crew.cost);
  }

  /** Sends the repair crew to a lift that has stopped. */
  sendCrew(id: number): string | null {
    const lift = this.lifts.find(l => l.id === id);
    if (!lift || lift.broken === null || lift.crew) return 'The crew is not needed here';
    if (!this.business.buy(this.crewCost)) return 'Not enough money';
    lift.crew = true;
    lift.broken = Math.min(lift.broken, REPAIR.crew.seconds);
    return null;
  }

  /** Stops a lift with everyone on it. */
  breakLift(lift: LiftState): void {
    lift.broken = REPAIR.slow;
    lift.crew = false;
    this.tell(`${lift.name} has stopped! Click it to send the repair crew.`, 'storm');
  }

  private fixLift(lift: LiftState): void {
    lift.broken = null;
    lift.crew = false;
    lift.age = Math.max(0, lift.age - REPAIR.better);
  }

  private tendLifts(seconds: number): void {
    const { least, worn, storm } = REPAIR.chance;
    for (const lift of this.lifts) {
      if (lift.broken !== null) {
        lift.broken -= seconds;
        if (lift.broken > 0) continue;
        this.fixLift(lift);
        this.tell(`${lift.name} is running again.`);
        continue;
      }
      if (this.closing) continue;
      lift.age = Math.min(1, lift.age + seconds / REPAIR.life);
      const chance = (least + worn * lift.age ** 2) * (this.weather.sky === 'storm' ? storm : 1) * seconds;
      // One at a time is trouble enough.
      if (this.luck() < chance && this.business.weeks >= REPAIR.calmWeeks && this.lifts.every(l => l.broken === null)) this.breakLift(lift);
    }
  }

  // Avalanches

  /** Whether snow could slide onto a slope. */
  risky({ steepest, use }: Pick<SlopeState, 'steepest' | 'use'>): boolean {
    return steepest >= AVALANCHE.steep && use !== 'sledge';
  }

  /** Teams of ski patrol who can make slopes safe at the same time. */
  get patrolTeams(): number {
    return 1 + this.count('patrol');
  }

  private watchSnow(seconds: number): void {
    const { danger } = this.weather;
    if (danger < AVALANCHE.closes - 1) this.safe = null;
    const closed = this.slopes.filter(s => s.closed > 0);
    if (danger >= AVALANCHE.closes && !this.closing) {
      this.safe ??= new Set();
      const { safe } = this;
      const risky = this.slopes.filter(s => s.closed === 0 && this.risky(s) && !safe.has(s.id));
      for (const slope of risky) {
        slope.closed = AVALANCHE.work;
        safe.add(slope.id);
      }
      if (risky.length > 0) {
        this.tell(`Avalanche danger! ${risky.length === 1 ? `${risky[0].name} is` : `${risky.length} steep slopes are`} closed until ski patrol makes ${risky.length === 1 ? 'it' : 'them'} safe.`, 'storm');
        this.reroute();
      }
    }
    let opened = false;
    for (const slope of closed.slice(0, this.patrolTeams)) {
      slope.closed = Math.max(0, slope.closed - seconds * (this.skill('safety') ?? 1));
      if (slope.closed > 0) continue;
      opened = true;
      this.release(above(this.terrain, slope));
      this.tell(`${slope.name} is safe and open again.`);
    }
    if (opened) this.reroute();
    this.slides = this.slides.filter(s => this.time - s.time < 8);
  }

  private release(from: Point, helicopter = false): void {
    const path = slideFrom(this.terrain, from);
    if (path.length > 3) this.slides.push({ path, time: this.time, helicopter });
  }

  get helicopterCost(): number {
    return this.priced(AVALANCHE.helicopter);
  }

  /** A helicopter makes a closed slope safe at once. */
  blast(id: number): string | null {
    const slope = this.slopes.find(s => s.id === id);
    if (!slope || slope.closed === 0) return 'This slope is open';
    if (!this.business.buy(this.helicopterCost)) return 'Not enough money';
    slope.closed = 0;
    this.release(above(this.terrain, slope), true);
    this.tell(`Boom! ${slope.name} is safe and open again.`);
    this.reroute();
    return null;
  }

  /** Looks again at where guests can go, after slopes closed or opened. */
  private reroute(): void {
    const closed = new Set(this.slopes.filter(s => s.closed > 0).map(s => s.id));
    this.open = closed.size > 0 ? routesWithout(this.network, closed) : this.network.routes;
    if (closed.size === 0) return;
    // Whoever is already skiing down finishes the run.
    for (const guest of [...this.guests]) {
      const { edge } = guest;
      if (!edge || guest.exit || guest.tour || isNordic(guest) || (guest.doing !== 'walking' && guest.doing !== 'queuing')) continue;
      if (this.open[guest.kind].from[guest.place]?.includes(edge) || this.open[guest.kind].home[guest.place] === edge) continue;
      if (guest.doing === 'queuing') for (const lift of this.lifts) lift.queue = lift.queue.filter(g => g !== guest);
      this.decide(guest);
    }
    this.guests = this.guests.filter(g => g.place >= 0);
  }

  // The open mountain

  /** Good ways down off the slopes, and tours on foot. */
  get powder(): PowderLine[] {
    if (this.lines?.version !== this.version) {
      const old = this.lines?.all ?? [];
      const all = powderLines(this);
      // Tracks stay where they were.
      for (const line of all) {
        const same = old.find(o => o.tour === line.tour && o.points.length === line.points.length && o.points.every((p, i) => distance(p, line.points[i]) < 1));
        if (same) line.tracks = same.tracks;
      }
      this.lines = { version: this.version, all };
    }
    return this.lines.all;
  }

  /** Lines that were looked for already; empty until someone goes off the slopes. */
  get knownPowder(): readonly PowderLine[] {
    return this.lines?.version === this.version ? this.lines.all : [];
  }

  /** Why nobody goes off the slopes now, or null if groups do. */
  get powderProblem(): string | null {
    const { weather } = this;
    if (!this.offPiste) return 'You closed it';
    if (weather.sky === 'storm') return 'Not in a storm';
    if (weather.danger > POWDER.most) return 'Too dangerous now';
    if (weather.fresh < POWDER.enough) return 'Waiting for new snow';
    return null;
  }

  /** People off the slopes now. */
  get offSlopes(): number {
    return this.guests.filter(g => g.doing === 'touring' || (g.doing === 'skiing' && g.edge?.kind === 'ski' && g.edge.slope.use === 'powder')).length * CROWD.each;
  }

  private lineFor(guest: Guest): PowderLine | null {
    if (guest.kind === 'beginner' || this.powderProblem) return null;
    const group = this.parties.get(guest.place);
    if (group && group.until > this.time && group.left > 0) {
      if (this.luck() > (guest.kind === 'expert' ? 0.85 : 0.35)) return null;
      group.left--;
      return group.line;
    }
    if (this.luck() > POWDER.chance[guest.kind] * (boards(guest) ? BOARD.powder : 1)) return null;
    const { places } = this.network;
    // A place can be large, so the line has to start right here.
    const lines = this.powder.filter(l => !l.tour && l.from === guest.place && distance(l.path[0], guest.at) < 120 && places[l.to]);
    if (lines.length === 0) return null;
    const line = lines[this.pick(lines.map(l => 1.05 - l.tracks), this.luck)];
    if (this.luck() < line.tracks * 0.8) return null;
    this.parties.set(guest.place, { line, until: this.time + POWDER.group.seconds, left: POWDER.group.most });
    return line;
  }

  /** The end of a run off the slopes. */
  private finishPowder(guest: Guest, line: PowderLine): void {
    guest.mood = Math.min(1, guest.mood + POWDER.mood * (guest.tour ? 1.6 : 1 - line.tracks * 0.7));
    line.tracks = Math.min(1, line.tracks + POWDER.tracks);
    if (guest.tour) this.note(guest, 'We walked up ourselves and had the whole mountain to us!', 1);
    else this.note(guest, line.tracks < 0.4 ? 'Untouched powder, up to my knees!' : 'Off the slopes, between everyone’s tracks.', 1);
    if (this.weather.danger < POWDER.most || this.luck() > POWDER.slab) return;
    this.release(along(line.path, line.length * 0.3));
    guest.mood = Math.max(0, guest.mood + POWDER.caught);
    this.note(guest, 'An avalanche caught me. Ski patrol dug me out.', -1);
    this.complain({ kind: 'avalanche' }, 3);
    this.tell('An avalanche caught an off-piste group! Ski patrol dug everyone out. You can close off-piste skiing: click the weather.', 'storm');
  }

  /** Sends a group up on foot now and then. */
  private sendTours(): void {
    if (this.time < this.nextTour) return;
    this.nextTour = this.time + TOUR.every;
    if (this.powderProblem || this.demand <= 0) return;
    const { weeks, elapsed } = this.business;
    // They need time to come back before the evening.
    if ((NIGHT.every - (weeks % NIGHT.every)) * WEEK - elapsed < NIGHT.lastCall + 45) return;
    const tours = this.powder.filter(l => l.tour);
    const now = this.guests.filter(g => g.tour).length;
    const [least, most] = TOUR.size;
    const count = least + Math.floor(this.luck() * (most - least + 1));
    if (tours.length === 0 || now + count > TOUR.groups * most || this.guests.length + count > CROWD.max) return;
    if (this.places().free.car < count) return;
    const line = tours[Math.floor(this.luck() * tours.length)];
    for (let i = 0; i < count; i++) {
      const guest = this.newGuest(i === 0 || this.luck() < 0.6 ? 'expert' : 'regular', 'car', null, this.luck);
      this.arrived.car++;
      // One behind the other.
      Object.assign(guest, { tour: true, runsWanted: 0, hunger: 0, mood: 0.7, thought: 'We walk up today.', done: -i * 11, edge: { kind: 'ski', slope: line, start: 0, end: line.length, from: line.from, to: line.to } });
      this.note(guest, 'Came to walk up the mountain on touring skis.', 0);
      this.guests.push(guest);
    }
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

  parkCost({ length }: Pick<SlopePlan, 'length'>): number {
    return this.priced(PARK_COST_PER_METER * length);
  }

  /** Builds jumps and rails on a slope, or takes them away again. */
  setPark(id: number, park: boolean): string | null {
    const slope = this.slopes.find(s => s.id === id);
    if (!slope || slope.use === 'sledge' || (slope.use === 'park') === park) return 'This slope can’t become that';
    const cost = park ? this.parkCost(slope) : 0;
    if (!this.business.buy(cost)) return 'Not enough money';
    slope.use = park ? 'park' : 'ski';
    slope.price += cost;
    this.changed();
    return null;
  }

  /** Gives slopes from older saves the widths they would get today, as far as there is room. */
  private widen(): void {
    for (const slope of this.slopes) {
      if (slope.use === 'sledge') continue;
      for (let width = slope.width + WIDENED; width > slope.width; width -= WIDTHS.step) {
        if (this.blocked({ path: slope.path, width }) || (this.land && planSlope(this.terrain, slope.points, width, this.land).problem)) continue;
        slope.width = width;
      }
    }
  }

  /** Turns the village buildings of older saves to their street, and moves them a few steps into line with the others where there is room. */
  private lineUp(): void {
    const { village, buildings } = this;
    const order = buildings.filter(b => BUILDINGS[b.type].where === 'village' && b.type !== 'station').sort((a, b) => distance(a.at, village) - distance(b.at, village));
    for (const b of order) {
      this.version++;
      const others = buildings.filter(o => o !== b);
      const plan = planBuilding(this.terrain, b.type, b.at, { ...this.surroundings, buildings: others }, b.style);
      const box = boxOf({ ...b, turn: plan.turn });
      if (!plan.problem && distance(plan.at, b.at) <= LINE_UP) [b.at, b.turn] = [plan.at, plan.turn];
      else if (!others.some(o => overlap(box, boxOf(o), 1))) b.turn = plan.turn;
    }
    if (order.length > 0) this.changed();
  }

  private get surroundings(): Parameters<typeof planBuilding>[3] {
    const { village, area, mountain, land, lifts, slopes, trails, buildings, network, road, layout, standing, rail } = this;
    return { village, area, mountain, land, lifts, slopes, trails, buildings, network, road, layout, standing, rail, gone: this.gone };
  }

  /** Returns the problem, or null once it is done. */
  setWidth(id: number, width: number): string | null {
    const slope = this.slopes.find(s => s.id === id);
    if (!slope || slope.use === 'sledge' || width < WIDTHS.min || width > WIDTHS.max) return 'It can’t be that wide';
    if (width > slope.width) {
      const problem = this.blocked({ path: slope.path, width }) ?? this.besideTrail({ path: slope.path, width });
      if (problem) return problem;
      const land = this.land && planSlope(this.terrain, slope.points, width, this.land).problem;
      if (land) return land;
    }
    const cost = this.widthCost(slope, width);
    if (!this.business.buy(cost)) return 'Not enough money';
    slope.width = width;
    // The gates now stand somewhere else.
    delete slope.best;
    delete slope.show;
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

  addSlope(points: Point[], width = SLOPE_WIDTH, use: BuiltUse = 'ski'): SlopePlan {
    const plan = this.planSlope(points, width, use);
    const price = this.slopeCost(plan, use);
    if (!plan.problem && this.business.buy(price)) {
      this.slopes.push({ ...plan, id: this.nextId++, name: `${use === 'ski' ? 'Slope' : USES[use].name} ${++this.built.slopes}`, price, use, closed: 0, runs: [0], skiers: 0, ...this.wearOf(plan.length), cannons: false, made: 0 });
      this.changed();
    }
    return plan;
  }

  addTrail(points: Point[]): TrailPlan {
    const plan = this.planTrail(points);
    const price = this.trailCost(plan);
    if (!plan.problem && this.business.buy(price)) {
      this.trails.push(this.newTrail(plan, { id: this.nextId++, name: `Trail ${++this.built.trails}`, price, runs: [0] }));
      this.changed();
    }
    return plan;
  }

  private newTrail(plan: TrailPlan, { wear, ...rest }: Owned & Pick<SlopeState, 'runs' | 'best' | 'cups'> & { wear?: number[] }): TrailState {
    return { ...plan, ...rest, use: 'trail', closed: 0, skiers: 0, ...this.wearOf(plan.length, wear), cannons: false, made: 0 };
  }

  addBuilding(type: BuildingType, at: Point): BuildingPlan {
    const plan = this.planBuilding(type, at);
    const price = this.buildingCost(type, plan.work);
    if (!plan.problem && this.business.buy(price)) {
      const building: BuildingState = { id: this.nextId++, name: BUILDINGS[type].name, type, at: { ...plan.at }, turn: plan.turn, style: this.nextStyle(type), price, guests: 0 };
      if (type === 'station') {
        building.opens = this.business.weeks + TRAIN.buildWeeks;
        this.layRail(this.findRail(plan.at).filter((_, i, all) => i % 6 === 0 || i === all.length - 1));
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
    const street = this.streets.find(s => s.id === id);
    if (street && this.staff.used > this.staff.room - this.homesUp(street.id) * STREET.staff) return neededFor(street, this.streets, this) ?? (this.homesUp(street.id) > 0 ? 'Your staff still live here' : null);
    return street ? neededFor(street, this.streets, this) : null;
  }

  /** Removes something for half its price. */
  remove(id: number): boolean {
    if (this.keepReason(id)) return false;
    for (const list of [this.lifts, this.slopes, this.trails, this.buildings, this.streets] as Owned[][]) {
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

  /** Centimeters of snow at the lower end of a slope or at the lowest point of a trail, where there is least. */
  snowOn(slope: SlopeState): number {
    if (isTrail(slope)) return this.weather.depthAt(slope.lowest);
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
      car: PARKING.village + this.count('parking') * PARKING.each + this.trails.length * TRAIL.parking,
      bus: level('bus'),
      train: this.trainRuns ? TRAIN.room : 0,
      plane: level('plane'),
    };
  }

  /** Places that are left for everyone, by way, and how many `trail` skiers still find one at their trail. */
  private places(): { free: Record<Way, number>; trail: number } {
    const { rooms, came } = this;
    const parked = this.guests.reduce((sum, g) => sum + (isNordic(g) && g.way === 'car' ? 1 : 0), 0);
    const trail = Math.max(0, this.trails.length * TRAIL.parking - parked);
    const left = (way: Way) => Math.max(0, rooms[way] - came[way] - (way === 'car' ? trail : 0));
    return { free: { car: left('car'), bus: left('bus'), train: left('train'), plane: left('plane') }, trail };
  }

  /** Skiers here now, by how they came. */
  get came(): Record<Way, number> {
    const came = { car: 0, bus: 0, train: 0, plane: 0 };
    for (const { way } of this.everyone) came[way]++;
    return came;
  }

  /** Skiers on the mountain and in bed. */
  /** Skiers in the resort now, awake or asleep. */
  get crowd(): number {
    return this.everyone.length;
  }

  /** Skiers here now, by group. */
  get groupsNow(): Map<GroupId, number> {
    const now = new Map<GroupId, number>();
    for (const { group = 'weekend' } of this.everyone) now.set(group, (now.get(group) ?? 0) + 1);
    return now;
  }

  private get everyone(): Guest[] {
    return this.asleep.length > 0 ? [...this.guests, ...this.asleep] : this.guests;
  }

  /** Skiers who would like to come but have no way to get here. */
  get stranded(): number {
    return Math.max(0, this.demand + this.trails.length * TRAIL.parking - WAY_NAMES.reduce((sum, way) => sum + this.rooms[way], 0));
  }

  /** Everything others ski around on a slope. */
  spotsOn(slope: number): readonly Crossing[] {
    const classes = this.school.spotsOn(slope);
    const spots = this.patrol.spotsOn(slope);
    return classes.length === 0 ? spots : [...spots, ...classes];
  }

  /** How many of the slopes ski patrol can watch, 0 to 1. */
  get patrolled(): number {
    return Math.min(1, this.watchedSlopes / Math.max(1, this.slopes.length));
  }
  get watchedSlopes(): number {
    return BASICS.slopesPatrolled + this.count('patrol') * ADDS.slopesPatrolled + (this.skill('watched') ?? 0);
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

  /** Whether anyone can ride a lift now and get down again. */
  private inUse(lift: LiftState): boolean {
    return this.open.expert.from.some(edges => edges.some(e => e.kind === 'ride' && e.lift.id === lift.id));
  }

  /** Snow is the reason people come. In a thin winter many go elsewhere. */
  private get snowDraw(): number {
    return clamp(0.55 + this.weather.snow / 110, 0.6, 1.12) * SKIES[this.weather.sky].draw;
  }
  private get priceDraw(): number {
    return clamp(2 - this.business.prices.pass / this.fairPass, 0.03, 1.4);
  }

  /** Cross-country skiers who want to come: for good tracks, as many as the trails have room for. */
  get nordicDemand(): number {
    const { trails } = this;
    if (trails.length === 0) return 0;
    const best = Math.max(...trails.map(t => this.condition(t)));
    const market = this.groups.nordic * this.mountain.market * this.snowDraw * this.priceDraw * (0.5 + 0.5 * best);
    return Math.min(market, trails.reduce((sum, t) => sum + fits(t), 0));
  }
  /** Cross-country skiers here now. */
  get nordics(): number {
    return this.guests.reduce((sum, g) => sum + (isNordic(g) ? 1 : 0), 0);
  }

  /** Skiers the resort attracts at the moment. */
  get demand(): number {
    const usable = this.lifts.filter(l => !this.network.problems.has(l.id) && (this.open === this.network.routes || this.inUse(l)));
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
    const extras = 1 + (['park', 'sledge'] as const).filter(use => this.slopes.some(s => s.use === use && !this.network.problems.has(s.id))).length * 0.08;
    const day = (DAY_GUESTS + this.groups.extra) * extras * this.mountain.market * clamp(0.3 + 0.24 * (this.stars ?? 2.5), 0.4, 1.4);
    const staying = this.buildings.reduce((sum, b) => sum + this.bookings(b.type), 0);
    const reach =
      (bus[this.contracts.bus - 1]?.reach ?? 0) + (plane[this.contracts.plane - 1]?.reach ?? 0) + (this.trainRuns ? TRAIN.reach : 0);
    const { snowDraw: snow, priceDraw: price } = this;
    const market = (day + reach + staying) * snow * price * (this.business.campaign > 0 ? CAMPAIGN.draw : 1) * this.events.draw * (this.famousPark ? SHOW.draw : 1) * (this.skill('draw') ?? 1);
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
    this.patrol.step(STEP);
    this.school.step(STEP);
    this.guests = this.guests.filter(g => g.place >= 0);
    this.countGuests();
    if (++this.steps % BILL_EVERY === 0) this.bill(STEP * BILL_EVERY);
  }

  /** Chairs only move while the lift runs: always by day, and until its last guest is off in the evening. */
  private turnLifts(): void {
    const busy = this.closing ? new Set(this.guests.flatMap(g => (g.edge && g.edge.kind !== 'ski' && g.doing !== 'walking' ? [g.edge.lift.id] : [])).concat(this.school.lifts)) : null;
    for (const lift of this.lifts) if (!busy || busy.has(lift.id)) lift.broken === null && (lift.clock += STEP * (busy ? NIGHT.hurry.lift : 1));
  }

  /** Whether the evening before a night has come. */
  get lastCall(): boolean {
    const { weeks, elapsed } = this.business;
    const left = (NIGHT.every - (weeks % NIGHT.every)) * WEEK - elapsed;
    return left < NIGHT.lastCall && this.groomed.length > 0;
  }

  /** The end of the ski day: nobody gets on a lift any more, unless it is the only way home. */
  close(): void {
    if (this.closing) return;
    this.closing = true;
    this.closedFor = 0;
    this.tell(this.lifts.length > 0 ? 'The lifts stop for today. The last guests ski down.' : 'It gets dark. The last guests ski home.');
    for (const lift of this.lifts) {
      lift.queue = [];
      // Nobody spends the night on a chair.
      if (lift.broken !== null) this.fixLift(lift);
    }
    for (const guest of this.guests) {
      if (guest.doing === 'touring' && guest.edge?.kind === 'ski') {
        // They turn around where they are.
        guest.done = clamp(guest.edge.slope.length - guest.done, 0, guest.edge.slope.length);
        guest.doing = 'skiing';
      }
      if (guest.exit || guest.doing === 'riding' || guest.doing === 'skiing') continue;
      guest.table = null;
      this.decide(guest);
      if (!guest.exit) guest.thought = 'Last run of the day!';
    }
    this.countGuests();
  }

  /** Guests on their way home, or while the evening waits for a race. Money and weather wait. Returns false once everyone is down. */
  stepClosing(): boolean {
    this.time += STEP;
    this.closedFor += STEP;
    this.turnLifts();
    this.board();
    for (const guest of this.guests) this.move(guest);
    this.patrol.step(STEP);
    this.school.step(STEP);
    this.guests = this.guests.filter(g => g.place >= 0);
    this.countGuests();
    return this.guests.length > 0;
  }

  /** Ski patrol brings down whoever is still up there. */
  fetchEveryone(): void {
    this.patrol.goIn();
    this.school.goIn();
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
    // Cross-country skiers never stay the night.
    return !isNordic(guest) && guest.runs < guest.runsWanted && guest.mood >= MOOD.leaveBelow;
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
    const open = (type: BuildingType) => this.buildings.find(b => b.type === type && eaten(b.id) < BUILDINGS[type].room! * NEEDS.dinners);
    const dinner = (this.picky(guest) ? open('fine') : undefined) ?? open('restaurant');
    if (dinner) {
      guest.fedBy = dinner.id;
      guest.hunger = 0;
    }
    this.asleep.push({ ...guest, at: this.doorOf(guest), edge: null, table: null, doing: 'walking', stays: true, exit: undefined, speed: 0, done: 0, waited: 0 });
  }

  private wakeUp(): void {
    if (this.asleep.length === 0) return;
    const ways = GUEST_KINDS.flatMap(kind => this.open[kind].from[this.network.village]);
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
    if (guest.hotel !== null) remember(guest, 'Slept well in the hotel.', 1);
    this.decide(guest);
  }

  // Snow

  private snowfall(seconds: number): void {
    const sky = this.weather.step(seconds);
    if (sky === 'storm') this.tell('A storm is coming in. Chairlifts and gondolas run slowly.', 'storm');
    const { cold } = this.weather;
    const falling = SKIES[this.weather.sky].snow;
    for (const slope of this.groomed) {
      const { perSecond, most } = SNOW.cannon;
      slope.made = clamp(slope.made + (cold ? (slope.cannons ? perSecond * (this.skill('cannons') ?? 1) : 0) : -perSecond) * seconds, 0, most);
      // New snow fills some of the tracks.
      if (falling > 0) slope.wear.forEach((w, i) => (slope.wear[i] = Math.max(0, w - 0.006 * falling * seconds)));
      slope.worn = slope.wear.reduce((sum, w) => sum + w, 0) / slope.wear.length;
    }
  }

  /** New snow covers the tracks off the slopes, slowly. */
  private coverTracks(seconds: number): void {
    const falling = Math.max(0, SKIES[this.weather.sky].snow);
    for (const line of this.knownPowder) (line as PowderLine).tracks = Math.max(0, line.tracks - falling * 0.05 * seconds);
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
    const heavy = slope.use === 'sledge' ? 0.6 : guest.kind === 'beginner' ? 0.8 : guest.kind === 'expert' ? 1.2 : 1;
    // On a trail everyone stays in the tracks.
    const each = isTrail(slope) ? TRAIL.wear : heavy * (SLOPE_WIDTH / slope.width);
    slope.wear[i] += (1 - slope.wear[i]) * WEAR * (this.skill('wear') ?? 1) * each * (1.6 - 0.6 * this.cover(slope));
  }

  private checkGoals(): void {
    // Good news from a moment ago can be read first.
    if (this.news?.kind === 'goal' && this.time >= this.news.at && this.time - this.news.at < 5) return;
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
    for (const slope of this.groomed) slope.skiers = 0;
    const serving = new Map<number, number>();
    const serve = (id: number | null | undefined) => id != null && serving.set(id, (serving.get(id) ?? 0) + 1);
    for (const { doing, edge, hotel, rental, school, table, evenings } of this.everyone) {
      if (doing === 'skiing' && edge?.kind === 'ski') (edge.slope as SlopeState).skiers++;
      serve(hotel);
      serve(rental);
      serve(school);
      serve(table?.id);
      evenings?.forEach(serve);
    }
    for (const b of this.buildings) b.guests = serving.get(b.id) ?? 0;
  }

  private bill(seconds: number): void {
    const { business } = this;
    const { pass, rooms, food } = business.prices;
    const days = (CROWD.each * SKI_DAYS * seconds) / WEEK;
    const { nordics } = this;
    // Whoever is still at breakfast has a pass already; whoever walks up needs none.
    business.earn('passes', (this.everyone.filter(g => !g.tour).length - nordics * (1 - NORDIC.pass)) * days * pass);
    const types = new Map(this.buildings.map(b => [b.id, b.type]));
    // A good spot earns more.
    const place = (id: number) => 1 + (this.spots.get(id)?.by ?? 0);
    for (const { hotel, rental, school, fedBy, way, group = 'weekend', evenings = [] } of this.everyone) {
      const paid = days * WAYS[way].spend * this.mountain.wealth * GROUPS[group].spend;
      // A bed is used once a night, not once for each visit.
      if (hotel !== null) business.earn('rooms', (paid * HOTELS[types.get(hotel)!]!.price * LEVELS[rooms].price * place(hotel)) / 3, hotel);
      if (rental !== null) business.earn('rental', paid * PRICES.rental * place(rental), rental);
      if (school !== null) business.earn('lessons', paid * PRICES.lesson * (this.skill('lessonPay') ?? 1) * place(school), school);
      if (fedBy !== null) business.earn('food', paid * PRICES.meal * (types.get(fedBy) === 'fine' ? PRICES.fine : 1) * LEVELS[food].price * place(fedBy), fedBy);
      for (const id of evenings) business.earn('leisure', paid * (types.get(id) === 'spa' ? PRICES.spa : PRICES.bar) * place(id), id);
    }
    this.snowfall(seconds);
    this.coverTracks(seconds);
    this.watchSnow(seconds);
    this.tendLifts(seconds);
    this.groups.look();
    this.checkGoals();
    this.season.most = Math.max(this.season.most, this.people);
    judge(this);
    if (this.stranded > 4) this.complain({ kind: 'travel' }, (this.stranded * seconds) / MEMORY);
    const end = business.run(seconds, this.running);
    if (!end) return;
    addWeek(this.season, this, business.last!, ((business.weeks - 1) % WEEKS_IN_WINTER) + 1);
    for (const runs of [this.offRuns, ...this.groomed.map(s => s.runs)]) {
      runs.unshift(0);
      runs.length = Math.min(runs.length, RUN_WEEKS);
    }
    if (end === 'helped') this.tell('You ran out of money. The bank lent you more, without interest.');
    if (end === 'rescued') this.tell('You ran out of money. The bank gave you one rescue loan. There won’t be another.');
    if (end === 'closed') this.tell('The resort is out of money and has closed.');
    const opened = this.buildings.find(b => b.opens === business.weeks);
    if (opened) this.tell('The first train arrives! The railway is open.', 'goal');
    if (business.weeks % NIGHT.every === 0) {
      if (this.groomed.length > 0) this.nightDue = true;
      else this.openAgain();
    }
    const homes = this.streets.map(s => this.homesBy(s));
    if (this.streets.some((s, i) => s.homes !== homes[i])) {
      this.streets.forEach((s, i) => (s.homes = homes[i]));
      this.changed();
    }
    this.events.weekBegins();
    if (business.week === 1) this.weather.startWinter();
    if (business.week === 1 && end !== 'closed') {
      this.over = review(this.season, this, business.winter - 1);
      this.winters = [...this.winters, this.over].slice(-KEPT);
      this.season = newSeason(this);
    }
    if (business.week === 1 && end === 'fine') {
      this.seasonStart = null;
      this.seasonStart = this.save(false);
      this.tell(`Winter ${business.winter} begins.`);
    }
    judge(this);
  }

  /** Changes what people say about the resort. */
  reputation(by: number): void {
    if (this.mood !== null) this.mood = clamp(this.mood + by, 0, 1);
  }

  tell(text: string, kind: 'info' | 'goal' | 'storm' = 'info'): void {
    this.news = { text, at: this.time, kind };
  }

  private arrive(): void {
    if (this.closing) return;
    this.arriveNordic();
    // With everything closed, those who stay sleep in and nobody else comes.
    if (this.open !== this.network.routes && GUEST_KINDS.every(kind => this.open[kind].from[this.network.village].length === 0)) return;
    this.wakeUp();
    this.sendTours();
    const places = this.places();
    const free = WAY_NAMES.map(way => places.free[way]);
    const missing = Math.min(this.demand - (this.everyone.length - this.nordics), free.reduce((sum, n) => sum + n, 0));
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

  /** Meters per second on a trail that drops `grade` meters for each meter. */
  private nordicSpeed(kind: GuestKind, grade: number): number {
    return NORDIC.speed[kind] * clamp(1 + NORDIC.hill * grade, NORDIC.slowest, NORDIC.fastest);
  }

  /** Cross-country skiers come for the day. They park at the trail, and beyond that only take places that nobody else wants. */
  private arriveNordic(): void {
    if (this.trails.length === 0) return;
    const missing = this.nordicDemand - this.nordics;
    if (missing < 1 || this.guests.length >= CROWD.max) return;
    this.nordicArriving += Math.min(1, 0.1 + missing / 30) * STEP;
    if (this.nordicArriving < 1) return;
    this.nordicArriving--;
    const { weeks, elapsed } = this.business;
    // The shortest lap has to end before the evening.
    const lap = Math.min(...this.trails.map(t => t.length)) / NORDIC.speed.regular / CROWD.timeScale;
    if ((NIGHT.every - (weeks % NIGHT.every)) * WEEK - elapsed < NIGHT.lastCall + lap) return;
    const { free, trail } = this.places();
    const others = Math.max(0, this.demand - (this.everyone.length - this.nordics));
    if (trail === 0 && WAY_NAMES.reduce((sum, way) => sum + free[way], 0) - others < 1) return;
    const way = trail > 0 ? 'car' : WAY_NAMES[this.pick(WAY_NAMES.map(w => free[w]), this.tracks)];
    this.arrived[way]++;
    const kind = GUEST_KINDS[this.pick(GUEST_KINDS.map(k => GUESTS[k].share * GROUPS.nordic.skill[k]), this.tracks)];
    const guest = this.newGuest(kind, way, null, this.tracks);
    const [least, most] = NORDIC.laps;
    Object.assign(guest, { group: 'nordic', runsWanted: least + Math.floor(this.tracks() * (most - least + 1)), thought: 'Ready for the trail!' });
    remember(guest, `Came by ${WAYS[way].name.toLowerCase()} to ski the trails.`, 0);
    this.guests.push(guest);
    if (this.tracks() < NEEDS.rental[kind]) {
      const shop = this.withRoom('rental');
      if (shop) guest.rental = shop.id;
      else this.upset(guest, MOOD.noSkis, 'There is nowhere to rent skis.', { kind: 'rental' });
    }
    this.decide(guest);
  }

  private welcome(way: Way): void {
    this.arrived[way]++;
    const group = this.pickGroup();
    const kind = this.pickKind(group);
    const { hotel: favorite } = GROUPS[group];
    const hotels = this.buildings.filter(b => b.guests < this.bookings(b.type) && (b.type !== 'chalets' || PICKY.includes(group)));
    const free = hotels.reduce((sum, b) => sum + this.bookings(b.type) - b.guests, 0);
    const hotel = this.random() < free / (free + (way === 'plane' ? 4 : 25)) ? hotels[this.pick(hotels.map(b => (this.bookings(b.type) - b.guests) * (b.type === favorite?.type ? favorite.more : 1)))] : undefined;
    // Who has a snowboard follows from the number of a guest.
    if (this.famousPark && kind !== 'beginner' && this.random() < SHOW.boards) while (!boards({ id: this.nextId, kind })) this.nextId++;
    const guest = this.newGuest(kind, way, hotel ?? null, this.random);
    if (group !== 'weekend') guest.group = group;
    remember(guest, hotel ? `Came by ${WAYS[way].name.toLowerCase()} and stays in the ${hotel.name.toLowerCase()}.` : `Came by ${WAYS[way].name.toLowerCase()} for the day.`, 0);
    if (hotel) hotel.guests++;
    this.guests.push(guest);
    if (this.random() < NEEDS.rental[kind]) {
      const shop = this.withRoom('rental');
      if (shop) guest.rental = shop.id;
      else this.upset(guest, MOOD.noSkis, boards(guest) ? 'There is nowhere to rent a snowboard.' : 'There is nowhere to rent skis.', { kind: 'rental' });
    }
    if (kind === 'beginner' && this.random() < NEEDS.lesson) {
      const school = this.withRoom('school');
      if (school) {
        guest.school = school.id;
        guest.mood += MOOD.lesson * (this.skill('lessonMood') ?? 1);
        this.note(guest, boards(guest) ? 'My first snowboard lesson!' : 'My first ski lesson!', 1);
      }
    }
    this.goOut(guest);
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

  /** Who the next guest is. Before the first new group comes, no dice are needed. */
  private pickGroup(): GroupId {
    const { groups } = this;
    if (groups.extra === 0) return 'weekend';
    return groups.here[this.pick(groups.here.map(id => groups.size(id)), this.faces)];
  }

  private picky({ group }: Guest): boolean {
    return group !== undefined && PICKY.includes(group);
  }

  /** Plans for the evening: the bar for whoever likes it, and the spa for hotel guests. */
  private goOut(guest: Guest): void {
    for (const type of ['bar', 'spa'] as const) {
      if (this.count(type) === 0 || (type === 'spa' && guest.hotel === null)) continue;
      if (this.faces() >= GROUPS[guest.group ?? 'weekend'][type]) continue;
      const place = this.withRoom(type);
      if (!place) continue;
      (guest.evenings ??= []).push(place.id);
      guest.mood += EVENING_OUT;
      remember(guest, type === 'bar' ? 'We danced in ski boots in the bar.' : 'The warm pool in the spa, with snow all around!', 1);
    }
  }

  private newGuest(kind: GuestKind, way: Way, hotel: BuildingState | null, random: () => number): Guest {
    return {
      id: this.nextId++,
      kind,
      doing: 'walking',
      at: hotel ? { ...hotel.at } : { x: this.village.x + (random() - 0.5) * 60, z: this.village.z + (random() - 0.5) * 60 },
      edge: null,
      place: this.network.village,
      done: 0,
      speed: 0,
      waited: 0,
      mood: MOOD.start + (random() - 0.5) * 0.1,
      runs: 0,
      runsWanted: 4 + Math.floor(random() * 5),
      seen: new Set(),
      thought: 'Ready to ski!',
      lane: random() * 2 - 1,
      hunger: random() * 40,
      table: null,
      hotel: hotel?.id ?? null,
      rental: null,
      school: null,
      fedBy: null,
      way,
      diary: [],
    };
  }

  private withRoom(type: BuildingType): BuildingState | undefined {
    const found = this.buildings.find(b => b.type === type && b.guests < BUILDINGS[type].room!);
    if (found) found.guests++;
    return found;
  }

  /** Something they think now, and will tell at home. */
  note(guest: Guest, text: string, feel: Memory['feel']): void {
    guest.thought = text;
    remember(guest, text, feel);
  }

  upset(guest: Guest, mood: number, thought: string, complaint: Complaint): void {
    guest.mood += mood;
    this.note(guest, thought, -1);
    this.complain(complaint);
  }

  /** Word gets around: few come if nothing suits them. */
  private pickKind(group: GroupId): GuestKind {
    const { village } = this.network;
    const good = this.famousPark ? SHOW.experts : 1;
    const weights = GUEST_KINDS.map(kind => GUESTS[kind].share * GROUPS[group].skill[kind] * (kind === 'expert' ? good : 1) * (this.open[kind].from[village].length > 0 ? 1 : 0.12));
    return GUEST_KINDS[this.pick(weights)];
  }

  private pick(weights: number[], random = this.random): number {
    let left = random() * weights.reduce((sum, w) => sum + w, 0);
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
  leave(guest: Guest): void {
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
    if (guest.id === this.watched) this.farewell = { guest: { ...guest, diary: [...guest.diary] }, stars: 1 + 4 * mood };
    // They rate the mountain, not the resort.
    if (guest.tour) return;
    this.mood = sofar + (mood - sofar) * Math.max(0.02, 1 / (this.left + 15));
    this.left++;
  }

  /** A restaurant with a free table close to where the guest is. */
  private restaurant(place: number, from: Point, picky = false): BuildingState | undefined {
    const points = this.network.places[place].points;
    const open = this.buildings.filter(
      b =>
        b.guests < (BUILDINGS[b.type].room ?? 0) &&
        (((b.type === 'restaurant' || (b.type === 'fine' && picky)) && place === this.network.village) ||
          (b.type === 'mountainRestaurant' && points.some(p => distance(p, b.at) <= MOUNTAIN_REACH + 20))),
    );
    // Those who like it better go to the fine one, even if it is farther.
    const best = (b: BuildingState) => (b.type === 'fine' ? 0 : 1);
    return open.sort((a, b) => best(a) - best(b) || distance(a.at, from) - distance(b.at, from))[0];
  }

  /** Sends a guest to a table in a restaurant if they are hungry; true if there is one. */
  private eat(guest: Guest): boolean {
    const table = guest.hunger > NEEDS.hungryAfter ? this.restaurant(guest.place, guest.at, this.picky(guest)) : undefined;
    if (!table) return false;
    table.guests++;
    guest.table = table;
    guest.edge = null;
    guest.doing = 'walking';
    guest.thought = 'Time for something warm.';
    return true;
  }

  /** Another lap, a meal, or home. All trails start in the village. */
  private decideNordic(guest: Guest): void {
    guest.place = this.network.village;
    if (this.closing || this.trails.length === 0 || guest.runs >= guest.runsWanted || guest.mood < MOOD.leaveBelow) {
      if (guest.runs > 0 && guest.mood >= MOOD.leaveBelow) guest.thought = 'What a day. Heading home.';
      return this.leave(guest);
    }
    if (this.eat(guest)) return;
    const appeal = (t: TrailState) => (0.05 + enjoys(guest, t) ** 2 * this.condition(t) * (guest.seen.has(t.id) ? 1 : 1.8)) / (1 + pressure(t) * CROWD.avoid);
    const trail = this.trails[this.pick(this.trails.map(appeal), this.tracks)];
    guest.edge = this.lapOf(trail);
    guest.done = guest.waited = 0;
    guest.doing = distance(trail.path[0], guest.at) < 1 ? 'skiing' : 'walking';
    if (guest.doing === 'walking') guest.speed = 0;
  }
  /** One lap, from the village to the village. */
  private lapOf(trail: TrailState): Edge {
    const { village } = this.network;
    return { kind: 'ski', slope: trail, start: 0, end: trail.length, from: village, to: village };
  }

  /** Picks the next lift, slope or meal at the place the guest has reached. */
  private decide(guest: Guest): void {
    guest.fallen = undefined;
    if (isNordic(guest)) return this.decideNordic(guest);
    const { village, routes } = this.network;
    const { from, home } = this.open[guest.kind];
    const options = from[guest.place];
    const shut = options.length === 0 && routes[guest.kind].from[guest.place].length > 0;
    const goingHome = this.closing || guest.runs >= guest.runsWanted || guest.mood < MOOD.leaveBelow;
    if (guest.place === village && (goingHome || options.length === 0)) {
      if (guest.tour) guest.thought = 'What a tour!';
      else if (shut && !this.closing) {
        guest.mood -= 0.03;
        this.note(guest, 'Everything is closed: avalanche danger.', -1);
      } else if (options.length === 0 && guest.runs === 0 && !this.closing) {
        guest.mood = 0.25;
        this.complain({ kind: 'noSlopes', guest: guest.kind });
      } else if (guest.runs >= 4 && guest.seen.size < 3) {
        guest.mood -= 0.08;
        this.complain({ kind: 'fewSlopes' });
      }
      this.leave(guest);
      return;
    }
    if (!goingHome && this.eat(guest)) return;
    const line = goingHome || options.length === 0 ? null : this.lineFor(guest);
    // Where everything is closed, ski patrol leads them down.
    const edge: Edge | null = line
      ? { kind: 'ski', slope: line, start: 0, end: line.length, from: line.from, to: line.to }
      : goingHome || options.length === 0 ? (home[guest.place] ?? routes[guest.kind].home[guest.place]) : options[this.pick(options.map(e => this.appeal(guest, e)))];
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
    const enjoy = (e: Edge): number =>
      e.kind === 'ski' ? (enjoys(guest, e.slope) ** 2 * (guest.seen.has(e.slope.id) ? 1 : 1.8)) / (1 + crowded(e) * CROWD.avoid) : 0;
    // Nobody knows how full the open mountain is.
    const crowded = (e: Extract<Edge, { kind: 'ski' }>): number => (e.slope.use === 'powder' ? 0 : pressure(e.slope as SlopeState));
    if (edge.kind === 'ski') return 0.02 + enjoy(edge);
    if (edge.kind === 'down') return 0.02;
    const best = Math.max(0.05, ...this.open[guest.kind].from[edge.to].map(enjoy));
    const ride = distance(guest.at, edge.lift.bottom);
    // Lifts at the other end of the village are less tempting.
    const wait = this.waitSeconds(this.liftOf(edge.lift)) + (ride > CROWD.bus.from ? ride / CROWD.bus.speed / CROWD.timeScale : 0);
    return (best / (1 + (wait / 12) ** 2)) * (edge.lift.type === 'button' && boards(guest) ? BOARD.button : 1) * (this.liftOf(edge.lift).broken === null ? 1 : 0.03);
  }

  private liftOf(lift: Lift): LiftState {
    return lift as LiftState;
  }

  private board(): void {
    const stormy = this.weather.sky === 'storm';
    for (const lift of this.lifts) {
      if (lift.broken !== null) continue;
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
    // Buses also use the streets that the player built.
    const path = (this.streets.length > 0 ? footpathsFor(this.land, this.layout) : streetsFor(this.land)).route(guest.at, to);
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
    // Where no street leads, a bus nobody sees helps out.
    if (!short && distance(guest.at, to) > CROWD.bus.from && this.area.has(guest.at)) guest.bus = true;
    const hurry = this.closing ? NIGHT.hurry[guest.bus ? 'bus' : 'walk'] : 1;
    let stride = (guest.bus ? CROWD.bus.speed : CROWD.walk) * hurry * STEP * CROWD.timeScale;
    let stroll = this.strolls.get(guest);
    if (!stroll || stroll.walks !== this.walks || distance(stroll.to, to) > 0.5 || distance(stroll.spot, guest.at) > 0.5) {
      const way = guest.bus ? [guest.at, to] : this.walks.beside(this.walks.route(guest.at, to), guest.lane);
      this.strolls.set(guest, (stroll = { to: { ...to }, way, next: 1, spot: guest.at, walks: this.walks }));
    }
    for (; stroll.next < stroll.way.length; stroll.next++) {
      const goal = stroll.way[stroll.next];
      const left = distance(guest.at, goal);
      if (left > stride) {
        guest.at = { x: guest.at.x + ((goal.x - guest.at.x) * stride) / left, z: guest.at.z + ((goal.z - guest.at.z) * stride) / left };
        stroll.spot = guest.at;
        return false;
      }
      guest.at = { ...goal };
      stride -= left;
    }
    guest.at = { ...to };
    this.strolls.delete(guest);
    guest.bus = false;
    return true;
  }

  private move(guest: Guest): void {
    if (guest.hurt || guest.stopped) return;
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
        if (guest.tour && edge.kind === 'ski') {
          if (this.walk(guest, along(edge.slope.path, edge.slope.length))) guest.doing = 'touring';
          return;
        }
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
        guest.skied = undefined;
        const { lift } = edge;
        if (this.liftOf(lift).broken !== null) {
          guest.mood = Math.max(0, guest.mood + REPAIR.stuck * STEP);
          if (guest.thought !== 'The lift stopped, and I was hanging in the air!') this.upset(guest, 0, 'The lift stopped, and I was hanging in the air!', { kind: 'stopped' });
          return;
        }
        guest.done += LIFTS[lift.type].speed * seconds * (this.closing ? NIGHT.hurry.lift : 1);
        const f = Math.min(1, guest.done / lift.length);
        const [a, b] = edge.kind === 'ride' ? [lift.bottom, lift.top] : [lift.top, lift.bottom];
        guest.at = { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f };
        if (f < 1) return;
        if (edge.kind === 'ride') guest.runs++;
        if (lift.type === 'button' && boards(guest)) guest.thought = 'Button lifts are hard work on a snowboard.';
        this.arriveAt(guest, edge.to);
        return;
      }
      case 'touring': {
        if (edge.kind !== 'ski') return;
        const { path, length } = edge.slope;
        // A bit slower where it is steep.
        const from = length - guest.done;
        const [a, b] = [along(path, from - 10), along(path, from + 10)];
        const grade = Math.max(0, (this.terrain.height(a.x, a.z) - this.terrain.height(b.x, b.z)) / 20);
        guest.done += (TOUR.speed / (0.8 + grade)) * seconds;
        guest.at = along(path, length - guest.done);
        if (guest.done < length) return;
        guest.done = 0;
        guest.doing = 'skiing';
        guest.thought = 'What a view from up here!';
        return;
      }
      case 'skiing': {
        if (edge.kind !== 'ski') return;
        if (guest.fallen) {
          guest.fallen = Math.max(0, guest.fallen - STEP);
          return;
        }
        const { path, length } = edge.slope;
        const from = edge.start + guest.done;
        const [a, b] = [along(path, from - 8), along(path, from + 8)];
        const grade = (this.terrain.height(a.x, a.z) - this.terrain.height(b.x, b.z)) / 16;
        // Faster where it is steep, slower on the flat, and braking before the end.
        const { use = 'ski' } = edge.slope;
        const wanted = (use === 'trail' ? this.nordicSpeed(guest.kind, grade) : (use === 'sledge' ? 6.5 : GUESTS[guest.kind].speed) * clamp(0.5 + 2.2 * grade, 0.45, 1.5))
          // Everyone has to be careful between the others.
          * (use === 'powder' || this.closing ? 1 : 1 - CROWD.slower * pressure(edge.slope as SlopeState));
        // Slowly past somebody who is hurt.
        const past = use === 'ski' && this.patrol.closuresOn(edge.slope.id).some(c => from > c.at - CLOSURE.before && from < c.at + CLOSURE.below) ? CLOSURE.slower : 1;
        const target = Math.min(wanted * past, 2.5 + (length - from) * 0.09);
        guest.speed = Math.max(1.5, guest.speed + clamp(target - guest.speed, -5 * seconds, 2.2 * seconds));
        const ahead = guest.speed * seconds * (this.closing ? NIGHT.hurry.ski : 1);
        guest.done += ahead;
        // Not at the very end, where others wait, and not on the way home.
        if (use !== 'trail' && !this.closing && length - from > 60 && this.slips() < (ahead / 1000) * FALL.perKm[guest.kind] * (use === 'park' ? FALL.park : 1)) {
          guest.fallen = FALL.seconds;
          guest.speed = 0;
          guest.thought = 'Oops! Only snow in my face.';
        }
        if (use !== 'powder') this.scrape(guest, edge.slope as SlopeState, from, edge.start + guest.done);
        const at = Math.min(edge.end, edge.start + guest.done);
        guest.at = along(path, at);
        if (at < edge.end) {
          if (use === 'ski' && !this.patrol.strikes(guest, edge.slope as SlopeState, at, ahead)) this.patrol.stops(guest, edge.slope as SlopeState, at, ahead);
          return;
        }
        if (use === 'trail') {
          guest.runs++;
          (edge.slope as TrailState).runs[0]++;
        } else this.countRun(guest, edge);
        if (use === 'powder') this.finishPowder(guest, edge.slope as PowderLine);
        else this.finishRun(guest, edge);
        this.arriveAt(guest, edge.to);
      }
    }
  }

  /** The player ran into someone on a slope. */
  knock(id: number): void {
    const guest = this.guests.find(g => g.id === id);
    if (!guest || guest.doing !== 'skiing' || guest.fallen || guest.hurt || guest.stopped) return;
    guest.fallen = FALL.seconds;
    guest.speed = 0;
    guest.thought = 'Hey! Look where you are going!';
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
    this.note(guest, `Good food in the ${table.name.toLowerCase()}.`, 1);
    this.decide(guest);
  }

  /** Slopes with junctions come in pieces. Each slope counts once on the way down, and only if they did more than cross it. */
  private countRun(guest: Guest, { slope, start, end }: Extract<Edge, { kind: 'ski' }>): void {
    const enough = Math.min(RUN_COUNTS, slope.length / 2);
    const skied = (guest.skied ??= {});
    const before = skied[slope.id] ?? 0;
    skied[slope.id] = before + end - start;
    if (before < enough && skied[slope.id] >= enough) (slope.use === 'powder' ? this.offRuns : (slope as SlopeState).runs)[0]++;
  }

  private finishRun(guest: Guest, edge: Extract<Edge, { kind: 'ski' }>): void {
    const slope = edge.slope as SlopeState;
    const trail = isTrail(slope);
    const dice = trail ? this.tracks : this.random;
    const stretch = slope.wear.slice(Math.floor(edge.start / STRETCH), Math.max(1, Math.ceil(edge.end / STRETCH)));
    const wear = stretch.reduce((sum, w) => sum + w, 0) / Math.max(1, stretch.length);
    const cover = this.cover(slope);
    // Half worn is still fine to ski.
    const smooth = clamp(1.5 - wear * 1.5, 0, 1) * (0.4 + 0.6 * cover);
    const liked = enjoys(guest, slope);
    const share = Math.min(1, (edge.end - edge.start) / 900);
    const known = guest.seen.has(slope.id) ? MOOD.repeat : 1;
    guest.mood += (liked * (0.65 + 0.35 * smooth) - 0.35) * MOOD.run * share * known;
    if (slope.use === 'sledge') {
      this.business.earn('rental', SLEDGE.price * CROWD.each * SLEDGE.days * this.mountain.wealth * share, slope.id);
      this.note(guest, 'We raced down on sledges and laughed all the way!', 1);
    } else if (slope.use === 'park' && liked > 0.7) this.note(guest, 'I landed my first big jump in the snow park!', 1);
    else if (liked > 0.7) this.note(guest, `Loved ${slope.name}!`, 1);
    else if (slope.color === 'green' && guest.kind !== 'beginner' && boards(guest)) guest.thought = `${slope.name} is so flat that I had to push my board.`;
    else if (trail) guest.thought = liked < 0.5 && guest.kind === 'beginner' ? `Phew, ${slope.name} is hard work.` : 'Nothing but my skis and my breath.';
    else if (liked < 0.5) guest.thought = `That ${slope.color} slope was too easy for me.`;
    if (!guest.seen.has(slope.id)) {
      guest.seen.add(slope.id);
      guest.mood += MOOD.newSlope * liked;
    }
    if (cover < 0.8 && dice() < (1 - cover) * 0.4) this.upset(guest, -0.02, `There is grass showing on the ${trail ? 'trail' : 'slope'}.`, { kind: 'snow' });
    if (wear > BUMPY && dice() < (wear - BUMPY) * 0.8) this.upset(guest, 0, trail ? 'The tracks are gone. Does nobody groom this?' : 'So many bumps. Does nobody groom this?', { kind: 'bumpy' });
    // There was a roll for accidents here once. Without it, everything after it would turn out differently.
    dice();
    const squeezed = pressure(slope) * MOOD.crowdedSlope * share;
    if (fullness(slope) > 1) this.upset(guest, -squeezed, `Too many people on that ${trail ? 'trail' : 'slope'}.`, { kind: 'crowded', id: slope.id });
    else guest.mood -= squeezed;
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
      ...this.buildings.filter(b => BUILDINGS[b.type].where === 'village').map(b => ({ id: b.id, ...b.at, radius: VILLAGE_GROWS })),
      ...this.lifts.map(l => ({ id: l.id, ...l.bottom, radius: VILLAGE_GROWS })),
      ...this.streets.flatMap(s => s.path.filter((_, i, all) => i % 4 === 0 || i === all.length - 1).map(p => ({ id: s.id, x: p.x, z: p.z, radius: STREET.grows }))),
    ].sort((a, b) => a.id - b.id);
    this.area = new VillageArea(this.village, this.terrain.size, this.land, things.map(({ x, z, radius }) => ({ x, z, radius })));
    this.network = buildNetwork(this.village, this.lifts, this.slopes, p => this.area.has(p));
    this.open = this.network.routes;
    this.parties.clear();
    this.countRunning();
    this.rateSpots();
    this.groups.look();
    const standing = new Set(this.buildings.map(b => b.id));
    const edges = GUEST_KINDS.map(kind => this.network.routes[kind].from.flat());
    for (const guest of this.everyone) {
      for (const role of ['hotel', 'rental', 'school', 'fedBy'] as const) {
        if (guest[role] !== null && !standing.has(guest[role])) guest[role] = null;
      }
      if (guest.evenings) guest.evenings = guest.evenings.filter(id => standing.has(id));
      // Ski patrol looks after them.
      if (guest.exit || guest.stays || guest.hurt) continue;
      const old = guest.edge;
      if (old?.kind === 'ski' && old.slope.use === 'powder' && (guest.doing === 'touring' || guest.doing === 'skiing')) {
        // The open mountain is still there; only the place it leads to may have another number.
        const end = old.slope.path[old.slope.path.length - 1];
        const to = guest.tour ? this.network.village : this.network.places.findIndex(p => p.points.some(q => distance(q, end) < 60));
        if (to >= 0) {
          guest.edge = { ...old, from: to, to };
          guest.place = to;
          continue;
        }
      }
      if (isNordic(guest)) {
        this.keepNordic(guest);
        continue;
      }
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
    this.patrol.reconnect();
    this.school.reconnect();
    this.guests = this.guests.filter(g => g.place >= 0);
    this.reroute();
    this.countGuests();
  }

  /** Cross-country skiers go on after something was built, or go home if it was their trail that is gone. */
  private keepNordic(guest: Guest): void {
    guest.place = this.network.village;
    if (guest.table) {
      if (this.buildings.includes(guest.table)) return;
      guest.table = null;
      return this.decide(guest);
    }
    const { edge } = guest;
    const trail = edge?.kind === 'ski' ? this.trails.find(t => t.id === edge.slope.id) : undefined;
    if (trail) guest.edge = this.lapOf(trail);
    else if (guest.doing === 'skiing') {
      guest.thought = 'The trail is gone, so I walk home.';
      this.leave(guest);
    } else this.decide(guest);
  }

  /** Everything that costs money every week. */
  private countRunning(): void {
    if (ROLES.school.needs && this.count(ROLES.school.needs) === 0) delete this.crew.school;
    this.running = [
      ...this.lifts.map(({ id, type, price }) => ({ id, staff: LIFT_COSTS[type].staff, power: LIFT_COSTS[type].power, upkeep: price * RUNNING.upkeep })),
      ...this.groomed.map(({ id, length, width, cannons }) => ({
        id, staff: 0, power: cannons ? Math.round(length * SNOW.cannon.powerPerMeter) : 0, upkeep: length * RUNNING.slopePerMeter * (width / SLOPE_WIDTH),
      })),
      ...this.buildings.map(({ id, type, price }) => ({ id, staff: BUILDINGS[type].staff, power: BUILDINGS[type].power, upkeep: price * RUNNING.upkeep, transport: type === 'station' ? TRAIN.weeklyCost : 0 })),
      ...(['bus', 'plane'] as const).map((way, i) => ({ id: -1 - i, staff: 0, power: 0, upkeep: 0, transport: this.mountain.contracts[way][this.contracts[way] - 1]?.weekly ?? 0 })),
      ...ROLE_NAMES.map((role, i) => ({ id: -10 - i, staff: 0, power: 0, upkeep: 0, salary: ROLES[role].bosses.find(b => b.id === this.crew[role])?.wage ?? 0 })),
    ];
  }

  /** Walks a guest to the nearest place they can go on from, or home if there is none nearby. */
  rescue(guest: Guest): void {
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
      wide: true,
      lined: true,
      mode: modeName,
      business: { money, loan, rescue, prices: { ...prices }, campaign, weeks, last },
      mood: this.mood,
      left: this.left,
      built: { ...this.built },
      lifts: this.lifts.map(({ id, name, price, type, bottom, top, carried, age, broken, crew }) => ({ id, name, price, type, bottom, top, carried, age, broken, crew })),
      slopes: this.slopes.map(({ id, name, price, points, width, wear, cannons, made, use, closed, runs, best, cups, show }) => ({ id, name, price, points, width, wear: wear.map(w => Math.round(w * 1000) / 1000), cannons, made, use: use as BuiltUse, closed, runs: [...runs], ...(best ? { best: structuredClone(best) } : {}), ...(cups ? { cups: structuredClone(cups) } : {}), ...(show ? { show: { ...show } } : {}) })),
      trails: this.trails.map(({ id, name, price, points, wear, runs, best, cups }) => ({ id, name, price, points, wear: wear.map(w => Math.round(w * 1000) / 1000), runs: [...runs], ...(best ? { best: structuredClone(best) } : {}), ...(cups ? { cups: structuredClone(cups) } : {}) })),
      buildings: this.buildings.map(({ id, name, price, type, at, turn, style, opens }) => ({ id, name, price, type, at, turn, style, ...(opens === undefined ? {} : { opens }) })),
      ...(this.streets.length > 0 ? { streets: this.streets.map(({ id, name, price, points, since }) => ({ id, name, price, points, since })) } : {}),
      weather: this.weather.save(),
      contracts: { ...this.contracts },
      rail: this.railPoints,
      goals: [...this.goals],
      groups: this.groups.save(),
      arrived: { ...this.arrived },
      nightDue: this.nightDue,
      events: this.events.save(),
      crew: { ...this.crew },
      season: structuredClone(this.season),
      winters: structuredClone(this.winters),
      ...(this.challenge ? { challenge: { ...this.challenge } } : {}),
      offPiste: this.offPiste,
      offRuns: [...this.offRuns],
      safe: this.safe && [...this.safe],
      ...(this.land ? { village: this.village } : {}),
      ...(live ? { live: this.saveLive() } : {}),
      ...(this.seasonStart ? { seasonStart: this.seasonStart } : {}),
    };
  }

  private saveLive(): Live {
    const { elapsed, now, items, lastItems } = this.business;
    const pack = ({ edge, table, seen, hurt: _, stopped: __, ...rest }: Guest): SavedGuest => ({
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
      hurt: this.patrol.save(),
      queues: this.lifts.map(l => [l.id, l.queue.map(g => g.id)]),
    };
  }

  /** Rebuilds a saved resort. Throws if the data makes no sense. */
  static load(terrain: Terrain, village: Point, seed: number, saved: Saved, place: { mountain: Mountain; land: Land } | null = null): Resort {
    if (saved.version !== 1) throw new Error('Unknown save version');
    const challenge = saved.challenge && CHALLENGES[saved.challenge.id] ? saved.challenge : null;
    const resort = new Resort(terrain, village, seed, saved.mode, place && { ...place, mountain: mountainFor(place.mountain, challenge?.id) });
    resort.challenge = challenge && { ...challenge };
    resort.business.credit = challenge ? (CHALLENGES[challenge.id].credit ?? null) : null;
    const { business } = resort;
    Object.assign(business, structuredClone(saved.business));
    if (![business.money, business.loan, business.weeks, business.campaign, business.prices.pass, saved.left].every(Number.isFinite)) {
      throw new Error('Broken numbers in the save');
    }
    resort.mood = saved.mood === null ? null : clamp(Number(saved.mood), 0, 1);
    resort.left = saved.left;
    resort.built = { ...saved.built, trails: saved.built.trails ?? 0, streets: saved.built.streets ?? 0 };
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
    if (saved.events) resort.events.restore(saved.events);
    for (const role of ROLE_NAMES) {
      const id = saved.crew?.[role];
      if (ROLES[role].bosses.some(b => b.id === id)) resort.crew[role] = id;
    }
    resort.winters = mended(saved.winters ?? []);
    resort.offPiste = saved.offPiste ?? true;
    resort.offRuns = weekly(saved.offRuns);
    resort.safe = saved.safe ? new Set(saved.safe) : null;
    const ids = [...saved.lifts, ...saved.slopes, ...(saved.trails ?? []), ...saved.buildings, ...(saved.streets ?? []), ...(saved.live?.guests ?? []), ...(saved.live?.asleep ?? [])].map(o => o.id ?? 0);
    resort.nextId = ids.reduce((high, id) => Math.max(high, id), 0) + 1;
    for (const { type, bottom, top, id, age = 0, broken = null, crew = false, ...rest } of saved.lifts) {
      const plan = planLift(terrain, type, bottom, top);
      if (!plan.problem) resort.lifts.push({ ...plan, ...rest, id: id ?? resort.nextId++, queue: [], turn: 0, clock: 0, age, broken, crew });
    }
    for (const { points, id, width, wear, cannons = false, made = 0, use = 'ski', closed = 0, runs, ...rest } of saved.slopes) {
      if (!(use in USES) || (use as string) === 'trail') throw new Error('Unknown slope');
      const plan = planSlope(terrain, points, use === 'sledge' ? SLEDGE.width : clamp(width ?? SLOPE_WIDTH - WIDENED, WIDTHS.min - WIDENED, WIDTHS.max));
      if (!plan.problem) resort.slopes.push({ ...plan, ...rest, id: id ?? resort.nextId++, skiers: 0, ...resort.wearOf(plan.length, wear), cannons, made, use, closed, runs: weekly(runs) });
    }
    for (const { points, ...rest } of saved.trails ?? []) {
      // The village can have grown around its start, or away from it.
      const plan = planTrail(terrain, points, () => true);
      if (!plan.problem) resort.trails.push(resort.newTrail(plan, { ...rest, runs: weekly(rest.runs) }));
    }
    for (const b of saved.buildings) {
      if (!BUILDINGS[b.type]) throw new Error('Unknown building');
      resort.buildings.push({ ...b, id: b.id ?? resort.nextId++, style: b.style ?? resort.nextStyle(b.type), guests: 0 });
    }
    for (const { points, ...rest } of saved.streets ?? []) if (points.length > 1) resort.pave(points, rest);
    if (!saved.wide) resort.widen();
    resort.groups.restore(saved.groups);
    resort.changed();
    if (!saved.lined) resort.lineUp();
    if (saved.live) resort.resume(structuredClone(saved.live));
    resort.season = resumeSeason(saved.season, resort, saved.live !== undefined);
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
    const lost: Guest[] = [];
    for (const { edge, table, seen, diary = [], ...rest } of live.guests) {
      const lap = edge && rest.group === 'nordic' ? this.trails.find(t => t.id === edge.id) : undefined;
      const off = edge && edge.kind === 'ski' && edge.id < 0 ? this.powder.find(l => l.id === edge.id) : undefined;
      const way: Edge | null | undefined = lap ? this.lapOf(lap) : off ? { kind: 'ski', slope: off, start: 0, end: off.length, from: off.from, to: off.to } : edge && edges[rest.kind].find(e => e.kind === edge.kind && thingOf(e) === edge.id && Math.abs(startAt(e) - edge.start) < 1 && e.to === edge.to);
      const eats = this.buildings.find(b => b.id === table) ?? null;
      // A guest whose way can't be found has gone home.
      const guest: Guest = { ...rest, way: rest.way ?? 'car', edge: way ?? null, table: eats, seen: new Set(seen), diary };
      if (way || eats || guest.exit) this.guests.push(guest);
      else if (edge && edge.id < 0) lost.push(guest);
    }
    this.asleep = (live.asleep ?? []).map(({ seen, diary = [], ...rest }) => ({ ...rest, diary, edge: null, table: null, exit: undefined, seen: new Set(seen) }));
    const byId = new Map(this.guests.map(g => [g.id, g]));
    for (const [id, waiting] of live.queues) {
      const lift = this.lifts.find(l => l.id === id);
      if (lift) lift.queue = waiting.flatMap(g => byId.get(g) ?? []);
    }
    for (const guest of lost) {
      this.guests.push(guest);
      this.rescue(guest);
    }
    this.guests = this.guests.filter(g => g.place >= 0);
    this.patrol.restore(live.hurt ?? []);
    this.countGuests();
  }
}
