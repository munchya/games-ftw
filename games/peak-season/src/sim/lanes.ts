import { STREET } from '../data/street';
import { BUILDINGS, type BuildingType } from '../data/buildings';
import { CHURCH, OLD_HOUSE } from '../data/footprints';
import type { VillageArea } from './area';
import { type Line, linesOf } from './building';
import { awayFromBox, type Box, boxAt, boxOf, footprintOf, from as beyond } from './footprint';
import { type Gone, type House, type Land, type Work, workAlong } from './land';
import { type Layout, type Lot, rowsAlong, SQUARE, type Street, underStreet } from './layout';
import { closest, type Lift, type Slope } from './network';
import { along, type PathPoint, smoothPath } from './slope';
import { distance, type Point, type Terrain } from './terrain';

/** A street the player built. */
export interface OwnStreet extends Street {
  id: number;
  points: Point[];
  length: number;
  /** Places for small houses beside it, in the order in which they are built, and how many stand by now. */
  lots: Lot[];
  homes: number;
}

export interface StreetPlan {
  /** The clicks, with the ends on the streets they join. */
  points: Point[];
  path: PathPoint[];
  length: number;
  steepest: number;
  problem: string | null;
  work: Work | null;
  /** Houses that are bought to make room. */
  houses: House[];
  /** The player's own building that is in the way. */
  blocker: { at: Point; type: BuildingType } | null;
}

interface Around {
  terrain: Terrain;
  village: Point;
  area: VillageArea;
  land: Land | null;
  lifts: readonly Lift[];
  slopes: readonly Slope[];
  trails: readonly Slope[];
  buildings: readonly { type: BuildingType; name: string; style?: number; at: Point; turn: number }[];
  road: PathPoint[];
  rail: PathPoint[] | null;
  layout: Layout;
  gone: Gone;
}

/** Meters at its ends where a street may be right next to the one it joins. */
const MOUTH = 45;
/** Meters it may run beside another street, and how much room is between two that don't touch. */
const BESIDE = 36;
const APART = 8;
const TIGHT = 1.35;

/** Every point of a path and the middles between them. */
const dense = (path: readonly PathPoint[]): Point[] => path.flatMap((p, i) => (i ? [{ x: (p.x + path[i - 1].x) / 2, z: (p.z + path[i - 1].z) / 2 }, p] : [p]));
/** Whether a street leaves this much room around a box. */
const reaches = (path: readonly PathPoint[], box: Box, room: number): boolean => dense(path).some(p => awayFromBox(box, p) < room);

/** The spot on a street, a road or the square that a click means, or null. */
export function joinAt(p: Point, around: Pick<Around, 'village' | 'layout' | 'road' | 'land'>): Point | null {
  const { village } = around;
  if (distance(p, village) < SQUARE + 6) return { ...village };
  let [best, away]: [Point | null, number] = [null, STREET.joins];
  for (const { path } of linesOf(around)) {
    // Most real streets are nowhere near.
    if (path.every(q => distance(q, p) > STREET.joins + 30)) continue;
    const near = closest(path, p);
    if (near.away < away) [best, away] = [along(path, near.at), near.away];
  }
  return best && distance(best, village) < SQUARE + 6 ? { ...village } : best;
}

const headingAt = (path: PathPoint[], at: number, reach = 6): number => {
  const [a, b] = [along(path, at - reach), along(path, at + reach)];
  return Math.atan2(b.x - a.x, b.z - a.z);
};
const turnBetween = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/** Whether a street would mostly lie beside or on top of another one instead of crossing it. */
function doubles(path: PathPoint[], begin: number, end: number, line: Line): boolean {
  const reach = STREET.half + line.front + APART;
  const [xs, zs] = [path.map(p => p.x), path.map(p => p.z)];
  const [left, right, top, bottom] = [Math.min(...xs) - reach, Math.max(...xs) + reach, Math.min(...zs) - reach, Math.max(...zs) + reach];
  // Most real streets are nowhere near.
  if (line.path.every(p => p.x < left) || line.path.every(p => p.x > right) || line.path.every(p => p.z < top) || line.path.every(p => p.z > bottom)) return false;
  let run = 0;
  for (let at = begin; at < end; at += 6) {
    const near = closest(line.path, along(path, at));
    const angle = turnBetween(headingAt(path, at), headingAt(line.path, near.at));
    const same = near.away < reach && Math.min(angle, Math.PI - angle) < 0.7;
    run = same ? run + 6 : 0;
    if (run > BESIDE) return true;
  }
  return false;
}

export function planStreet(clicked: Point[], around: Around): StreetPlan {
  const { terrain, village, area, land, lifts, slopes, trails, buildings, rail, layout, gone } = around;
  const { half } = STREET;
  const first = clicked[0] && joinAt(clicked[0], around);
  const last = clicked.length > 1 ? joinAt(clicked[clicked.length - 1], around) : null;
  const points = clicked.map((p, i) => (i === 0 && first ? first : i > 0 && i === clicked.length - 1 && last ? last : p)).filter((p, i, all) => i === 0 || distance(p, all[i - 1]) > 1);
  const nothing = { points, path: [], length: 0, steepest: 0, work: null, houses: [], blocker: null };
  if (!first) return { ...nothing, problem: 'Start on a street, a road or the village square' };
  if (!area.has(first)) return { ...nothing, problem: 'Start inside the orange line' };
  if (points.length < 2) return { ...nothing, problem: `Too short: needs at least ${STREET.least} m` };
  const path = smoothPath(points);
  const end = path[path.length - 1].at;
  // What lies on the square is not a street.
  const begin = distance(first, village) < 1 ? SQUARE : 0;
  const length = Math.max(0, end - begin);
  const height = (p: Point) => terrain.height(p.x, p.z);

  let problem: string | null = null;
  let steepest = 0;
  if (!path.every(p => terrain.inside(p, 60))) return { ...nothing, path, length, problem: 'That is off the map' };
  for (let at = begin; at <= end - 10; at += 5) {
    const [a, b] = [along(path, at), along(path, Math.min(end, at + 20))];
    steepest = Math.max(steepest, Math.abs(height(a) - height(b)) / Math.max(10, Math.min(end, at + 20) - at));
    const [p, way] = [along(path, at), headingAt(path, at)];
    const side = (k: number) => height({ x: p.x + Math.cos(way) * half * k, z: p.z - Math.sin(way) * half * k });
    if (Math.abs(side(1) - side(-1)) / (half * 2) > STREET.slant) problem = 'The ground slants too much here';
  }
  if (steepest > STREET.steepest) problem = `Too steep: ${Math.ceil(steepest * 100)}%, a street can climb ${Math.round(STREET.steepest * 100)}%`;

  const ground = path.filter(p => p.at >= begin);
  const way = dense(ground);
  const meets = (line: readonly PathPoint[], room: number) => way.some(p => closest(line as PathPoint[], p).away < room);
  const house = buildings.find(b => reaches(ground, boxOf(b), STREET.squeezes));
  if (house) problem ??= `The ${house.name.toLowerCase()} is in the way`;
  if (slopes.some(s => meets(s.path, s.width / 2 + half + 1))) problem ??= 'A slope is in the way';
  if (trails.some(t => meets(t.path, t.width / 2 + half + 1))) problem ??= 'A trail is in the way';
  if (lifts.some(l => meets([{ ...l.bottom, at: 0 }, { ...l.top, at: l.length }], half + 5))) problem ??= 'A lift is in the way';
  if (rail && meets(rail, half + 5)) problem ??= 'The railway is in the way';
  if (reaches(ground, boxAt(CHURCH, layout.church.at, layout.church.turn), half + 1)) problem ??= 'The church is in the way';

  // One reason is enough, and what comes now takes longer.
  const failed = (): StreetPlan => ({ points, path, length, steepest, problem, work: null, houses: [], blocker: house && problem?.startsWith('The ') ? house : null });
  if (problem) return failed();
  for (let at = begin + 10; at < end - 10; at += 5) if (turnBetween(headingAt(path, at - 10), headingAt(path, at + 10)) > TIGHT) problem ??= 'This bend is too tight';
  for (let at = begin; at < end; at += 8) for (let to = at + 60; to < end; to += 8) if (distance(along(path, at), along(path, to)) < half * 2 + 6) problem ??= 'It runs into itself';
  if (problem) return failed();
  if (linesOf(around).some(line => doubles(path, begin + MOUTH - (begin ? 15 : 0), end - (last ? MOUTH : 0), line))) problem ??= 'There is a street here already';

  // Streets simply cross each other, so a road needs no bridge.
  const work = land && { ...workAlong(land, ground, half * 2, 0, false, () => true), roads: 0 };
  problem ??= work?.problem ?? null;
  // Whoever lives where it goes gets a good price.
  const houses = land ? land.houses.filter(h => underStreet(ground, h) && !gone(h)) : [];
  if (houses.some(h => h.church)) problem ??= 'A church is in the way';
  if (land && way.some(p => land.at(p) === 'marsh')) problem ??= 'The ground is too wet here';
  if (length > STREET.most) problem ??= `Too long: at most ${STREET.most} m. The next one can go on from its end`;
  if (length < STREET.least) problem ??= `Too short: needs at least ${STREET.least} m`;
  return { points, path, length, steepest, problem, work, houses, blocker: null };
}

/** The same, but where something is in the way the last part bends around it. */
export function streetAround(clicked: Point[], around: Around): StreetPlan {
  const straight = planStreet(clicked, around);
  if (!straight.problem || !/in the way$|^Too steep|slants/.test(straight.problem) || straight.points.length < 2) return straight;
  const before = straight.points.slice(0, -1);
  const [a, b] = straight.points.slice(-2);
  const run = distance(a, b);
  for (const far of STREET.bends) {
    if (far > run * 0.5) break;
    for (const side of [far, -far]) {
      const plan = planStreet([...before, { x: (a.x + b.x) / 2 - ((b.z - a.z) / run) * side, z: (a.z + b.z) / 2 + ((b.x - a.x) / run) * side }, b], around);
      if (!plan.problem) return plan;
    }
  }
  return straight;
}

/** Where small houses can stand along a new street, those next to its start first. Every third place stays free. */
export function lotsAlong(path: PathPoint[], around: Pick<Around, 'terrain' | 'village' | 'road' | 'land' | 'layout'>): Lot[] {
  const { village, layout, land } = around;
  const lots = [...layout.lots];
  const before = lots.length;
  const begin = distance(path[0], village) < 1 ? SQUARE + 14 : 34;
  rowsAlong({ ...around, streets: [...layout.streets, { path, half: STREET.half, main: false }], church: layout.church, lots }, path, STREET.half, begin, path[path.length - 1].at - 4, h => underStreet(path, h));
  return lots
    .slice(before)
    .filter((l, i) => i % 3 !== 2 && !land?.laneNear(l.at, 14))
    .sort((a, b) => closest(path, a.at).at - closest(path, b.at).at);
}

const known = new WeakMap<readonly OwnStreet[], { base: Layout; streets: OwnStreet[]; homes: number[]; layout: Layout }>();
/** The plan of the village with the streets that the player added. Old houses and things that stand on them are gone. `own` is the resort's own list. */
export function withStreets(base: Layout, own: readonly OwnStreet[]): Layout {
  if (own.length === 0) return base;
  const found = known.get(own);
  if (found && found.base === base && found.streets.length === own.length && own.every((s, i) => found.streets[i] === s && found.homes[i] === s.homes)) return found.layout;
  const free = (lot: Lot, but?: OwnStreet) => own.every(s => s === but || !reaches(s.path, boxAt(OLD_HOUSE, lot.at, lot.turn), s.half + 1));
  const layout: Layout = {
    streets: [...base.streets, ...own],
    lots: [...base.lots.filter(l => free(l)), ...own.flatMap(s => s.lots.slice(0, s.homes).filter(l => free(l, s)))],
    church: base.church,
    things: base.things.filter(t => own.every(s => closest(s.path, t.at).away > s.half + (t.street ? 1 : t.room))),
  };
  known.set(own, { base, streets: [...own], homes: own.map(s => s.homes), layout });
  return layout;
}

/** What depends on a street, or null. */
export function neededFor(street: OwnStreet, streets: readonly OwnStreet[], around: Pick<Around, 'buildings' | 'village' | 'layout' | 'road' | 'land'>): string | null {
  const lines = linesOf(around);
  for (const { type, style, at, turn, name } of around.buildings) {
    if (BUILDINGS[type].where !== 'village' || closest(street.path, at).away > 90) continue;
    // Whichever street its door is closest to.
    const door = beyond(at, turn, 0, footprintOf(type, style)[3]);
    const own = closest(street.path, door).away - street.half;
    if (own < 12 && lines.every(l => l.path === street.path || closest(l.path, door).away - l.front > own)) return `The ${name.toLowerCase()} stands along it`;
  }
  const others = lines.filter(l => l.path !== street.path);
  for (const s of streets) {
    if (s.id <= street.id || closest(street.path, s.path[0]).away > 1) continue;
    // It may also start where two streets meet.
    if (others.every(l => l.path === s.path || closest(l.path, s.path[0]).away > 1)) return 'Another street starts here';
  }
  return null;
}
