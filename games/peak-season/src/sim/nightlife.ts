import { seeded } from '../../../shared/random';
import { BUILDINGS } from '../data/buildings';
import type { GuestKind } from '../data/guests';
import { NIGHT } from '../data/weather';
import { closest } from './network';
import type { BuildingState, Guest, Resort } from './resort';
import { beside } from './layout';
import { distance, type Point, type Terrain } from './terrain';

/** Where someone stands, sits or skates. */
export interface Seat extends Point {
  /** Which way they look. */
  face: number;
  sits?: boolean;
  /** Behind the door, so nobody sees them. */
  inside?: boolean;
  /** Skates around this rink, starting at this part of a round. */
  round?: { rink: Meeting; from: number };
  /** Only children play here. */
  child?: boolean;
}

/** A place where people meet at night. */
export interface Meeting {
  what: 'market' | 'stand' | 'rink' | 'dinner' | 'table' | 'chat' | 'snowman' | 'tag';
  at: Point;
  turn: number;
  /** Tables, for dinner and the market. */
  tables: Point[];
  seats: Seat[];
  /** The hotel or restaurant it belongs to. */
  building?: number;
}

/** Meters from its middle that each needs, and for the ice from each of its `iceSpots`. */
export const ROOM = { market: 17, rink: 23, stand: 12 };
/** Half the length and width of the ice, as large as for ice hockey, how wide the skaters go and how many there are. */
export const ICE = { x: 30, z: 18, skateX: 24, skateZ: 12.5, skaters: 14 };
/** Meters of climb across a place that is still flat enough. The ice has a base that makes it level. */
export const FLAT = 5;
export const FLAT_ICE = 10;
/** Nobody walks farther than this at night. */
const REACH = 190;
const LOCALS = 16;
const MOST = 110;
/** Meters per second on foot, and the seconds a walk may take. */
const WALK = { speed: 26, least: 1.4, most: 6 };

const turned = (at: Point, turn: number, x: number, z: number): Point => ({ x: at.x + Math.cos(turn) * x + Math.sin(turn) * z, z: at.z - Math.sin(turn) * x + Math.cos(turn) * z });
/** Seats in a ring, everyone looking at the middle. */
export const ring = (at: Point, away: number, count: number, sits = false, from = 0): Seat[] =>
  Array.from({ length: count }, (_, i) => {
    const a = from + (i / count) * Math.PI * 2;
    return { x: at.x + Math.sin(a) * away, z: at.z + Math.cos(a) * away, face: a + Math.PI, sits };
  });

/** The ice is long, so it needs room around three points along it rather than one. */
export const iceSpots = ({ at, turn }: Pick<Meeting, 'at' | 'turn'>): Point[] => [-18, 0, 18].map(x => turned(at, turn, x, 0));
/** The ground under the ice, at its edges and in between. */
const underIce = (terrain: Terrain, at: Point, turn: number): number[] =>
  [-1, -0.5, 0, 0.5, 1].flatMap(i => [-1, 0, 1].map(k => turned(at, turn, i * (ICE.x + 1), k * (ICE.z + 1)))).map(p => terrain.height(p.x, p.z));
/** The ice is level, so it lies as high as the highest ground under it. */
export const iceHeight = (terrain: Terrain, { at, turn }: Pick<Meeting, 'at' | 'turn'>): number => Math.max(...underIce(terrain, at, turn)) + 0.6;
/** Meters between the lowest and the highest ground under the ice. */
export function iceClimb(terrain: Terrain, at: Point, turn: number): number {
  const heights = underIce(terrain, at, turn);
  return Math.max(...heights) - Math.min(...heights);
}

/** Meters between the lowest and the highest ground of a place. */
export function climb(terrain: Terrain, p: Point, room: number): number {
  const heights = [-1, 0, 1].flatMap(i => [-1, 0, 1].map(k => terrain.height(p.x + i * room * 0.7, p.z + k * room * 0.7)));
  return Math.max(...heights) - Math.min(...heights);
}

/** Tells whether a place is clear of everything the player built. */
export function unbuilt({ buildings, lifts, groomed, road, rail, layout }: Resort): (p: Point, room: number, own?: number) => boolean {
  const paths = [...groomed.map(s => ({ path: s.path, room: s.width / 2 })), ...lifts.map(l => ({ path: [{ ...l.bottom, at: 0 }, { ...l.top, at: l.length }], room: 6 })), { path: road.filter(p => p.at > 40), room: 8 }, ...layout.streets.map(s => ({ path: s.path, room: s.half })), ...(rail ? [{ path: rail, room: 8 }] : [])];
  return (p, room, own) => buildings.every(b => b.id === own || distance(b.at, p) >= BUILDINGS[b.type].radius + room) && paths.every(({ path, room: wide }) => closest(path, p).away >= wide + room);
}

/** A market with two tables. */
export function marketAt(at: Point, turn: number): Meeting {
  const tables = [-8.5, 8.5].map(x => turned(at, turn, x, 6));
  return { what: 'market', at, turn, tables, seats: tables.flatMap((t, i) => ring(t, 5.2, 4, false, i + 0.4)) };
}
/** One hut with hot drinks and a table in front of it. */
export function standAt(at: Point, turn: number): Meeting {
  const table = turned(at, turn, 0, 4);
  return { what: 'stand', at, turn, tables: [table], seats: ring(table, 5.2, 6, false, 0.3) };
}
export function rinkAt(at: Point, turn: number): Meeting {
  const rink: Meeting = { what: 'rink', at, turn, tables: [], seats: [] };
  for (let i = 0; i < ICE.skaters; i++) rink.seats.push({ ...skating(rink, i / ICE.skaters), round: { rink, from: i / ICE.skaters } });
  return rink;
}

/** Where people can meet: on free, flat ground close to the square, and at the player's restaurants and hotels. */
export function meetings(resort: Resort, taken: { at: Point; room: number }[]): Meeting[] {
  const { village, land, terrain, buildings, groomed, lifts, layout } = resort;
  const used = [...taken];
  const clear = unbuilt(resort);
  const free = (p: Point, room: number, own?: number): boolean =>
    terrain.inside(p) && !(land && (land.houseNear(p, room) || land.at(p) === 'water' || land.roadNear(p, room + 4))) && used.every(u => distance(u.at, p) >= u.room + room) && clear(p, room, own);
  const facing = (at: Point) => (distance(at, village) < 1 ? 0 : Math.atan2(village.x - at.x, village.z - at.z));
  const find = (room: number): Point | null => {
    let best: Point | null = null;
    let least = Infinity;
    for (let away = 0; away <= 250 && away < least; away += 8) {
      for (let k = 0; k < (away ? 20 : 1); k++) {
        const a = (k / 20) * Math.PI * 2;
        const p = { x: village.x + Math.sin(a) * away, z: village.z + Math.cos(a) * away };
        const rise = climb(terrain, p, room);
        const cost = away + rise * (60 / FLAT);
        if (rise > FLAT || cost >= least || !free(p, room)) continue;
        [best, least] = [p, cost];
      }
    }
    if (best) used.push({ at: best, room });
    return best;
  };
  /** The ice may also lie with its short side to the square, where that leaves it closer or flatter. */
  const findIce = (): Meeting | null => {
    let best: Pick<Meeting, 'at' | 'turn'> | null = null;
    let least = Infinity;
    for (let away = 0; away <= 250 && away < least; away += 8) {
      for (let k = 0; k < (away ? 20 : 1); k++) {
        const a = (k / 20) * Math.PI * 2;
        const at = { x: village.x + Math.sin(a) * away, z: village.z + Math.cos(a) * away };
        for (const turn of [facing(at), facing(at) + Math.PI / 2]) {
          const rise = iceClimb(terrain, at, turn);
          const cost = away + rise * (60 / FLAT_ICE);
          if (rise > FLAT_ICE || cost >= least || !iceSpots({ at, turn }).every(p => free(p, ROOM.rink))) continue;
          [best, least] = [{ at, turn }, cost];
        }
      }
    }
    if (!best) return null;
    for (const at of iceSpots(best)) used.push({ at, room: ROOM.rink });
    return rinkAt(best.at, best.turn);
  };
  const found: Meeting[] = [];

  const market = find(ROOM.market);
  if (market) found.push(marketAt(market, facing(market)));
  const ice = findIce();
  if (ice) found.push(ice);
  const stand = find(ROOM.stand);
  if (stand) found.push(standAt(stand, facing(stand)));
  // People stop to talk along the streets, in front of the shops.
  const passable = (p: Point) => buildings.every(b => distance(b.at, p) > BUILDINGS[b.type].radius) && groomed.every(s => closest(s.path, p).away > s.width / 2 + 4) && lifts.every(l => [l.bottom, l.top].every(q => distance(q, p) > 14));
  for (const { path, half } of layout.streets) {
    for (let at = distance(path[0], village) < 1 ? 58 : 24, i = 0; at < path[path.length - 1].at - 8; at += 23, i++) {
      const spot = beside(path, at, (i % 2 ? 1 : -1) * (half - 2.6));
      if (passable(spot.at) && used.every(u => distance(u.at, spot.at) >= u.room + 1)) found.push({ what: 'chat', at: spot.at, turn: spot.turn, tables: [], seats: ring(spot.at, 1.9, 2 + (i % 2), false, i * 1.3) });
    }
  }
  for (const b of buildings) {
    if ((b.opens ?? 0) > resort.business.weeks) continue;
    if (b.type === 'restaurant' || b.type === 'fine') {
      // Tables outside, in front or beside it where there is most room, and the warm room behind the door.
      const sides = [0, 1, -1, 2].map(side => [-13, 0, 13].map(x => turned(b.at, b.turn + (side * Math.PI) / 2, x, BUILDINGS.restaurant.radius + 7)).filter(t => free(t, 6, b.id) && climb(terrain, t, 6) < FLAT));
      const [front, right, left, back] = sides;
      const tables = [front, right, left].reduce((most, side) => (side.length > most.length ? side : most));
      if (tables.length === 0) tables.push(...back);
      for (const at of tables) used.push({ at, room: 6 });
      const inside = Array.from({ length: BUILDINGS.restaurant.room! }, () => ({ ...b.at, face: 0, inside: true }));
      found.push({ what: 'dinner', at: b.at, turn: b.turn, tables, seats: [...tables.flatMap((t, i) => ring(t, 4.6, 3, true, i)), ...inside], building: b.id });
    } else if (BUILDINGS[b.type].room && b.type.endsWith('Hotel') && distance(b.at, village) > REACH) {
      // Too far from the square: these guests meet in front of their hotel.
      const spots = [0, 1, -1, 2].map(side => turned(b.at, b.turn + (side * Math.PI) / 2, 0, BUILDINGS[b.type].radius + 14)).filter(p => free(p, 12, b.id) && climb(terrain, p, 12) < FLAT + 2);
      if (spots.length === 0) continue;
      used.push({ at: spots[0], room: 12 });
      found.push({ ...standAt(spots[0], Math.atan2(b.at.x - spots[0].x, b.at.z - spots[0].z)), building: b.id });
    }
  }
  return found;
}

/** Someone on the ice, after this part of a round. */
function skating({ at, turn }: Meeting, part: number): Seat {
  const a = part * Math.PI * 2;
  const p = turned(at, turn, Math.sin(a) * ICE.skateX, Math.cos(a) * ICE.skateZ);
  const next = turned(at, turn, Math.sin(a + 0.05) * ICE.skateX, Math.cos(a + 0.05) * ICE.skateZ);
  return { ...p, face: Math.atan2(next.x - p.x, next.z - p.z) };
}
/** Seconds for one round on the ice. */
const ROUND = 14;
/** Seconds for one round of tag, and how wide children run. */
const TAG = { round: 5, wide: 7 };

export interface Walk {
  path: (Point & { at: number })[];
  from: number;
  until: number;
}

/** What one person does at night: a way to each place, a while there, and the way home. */
export interface Outing {
  id: number;
  /** Null for people who live here. */
  kind: GuestKind | null;
  child: boolean;
  /** 0 to 1, so not everyone looks and moves the same. */
  luck: number;
  walks: Walk[];
  stops: { meeting: Meeting; seat: Seat }[];
}

export interface Pose extends Point {
  face: number;
  doing: 'walking' | 'standing' | 'sitting' | 'skating' | 'running';
  meeting: Meeting | null;
  inside: boolean;
}

export const measured = (points: Point[]): Walk['path'] => {
  let at = 0;
  return points.map((p, i) => ({ x: p.x, z: p.z, at: (at += i ? distance(p, points[i - 1]) : 0) }));
};

/** Where someone in a seat is at this time. Skaters all go round equally fast, so they keep apart. */
export function seated(seat: Seat, time: number): Seat {
  if (!seat.round) return seat;
  const { rink, from } = seat.round;
  if (rink.what === 'rink') return skating(rink, from + time / ROUND);
  const a = (from + time / TAG.round) * Math.PI * 2;
  return { x: rink.at.x + Math.sin(a) * TAG.wide, z: rink.at.z + Math.cos(a) * TAG.wide, face: a + Math.PI / 2 };
}

/** Plans the night for the guests who sleep here and some locals. The same night always goes the same way. */
export function planNight(resort: Resort, places: Meeting[], sleepers: readonly Guest[], houses: Point[]): Outing[] {
  const { village, buildings } = resort;
  const random = seeded(resort.business.weeks * 977 + 5);
  const near = houses.filter(h => distance(h, village) > 30 && distance(h, village) < REACH);
  const pick = <T,>(list: T[]): T => list[Math.floor(random() * list.length)];
  const home = (guest: Guest): Point | null => {
    const hotel: BuildingState | undefined = buildings.find(b => b.id === guest.hotel);
    // Without a hotel they rent a room in one of the houses.
    return hotel ? hotel.at : near.length > 0 ? pick(near) : null;
  };
  const people = [
    ...sleepers.map(g => ({ id: g.id, kind: g.kind as GuestKind | null, home: home(g), table: g.fedBy })),
    ...Array.from({ length: near.length > 0 ? LOCALS : 0 }, (_, i) => ({ id: -1 - i, kind: null, home: pick(near), table: null })),
  ];
  // Mixes hotels, so the same guests aren't always the ones who find a place.
  for (let i = people.length - 1; i > 0; i--) {
    const k = Math.floor(random() * (i + 1));
    [people[i], people[k]] = [people[k], people[i]];
  }
  const { walks: ways } = resort;
  // Everyone who goes from one hotel to the same place shares most of the way.
  const spot = (seat: Seat, stop?: { meeting: Meeting }): Point => (stop && (stop.meeting.what !== 'dinner' || seat.inside) ? stop.meeting.at : seat);
  const rounds = [new Set<Seat>(), new Set<Seat>()];
  const outings: Outing[] = [];
  for (const { id, kind, home, table } of people) {
    if (!home || outings.length >= MOST) continue;
    const stops: Outing['stops'] = [];
    let early = false;
    rounds.forEach((used, round) => {
      const from = stops[0]?.meeting.at ?? home;
      const open = places.filter(m => distance(m.at, home) < REACH && distance(m.at, from) < REACH && m !== stops[0]?.meeting && m.seats.some(s => !used.has(s)));
      // Dinner first, where they have a table. Then out to meet the others.
      const dinner = round === 0 && open.find(m => m.what === 'dinner' && (table === null ? random() < 0.35 : m.building === table));
      const others = open.filter(m => m.what !== 'dinner');
      const meeting = dinner || (others.length > 0 ? pick(others) : null);
      if (!meeting) return;
      const seat = meeting.seats.find(s => !used.has(s))!;
      used.add(seat);
      stops.push({ meeting, seat });
      if (round === 0) early = true;
    });
    if (stops.length === 0) continue;
    // With only one place to go they stay there all evening, unless someone else has it for the other half.
    const { seat } = stops[0];
    const half = stops.length > 1 ? null : rounds[0].has(seat) && rounds[1].has(seat) ? (early ? 0 : 1) : null;
    if (stops.length === 1) for (const used of rounds) used.add(seat);
    const luck = random();
    const walks: Walk[] = [];
    const seats: Seat[] = [{ ...home, face: 0 }, ...stops.map(s => s.seat), { ...home, face: 0 }];
    for (let i = 1; i < seats.length; i++) {
      const middle = NIGHT.seconds * 0.44 + luck * 1.2;
      const [comes, goes] = [half === 1 ? middle : 0.6 + random() * 3.5, half === 0 ? middle : NIGHT.seconds - 6.4 + luck * 2.4];
      const start = i === 1 ? comes : i === seats.length - 1 ? goes : middle;
      const [a, b] = [seated(seats[i - 1], start), seated(seats[i], start)];
      const [from, to] = [spot(seats[i - 1], stops[i - 2]), spot(seats[i], stops[i - 1])];
      let between = ways.route(from, to).slice(1, -1);
      const [near, far] = [between[0] ?? b, between[between.length - 1] ?? a];
      if ((from !== seats[i - 1] && !seats[i - 1].round && !ways.clear(a, near)) || (to !== seats[i] && !seats[i].round && !ways.clear(far, b))) between = ways.route(a, b).slice(1, -1);
      // Skaters are somewhere else by then, so the way leads over the middle of the ice.
      const points = [a, ...(seats[i - 1].round ? [from] : []), ...between, ...(seats[i].round ? [to] : []), b];
      const takes = Math.min(WALK.most, Math.max(WALK.least, measured(points)[points.length - 1].at / WALK.speed));
      // Whoever has a long way home leaves a bit earlier.
      const leaves = Math.min(start, NIGHT.seconds - 0.4 - takes);
      const [first, last] = [seated(seats[i - 1], leaves), seated(seats[i], leaves + takes)];
      walks.push({ path: measured([first, ...points.slice(1, -1), last]), from: leaves, until: leaves + takes });
    }
    outings.push({ id, kind, child: kind === null && random() < 0.3, luck, walks, stops });
  }
  return outings;
}

/** Someone on their way at this time. */
export function walking({ path, from, until }: Walk, time: number): Pose {
  const at = (path[path.length - 1].at * (time - from)) / (until - from);
  let k = 1;
  while (k < path.length - 1 && path[k].at < at) k++;
  const [a, b] = [path[k - 1], path[k]];
  const f = Math.min(1, Math.max(0, (at - a.at) / (b.at - a.at || 1)));
  return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, face: Math.atan2(b.x - a.x, b.z - a.z), doing: 'walking', meeting: null, inside: false };
}

/** What someone does this many seconds into the night, or null while they are at home. */
export function poseAt({ walks, stops }: Outing, time: number): Pose | null {
  if (time < walks[0].from || time > walks[walks.length - 1].until) return null;
  for (let i = 0; i < walks.length; i++) {
    const { until } = walks[i];
    if (time > until && time >= (walks[i + 1]?.from ?? Infinity)) continue;
    if (time > until) {
      const { meeting, seat } = stops[i];
      const { x, z, face } = seated(seat, time);
      return { x, z, face, meeting, inside: seat.inside === true, doing: seat.round ? 'skating' : seat.sits ? 'sitting' : 'standing' };
    }
    return walking(walks[i], time);
  }
  return null;
}
