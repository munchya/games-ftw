import { seeded } from '../../../shared/random';
import type { Land } from './land';
import { climb, FLAT, FLAT_ICE, iceClimb, iceSpots, marketAt, measured, type Meeting, type Pose, ring, rinkAt, ROOM, type Seat, seated, standAt, unbuilt, type Walk, walking } from './nightlife';
import type { Resort } from './resort';
import { along, type PathPoint } from './slope';
import type { Layout } from './layout';
import type { Walks } from './walks';
import { footpathsFor, streetsFor } from './streets';
import { distance, type Point, type Terrain } from './terrain';

/** Houses that belong together, with the places where their people meet. */
export interface Quarter {
  at: Point;
  houses: Point[];
  places: Meeting[];
}

/** Meters from the middle of a quarter to its last house. */
const QUARTER = 190;
/** Houses a quarter needs for a hut, a market or an ice rink of its own. */
const LARGE = 14;
/** Locals for each house, and the most that are ever drawn. */
const LOCALS = { each: 0.45, most: 760, square: 26 };
/** How often people choose a hut, a market or a rink over a spot next to a house. */
const POPULAR = 0.6;
/** The most who move into new houses along the player's streets. */
export const NEWCOMERS = 60;
const CARS = { each: 1 / 45, least: 4, most: 28, speed: 40 };
/** Shorter ways than this go around the houses, longer ones along the streets. */
const ON_FOOT = 260;
/** Meters people walk to a place in a straight line, and to the ones around the square. */
const REACH = { place: 330, square: 420 };
const SPEED = 12;
/** How many locals can set off in a second. Usually far fewer want to. */
const LEAVING = 120;
const LAMP_GAP = 65;
const MOST_LAMPS = 420;
const SMALL = { table: 7, chat: 4, snowman: 7, tag: 9 };
export const roomOf = ({ what }: Meeting): number => ({ ...ROOM, ...SMALL, dinner: 0 })[what];

/** The ground a place covers. */
export const groundOf = (place: Meeting): { at: Point; room: number }[] => (place.what === 'rink' ? iceSpots(place) : [place.at]).map(at => ({ at, room: roomOf(place) }));

function small(what: keyof typeof SMALL, at: Point, luck: number): Meeting {
  const place: Meeting = { what, at, turn: luck * Math.PI * 2, tables: [], seats: [] };
  if (what === 'table') return { ...place, tables: [at], seats: ring(at, 4.6, 3, true, luck * 6) };
  if (what === 'chat') return { ...place, seats: ring(at, 2.9, luck < 0.5 ? 2 : 3, false, luck * 6) };
  if (what === 'snowman') return { ...place, seats: ring(at, 4.6, 3, false, luck * 6).map(s => ({ ...s, child: true })) };
  place.seats = [0, 1, 2, 3].map(i => ({ ...at, face: 0, child: true, round: { rink: place, from: i / 4 + (i % 2) * 0.06 } }));
  return place;
}

/** Splits all houses into quarters, the densest first, and finds free ground for people to meet in each. */
function split(land: Land, terrain: Terrain): Quarter[] {
  const random = seeded(41);
  const close = (p: Point, reach: number) => land.houses.filter(h => distance(h, p) < reach);
  const dense = land.houses.map(h => ({ h, near: close(h, 120).length })).sort((a, b) => b.near - a.near);
  const left = new Set(land.houses);
  const quarters: Quarter[] = [];
  const used: { at: Point; room: number }[] = [];
  const free = (p: Point, room: number): boolean =>
    terrain.inside(p) &&
    !['water', 'rock', 'wild', 'marsh'].includes(land.at(p)) &&
    !land.houseNear(p, room) &&
    !land.roadNear(p, room + 4) &&
    !land.laneNear(p, room + 3) &&
    !land.streamNear(p, room) &&
    used.every(u => distance(u.at, p) >= u.room + room);
  for (const { h: first } of dense) {
    if (!left.has(first)) continue;
    const houses = close(first, QUARTER).filter(h => left.has(h));
    for (const h of houses) left.delete(h);
    const at = { x: houses.reduce((sum, h) => sum + h.x, 0) / houses.length, z: houses.reduce((sum, h) => sum + h.z, 0) / houses.length };
    const places: Meeting[] = [];
    const large = ['market', 'stand', 'rink'] as const;
    for (let k = 0; houses.length >= LARGE && k < large.length && places.length === 0; k++) {
      const what = large[(quarters.length + k) % large.length];
      const room = ROOM[what];
      for (let away = 0; away <= 150 && places.length === 0; away += 10) {
        for (let i = 0; i < 16 && places.length === 0; i++) {
          const p = { x: at.x + Math.sin(i / 2.546) * away, z: at.z + Math.cos(i / 2.546) * away };
          const turn = Math.atan2(at.x - p.x, at.z - p.z);
          if (what === 'rink' ? iceClimb(terrain, p, turn) > FLAT_ICE * 0.7 : climb(terrain, p, room) > FLAT) continue;
          const place = what === 'stand' ? standAt(p, turn) : what === 'market' ? marketAt(p, turn) : rinkAt(p, turn);
          const ground = groundOf(place);
          if (!ground.every(g => free(g.at, g.room))) continue;
          places.push(place);
          used.push(...ground);
        }
      }
    }
    // The rest next to someone's house.
    const kinds = ['chat', 'snowman', 'table', 'chat', 'tag'] as const;
    const wanted = Math.max(1, Math.round(houses.length / 6));
    for (let k = 0; k < wanted; k++) {
      const any = kinds[Math.floor(random() * kinds.length)];
      // Where few live there may be no children.
      const what = places.length === 0 && (any === 'snowman' || any === 'tag') ? 'chat' : any;
      const room = SMALL[what];
      for (let tries = 0; tries < 24; tries++) {
        const h = houses[Math.floor(random() * houses.length)];
        const [a, away] = [random() * Math.PI * 2, Math.max(h.w, h.d) / 2 + room + 1 + random() * 18];
        const p = { x: h.x + Math.sin(a) * away, z: h.z + Math.cos(a) * away };
        if (!free(p, room) || climb(terrain, p, room) > room * 0.45) continue;
        places.push(small(what, p, random()));
        used.push({ at: p, room });
        break;
      }
    }
    // Lone houses on steep ground: at least a spot in front of the door.
    for (let tries = 0; places.length === 0 && tries < 80; tries++) {
      const h = houses[Math.floor(random() * houses.length)];
      const [a, away] = [random() * Math.PI * 2, Math.max(h.w, h.d) / 2 + 4 + random() * 14];
      const p = { x: h.x + Math.sin(a) * away, z: h.z + Math.cos(a) * away };
      if (!terrain.inside(p) || land.at(p) === 'water' || land.houseNear(p, 4) || land.roadNear(p, 7) || used.some(u => distance(u.at, p) < u.room + 4)) continue;
      places.push(small('chat', p, random()));
      used.push({ at: p, room: 4 });
    }
    quarters.push({ at, houses, places });
  }
  return quarters;
}

const known = new WeakMap<Land, { quarters: Quarter[]; lamps: Point[] }>();
/** The quarters of a place and the lamps along its streets, worked out once. */
export function townOf(land: Land, terrain: Terrain): { quarters: Quarter[]; lamps: Point[] } {
  let town = known.get(land);
  if (!town) known.set(land, (town = { quarters: split(land, terrain), lamps: lampsAlong(land) }));
  return town;
}

/** Lamps beside the streets, wherever people live. */
function lampsAlong(land: Land): Point[] {
  const { map } = land;
  const lamps: Point[] = [];
  for (const line of [map.road, ...map.main, ...map.small]) {
    let next = LAMP_GAP / 2;
    for (let i = 2; i < line.length; i += 2) {
      const [ax, az, bx, bz] = line.slice(i - 2, i + 2);
      const run = Math.hypot(bx - ax, bz - az);
      for (; next < run; next += LAMP_GAP) {
        const f = next / run;
        const p = { x: ax + (bx - ax) * f - ((bz - az) / run) * 8, z: az + (bz - az) * f + ((bx - ax) / run) * 8 };
        if (land.houseNear(p, 45) && !land.houseNear(p, 2) && !land.roadNear(p, 5) && !land.laneNear(p, 4) && lamps.every(l => distance(l, p) > LAMP_GAP * 0.7)) lamps.push(p);
      }
      next -= run;
    }
  }
  // Too many for a large town: every part of it keeps the same share.
  const share = Math.min(1, MOST_LAMPS / lamps.length);
  return lamps.filter((_, i) => Math.floor(i * share) !== Math.floor((i + 1) * share));
}

/** Someone who lives here. */
export interface Local {
  home: Point;
  child: boolean;
  dog: boolean;
  /** 0 to 1, so not everyone looks and moves the same. */
  luck: number;
  /** Where they are when they aren't walking. */
  spot: Point;
  walk: Walk | null;
  place: Meeting | null;
  seat: Seat | null;
  /** When they set off again. */
  until: number;
}

export interface Car {
  path: PathPoint[] | null;
  at: number;
  /** Where it waits, out of sight, until it drives again. */
  spot: Point;
  until: number;
}

/** The people who live in the houses: day and night they walk the streets, visit each other and meet. Only for looking at. */
export class Townlife {
  readonly locals: Local[] = [];
  readonly cars: Car[] = [];
  readonly quarters: Quarter[];
  readonly lamps: Point[];
  /** Places nothing was built on, and those around the square while they are free. */
  open: Meeting[] = [];
  private square: Meeting[] = [];
  private time = 0;
  private readonly random = seeded(83);
  private readonly taken = new Set<Seat>();
  /** Ways around the houses, once there is a resort. */
  private walks: Walks | null = null;
  /** The old houses around the square. */
  private central: Quarter | null = null;
  /** The new houses along each street that the player built. */
  private fresh: Quarter[] = [];
  /** For each quarter the places its people go to. */
  private readonly near = new Map<Quarter, Meeting[]>();
  private readonly quarterOf = new Map<Point, Quarter>();
  private readonly around = new Map<Quarter, Point[]>();

  constructor(
    private readonly land: Land,
    terrain: Terrain,
    private readonly village: Point,
    /** The old houses around the square, which are not on the map. */
    cottages: Point[] = [],
    private layout: Layout = { streets: [], lots: [], church: { at: village, turn: 0 }, things: [] },
  ) {
    const { quarters, lamps } = townOf(land, terrain);
    this.quarters = quarters;
    this.lamps = lamps;
    const { random } = this;
    const each = Math.min(LOCALS.each, (LOCALS.most - LOCALS.square - quarters.length) / Math.max(1, land.houses.length));
    for (const q of quarters) {
      for (const h of q.houses) this.quarterOf.set(h, q);
      this.around.set(q, quarters.filter(o => distance(o.at, q.at) < 420).flatMap(o => o.houses));
      this.settle(q, Math.max(1, Math.round(q.houses.length * each)));
    }
    // The square is never empty, even where few houses stand around it.
    const close = land.houses.filter(h => distance(h, village) < 250);
    const homes = cottages.length > 0 ? cottages : close;
    if (homes.length > 0) {
      const middle: Quarter = { at: village, houses: homes, places: [] };
      for (const h of cottages) this.quarterOf.set(h, middle);
      if (cottages.length > 0) {
        this.around.set(middle, [...cottages, ...close]);
        this.central = middle;
      }
      this.settle(middle, LOCALS.square);
    }
    const count = land.houses.length ? Math.min(CARS.most, Math.max(CARS.least, Math.round(land.houses.length * CARS.each))) : 0;
    for (let i = 0; i < count; i++) this.cars.push({ path: null, at: 0, spot: this.pick(land.houses), until: random() * 8 });
  }

  private settle({ houses }: Quarter, count: number): void {
    const { random } = this;
    for (let i = 0; i < count; i++) {
      const home = this.pick(houses);
      const child = random() < 0.3;
      this.locals.push({ home, child, dog: !child && random() < 0.16, luck: random(), spot: home, walk: null, place: null, seat: null, until: random() * 14 });
    }
  }

  private pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.random() * list.length)];
  }

  /** Follows what was built. `square` are the places around the village square, with everything else that stands there. */
  sync(resort: Resort, square: Meeting[], standing: { at: Point; room: number }[]): void {
    this.walks = resort.walks;
    this.layout = resort.layout;
    this.moveIn(resort);
    const clear = unbuilt(resort);
    const used = [...standing, ...square.flatMap(m => (m.what === 'dinner' ? m.tables.map(at => ({ at, room: 6 })) : groundOf(m)))];
    const free = (p: Point, room: number) => distance(p, resort.village) > 42 + room && clear(p, room) && used.every(u => distance(u.at, p) >= u.room + room);
    const first = this.open.length === 0;
    this.square = square;
    this.open = this.quarters.flatMap(q => q.places.filter(m => groundOf(m).every(g => free(g.at, g.room))));
    for (const q of [...this.quarters, ...(this.central ? [this.central] : [])]) {
      // Whoever lives far from the others mostly stays around the house.
      const lonely = q.houses.length < 6 && q !== this.central;
      this.near.set(q, this.open.filter(m => (lonely ? q.places.includes(m) : distance(m.at, q.at) < REACH.place)));
    }
    // Those along a new street also meet on it, however far from the square it is.
    for (const q of this.fresh) this.near.set(q, [...this.open, ...square].filter(m => distance(m.at, q.at) < REACH.place));
    this.sendHome(m => !this.open.includes(m) && !square.includes(m));
    if (!first) return;
    // Many are out already when the player arrives.
    for (const local of this.locals) {
      if (this.random() < 0.35) continue;
      const choice = this.choose(local, true);
      if (!choice) continue;
      this.taken.add(choice.seat);
      Object.assign(local, { ...choice, until: this.random() * 16 });
    }
  }

  /** People come to live in the new houses along the player's streets, and leave with them. */
  private moveIn({ streets, standing, village }: Resort): void {
    const next = streets.flatMap(({ path, lots, homes }) => {
      const houses = lots.slice(0, homes).filter(l => standing.has(l)).map(l => l.at);
      return houses.length > 0 ? [{ at: along(path, path[path.length - 1].at / 2), houses, places: [] }] : [];
    });
    const key = (list: Quarter[]) => list.map(q => q.houses.map(h => `${h.x},${h.z}`).join()).join('|');
    if (key(next) === key(this.fresh)) return;
    const old = new Set(this.fresh.flatMap(q => q.houses));
    const now = new Set(next.flatMap(q => q.houses));
    for (const q of this.fresh) this.near.delete(q);
    const stay = this.locals.filter(l => {
      if (!old.has(l.home) || now.has(l.home)) return true;
      if (l.seat) this.taken.delete(l.seat);
      return false;
    });
    this.locals.splice(0, this.locals.length, ...stay);
    this.fresh = next;
    const lived = new Set(stay.map(l => l.home));
    let room = NEWCOMERS - stay.filter(l => now.has(l.home)).length;
    for (const q of next) {
      const close = this.quarters.filter(o => distance(o.at, q.at) < 420).flatMap(o => o.houses);
      this.around.set(q, [...q.houses, ...close, ...(distance(q.at, village) < REACH.square ? (this.central?.houses ?? []) : [])]);
      for (const h of q.houses) {
        this.quarterOf.set(h, q);
        if (lived.has(h) || room <= 0) continue;
        this.settle({ ...q, houses: [h] }, 1);
        room--;
      }
    }
    // Whoever visits a house that is gone goes home.
    for (const l of this.locals) if (old.has(l.spot) && !now.has(l.spot)) Object.assign(l, { spot: l.home, walk: null });
  }

  lampsFor(resort: Resort): Point[] {
    const clear = unbuilt(resort);
    return this.lamps.filter(p => distance(p, resort.village) > 45 && clear(p, 2));
  }

  private sendHome(which: (place: Meeting) => boolean): void {
    for (const local of this.locals) if (local.place && which(local.place)) this.go(local, null, local.home);
  }

  /** A free place close to home. */
  private choose({ home, child, place }: Local, square: boolean): { place: Meeting; seat: Seat } | null {
    const quarter = this.quarterOf.get(home)!;
    const places = this.near.get(quarter) ?? [];
    const all = square && distance(quarter.at, this.village) < REACH.square ? [...places, ...this.square] : places;
    const popular = all.filter(m => m.what in ROOM || m.what === 'dinner');
    for (let tries = 0; tries < 6 && all.length > 0; tries++) {
      const next = this.pick(popular.length > 0 && this.random() < POPULAR ? popular : all);
      if (next === place) continue;
      const seat = next.seats.find(s => !s.inside && !this.taken.has(s) && (!s.child || child));
      if (seat) return { place: next, seat };
    }
    return null;
  }

  /** Whether someone can walk straight there, without going through a house or a lake. */
  private straight(from: Point, to: Point): boolean {
    const far = distance(from, to);
    const [start, end] = [this.land.houseNear(from, 1), this.land.houseNear(to, 1)];
    for (let d = 6; d < far; d += 6) {
      const p = { x: from.x + ((to.x - from.x) * d) / far, z: from.z + ((to.z - from.z) * d) / far };
      const house = this.land.houseNear(p, 1);
      if ((house && house !== start && house !== end) || this.land.at(p) === 'water') return false;
    }
    return true;
  }

  private way(from: Point, to: Point, side: number): Point[] | null {
    const direct = distance(from, to);
    if (this.walks && direct < ON_FOOT) return this.walks.route(from, to);
    if (direct < 60 && this.straight(from, to)) return [from, to];
    const limit = direct * 2.5 + 150;
    const street = footpathsFor(this.land, this.layout).route(from, to, limit);
    if (!street || street[street.length - 1].at > limit) return direct < 250 && this.straight(from, to) ? [from, to] : null;
    // Beside the street, so buses and cars have room.
    const beside = street.map((p, i) => {
      const [a, b] = [street[Math.max(0, i - 1)], street[Math.min(street.length - 1, i + 1)]];
      const run = distance(a, b) || 1;
      return { x: p.x - ((b.z - a.z) / run) * side, z: p.z + ((b.x - a.x) / run) * side };
    });
    const { walks } = this;
    if (!walks) return [from, ...beside, to];
    return [...walks.route(from, beside[0]), ...beside.slice(1, -1), ...walks.route(beside[beside.length - 1], to)];
  }

  /** Sets off to a place, or to a house. Returns false if there is no way. */
  private go(local: Local, to: { place: Meeting; seat: Seat } | null, house: Point): boolean {
    const { time } = this;
    const here = this.poseOf(local) ?? local.spot;
    const goal = to ? seated(to.seat, time) : house;
    let points = this.way(here, goal, 4 + local.luck * 2.5);
    if (!points) {
      if (to || house !== local.home) return false;
      // Everyone gets home somehow.
      points = [here, house];
    }
    const takes = Math.max(0.5, measured(points)[points.length - 1].at / (SPEED * (0.85 + local.luck * 0.4)));
    // Skaters move on meanwhile.
    if (to) points[points.length - 1] = seated(to.seat, time + takes);
    if (local.seat) this.taken.delete(local.seat);
    if (to) this.taken.add(to.seat);
    local.walk = { path: measured(points.map(({ x, z }) => ({ x, z }))), from: time, until: time + takes };
    local.place = to?.place ?? null;
    local.seat = to?.seat ?? null;
    local.spot = to ? to.seat : house;
    local.until = time + takes + (to ? 9 + this.random() * 16 : 2 + this.random() * 7);
    return true;
  }

  /** `square` is false at night, when guests meet around the village square. */
  step(seconds: number, square: boolean): void {
    this.time += seconds;
    const { time, random } = this;
    if (!square) this.sendHome(m => this.square.includes(m));
    // Finding a way takes time, so if many want to leave at once, some wait for the next picture.
    let leaving = Math.max(1, Math.round(seconds * LEAVING));
    for (const local of this.locals) {
      if (local.walk && time >= local.walk.until) local.walk = null;
      if (local.walk || time < local.until || leaving-- <= 0) continue;
      // Out to a place, over to someone's house, or home.
      const luck = random();
      if (local.place && luck < 0.4 && this.go(local, null, local.home)) continue;
      const choice = luck < 0.75 ? this.choose(local, square) : null;
      if (choice && this.go(local, choice, local.home)) continue;
      const house = this.pick(this.around.get(this.quarterOf.get(local.home)!)!);
      if (house === local.spot || !this.go(local, null, house)) local.until = time + 1 + random() * 3;
    }
    for (const car of this.cars) {
      if (car.path) {
        car.at += seconds * CARS.speed;
        if (car.at < car.path[car.path.length - 1].at) continue;
        car.spot = car.path[car.path.length - 1];
        car.path = null;
        car.until = time + 1 + random() * 6;
      } else if (time >= car.until) {
        const to = this.pick(this.land.houses);
        const far = distance(car.spot, to);
        if (far > 250 && far < 1600) car.path = streetsFor(this.land).route(car.spot, to, far * 2);
        car.at = 0;
        car.until = time + 0.5 + random();
        // Stuck at the end of a street: another car somewhere else.
        if (!car.path && random() < 0.3) car.spot = this.pick(this.land.houses);
      }
    }
  }

  /** What someone does now, or null while they are in a house. */
  poseOf({ walk, seat, place }: Local): Pose | null {
    if (walk && this.time < walk.until) return walking(walk, this.time);
    if (!seat) return null;
    const { x, z, face } = seated(seat, this.time);
    return { x, z, face, meeting: place, inside: false, doing: seat.round ? (place?.what === 'rink' ? 'skating' : 'running') : seat.sits ? 'sitting' : 'standing' };
  }

  /** How many people are at a place. */
  at(place: Meeting): number {
    return this.locals.filter(l => l.place === place && !l.walk).length;
  }
}

/** Where a car is and which way it drives, on the right side of the street. */
export function carAt({ path, at }: Car): (Point & { face: number }) | null {
  if (!path) return null;
  const [p, a, b] = [along(path, at), along(path, at - 6), along(path, at + 6)];
  const run = distance(a, b) || 1;
  return { x: p.x - ((b.z - a.z) / run) * 2.6, z: p.z + ((b.x - a.x) / run) * 2.6, face: Math.atan2(b.x - a.x, b.z - a.z) };
}
