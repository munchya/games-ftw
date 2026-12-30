import { BUILDINGS, type BuildingType, MOUNTAIN_REACH } from '../data/buildings';
import type { Mountain } from '../data/mountains';
import type { VillageArea } from './area';
import { type Footprint, OLD_HOUSE } from '../data/footprints';
import { awayFromBox, type Box, boxAt, boxOf, boxOfHouse, footprintOf, from, overlap } from './footprint';
import { type Land, pointsOf, type Work, workForBuilding, type Gone } from './land';
import { beside, type Layout, type Lot, ROAD, SQUARE } from './layout';
import { closest, type Lift, type Network, type Slope } from './network';
import { along, type PathPoint } from './slope';
import { evenly } from './streets';
import { distance, type Point, type Terrain } from './terrain';

export interface BuildingPlan {
  type: BuildingType;
  /** Where it will stand: near a street that is in the row along it, not quite where it was asked for. */
  at: Point;
  /** Direction the front faces, in radians. */
  turn: number;
  problem: string | null;
  /** What the land needs first, on a map that knows. */
  work: Work | null;
}

interface Surroundings {
  /** Tells which houses of the map are not there any more. */
  gone: Gone;
  village: Point;
  area: VillageArea;
  mountain: Mountain;
  land: Land | null;
  lifts: readonly Lift[];
  slopes: readonly Slope[];
  trails: readonly Slope[];
  buildings: readonly { type: BuildingType; style?: number; at: Point; turn: number }[];
  network: Network;
  road: PathPoint[];
  layout: Layout;
  standing: ReadonlySet<Lot>;
  /** The railway, if there is one. */
  rail: PathPoint[] | null;
}

/** Meters from a building's place in the row within which it is pulled there, and how far it moves along to get past its neighbors. */
const PULL = 40;
const ALONG = { step: 4, most: 60 };
/** Meters in front of a building that stay free. */
const YARD = 9;
/** Meters between two buildings, and how much farther a place right next to another one may be and is still taken. */
const GAP = 5;
const SNUG = 16;
/** How much farther a place on the other side of the street counts. */
const ACROSS = 40;
/** Meters from the middle of the road, and of the big and small streets of a town, to the front of the houses. */
const [FRONT, MAIN_FRONT, LANE_FRONT] = [ROAD + 5, 11, 7];
/** Buildings that stand by themselves still face a street that is this near. */
const FACES = 130;

/** A street, a road or a lane that buildings can stand along. */
export interface Line {
  path: PathPoint[];
  /** Meters from the middle to the front of the houses. */
  front: number;
}

const known = new WeakMap<Land, (Line & { min: Point; max: Point })[]>();
/** The real streets of a town. */
function lanesOf(land: Land): (Line & { min: Point; max: Point })[] {
  let lanes = known.get(land);
  if (!lanes) {
    const { main, small } = land.map;
    lanes = [...main.map(line => ({ line, front: MAIN_FRONT })), ...small.map(line => ({ line, front: LANE_FRONT }))].flatMap(({ line, front }) => {
      const path = even(line);
      if (!path) return [];
      const [xs, zs] = [path.map(p => p.x), path.map(p => p.z)];
      return [{ path, front, min: { x: Math.min(...xs), z: Math.min(...zs) }, max: { x: Math.max(...xs), z: Math.max(...zs) } }];
    });
    known.set(land, lanes);
  }
  return lanes;
}

function even(line: number[]): PathPoint[] | null {
  let at = 0;
  const points = pointsOf(line).filter((p, i, all) => i === 0 || distance(p, all[i - 1]) > 0.1);
  const path = points.map((p, i) => ({ ...p, at: (at += i ? distance(p, points[i - 1]) : 0) }));
  return at > 40 ? evenly(path) : null;
}

/** All streets and roads there are. */
export const linesOf = ({ layout, road, land }: Pick<Surroundings, 'layout' | 'road' | 'land'>): Line[] => [
  ...layout.streets.map(({ path, half }) => ({ path, front: half })),
  { path: road, front: FRONT },
  ...(land ? lanesOf(land) : []),
];

/** How far a front may be from the side of a street and still be on it. */
const ON = 12;
const found = new WeakMap<Layout, { road: PathPoint[]; land: Land | null; places: Map<string, { path: PathPoint[]; at: number }[]> }>();
/** The streets a building stands on, two at a corner, and where along them. */
export function streetsOf(type: BuildingType, at: Point, around: Pick<Surroundings, 'layout' | 'road' | 'land'>, style = 0): { path: PathPoint[]; at: number }[] {
  const { layout, road, land } = around;
  let known = found.get(layout);
  // The player points at many places while choosing one.
  if (!known || known.road !== road || known.land !== land || known.places.size > 5000) found.set(layout, (known = { road, land, places: new Map() }));
  const key = `${type}${style},${at.x},${at.z}`;
  let places = known.places.get(key);
  if (!places) {
    const front = footprintOf(type, style)[3];
    places = linesNear(at, 90, around).flatMap(({ path, front: side }) => {
      const near = closest(path, at);
      return near.away - side - front < ON ? [{ path, at: near.at }] : [];
    });
    known.places.set(key, places);
  }
  return places;
}

/** Everything a building near a spot can stand along. */
function linesNear(at: Point, room: number, { layout, road, land }: Pick<Surroundings, 'layout' | 'road' | 'land'>): Line[] {
  const lanes = land ? lanesOf(land).filter(({ min, max }) => at.x > min.x - room && at.x < max.x + room && at.z > min.z - room && at.z < max.z + room) : [];
  return [...layout.streets.map(({ path, half }) => ({ path, front: half })), { path: road, front: FRONT }, ...lanes];
}

interface Place {
  at: Point;
  turn: number;
}

/** Where a building stands with its front along a street, `where` meters from where that starts. */
function inRow({ path, front }: Line, where: number, side: number, foot: Footprint): Place {
  const [left, right, back, ahead] = foot;
  const wide = (left + right) / 2;
  const [a, b, p] = [along(path, where - wide), along(path, where + wide), along(path, where)];
  // In a bend it stands like the line from one of its corners to the other.
  const heading = Math.atan2(b.x - a.x, b.z - a.z);
  const turn = heading - (side * Math.PI) / 2;
  const place = (away: number): Place => ({ at: from(p, turn, (left - right) / 2, -away - ahead), turn });
  const first = place(front);
  const box = boxAt([left, right, back, ahead], first.at, turn);
  // Where the street bends towards it, it steps back.
  const near = Math.min(...path.filter(q => Math.abs(q.at - where) < wide + 20).map(q => awayFromBox(box, q)), front);
  return near > front - 0.5 ? first : place(front + front - near);
}

/** Places in the rows along the streets close to a spot, the best first. */
function rowsNear(at: Point, foot: Footprint, around: Surroundings): Place[] {
  const { village, buildings, layout, standing } = around;
  const [left, right, , ahead] = foot;
  const wide = (left + right) / 2;
  const neighbors = [...buildings.map(boxOf), ...layout.lots.filter(l => standing.has(l)).map(l => boxAt(OLD_HOUSE, l.at, l.turn))].filter(b => distance(b, at) < 220);
  return linesNear(at, 90, around)
    .flatMap(line => {
      const { path, front } = line;
      const near = closest(path, at);
      const away = front + ahead;
      if (near.away > away + PULL) return [];
      const long = path[path.length - 1].at;
      const own = sideOf(path, near.at, at);
      // Across the street if this side is full.
      return ([own, -own] as const).flatMap(side => {
        const wishes = [];
        for (let shift = 0; shift <= ALONG.most; shift += ALONG.step) for (const s of shift ? [-shift, shift] : [0]) wishes.push({ to: near.at + s, snug: false });
        // Right next to whoever is there already.
        for (const box of neighbors) {
          const next = closest(path, box);
          if (next.away > front + box.d + 12 || Math.abs(next.at - near.at) > ALONG.most + box.w + wide) continue;
          if (sideOf(path, next.at, box) !== side) continue;
          for (const s of [-1, 1]) wishes.push({ to: next.at + s * (box.w + wide + GAP), snug: true });
        }
        return wishes
          .filter(w => w.to >= 0 && w.to <= long && Math.abs(w.to - near.at) <= ALONG.most)
          .map(({ to, snug }) => {
            const place = inRow(line, to, side, foot);
            return { ...place, cost: distance(place.at, at) - (snug ? SNUG : 0) + (side === own ? 0 : ACROSS) };
          })
          .filter(place => awayFromBox(boxAt(foot, place.at, place.turn), village) >= SQUARE + 1);
      });
    })
    .sort((a, b) => a.cost - b.cost);
}

/** On which side of a path something is, as `beside` counts them. */
const sideOf = (path: PathPoint[], at: number, p: Point): 1 | -1 => (distance(beside(path, at, 1).at, p) < distance(beside(path, at, -1).at, p) ? 1 : -1);

/** The direction to the nearest street, or to the square if that is nearer. */
function facing(at: Point, around: Surroundings): number {
  const { village } = around;
  let [least, to] = [Math.max(0, distance(at, village) - SQUARE), village];
  for (const { path } of linesNear(at, FACES, around)) {
    const near = closest(path, at);
    if (near.away < Math.min(least, FACES) && near.away > 1) [least, to] = [near.away, along(path, near.at)];
  }
  return Math.atan2(to.x - at.x, to.z - at.z);
}

/** Plans a building. In the village it lines up along the street next to it, or its front faces the nearest one; on the mountain it faces downhill. */
export function planBuilding(terrain: Terrain, type: BuildingType, at: Point, around: Surroundings, style = 0): BuildingPlan {
  const { where } = BUILDINGS[type];
  const d = terrain.cell;
  const downhill = Math.atan2(terrain.height(at.x - d, at.z) - terrain.height(at.x + d, at.z), terrain.height(at.x, at.z - d) - terrain.height(at.x, at.z + d));
  if (where === 'mountain') return check(terrain, type, at, downhill, around, style);
  // Who points at the square itself doesn't mean the street next to it.
  const rows = distance(at, around.village) < 34 ? [] : rowsNear(at, footprintOf(type, style), around);
  for (const place of rows) {
    const plan = check(terrain, type, place.at, place.turn, around, style);
    const box = boxOf({ type, style, ...place });
    if (!plan.problem && !around.land?.houses.some(h => distance(h, box) < 90 && overlap(box, boxOfHouse(h), 1) && !around.gone(h))) return plan;
  }
  return check(terrain, type, at, facing(at, around), around, style);
}

/** A building with the ground in front of its door, where people come and go. */
function yardOf({ type, style, at, turn }: { type: BuildingType; style?: number; at: Point; turn: number }): Box {
  const [left, right, back, front] = footprintOf(type, style);
  return boxAt([left, right, back, front + YARD], at, turn);
}

/** Whether a building can stand exactly here. */
function check(terrain: Terrain, type: BuildingType, at: Point, turn: number, around: Surroundings, style: number): BuildingPlan {
  const { radius, where } = BUILDINGS[type];
  const { village, area, lifts, slopes, trails, buildings, network, road, rail, land, mountain, layout } = around;
  const inTheWay = (path: { x: number; z: number; at: number }[], width: number) => closest(path, at).away < radius + width;
  const box = boxOf({ type, style, at, turn });
  const work = land && workForBuilding(land, at, radius, around.gone);
  const near = (path: PathPoint[], room: number) => path.some((p, i) => awayFromBox(box, p) < room || (i > 0 && awayFromBox(box, { x: (p.x + path[i - 1].x) / 2, z: (p.z + path[i - 1].z) / 2 }) < room));
  let problem: string | null = null;
  if (!terrain.inside(at, radius)) problem = 'That is off the map';
  else if (where === 'village' && !area.has(at)) problem = 'Too far from the village: stay inside the orange line';
  else if (where === 'village' && awayFromBox(box, village) < 34) problem = 'The village square is here';
  else if (where === 'mountain' && !network.places.some(p => p.points.some(q => distance(at, q) <= MOUNTAIN_REACH))) {
    problem = 'Put it where a lift or slope starts, ends or meets another';
  } else if (terrain.grade(at.x, at.z) > mountain.buildingGrade) problem = 'Too steep to build here';
  else if (buildings.some(b => overlap(box, boxOf(b), GAP - 1))) problem = 'Too close to another building';
  else if (where === 'village' && buildings.some(b => overlap(box, yardOf(b)) || overlap(yardOf({ type, style, at, turn }), boxOf(b)))) problem = 'Leave room in front of the door';
  else if (near(road, ROAD + 2)) problem = 'The road is here';
  else if (rail && inTheWay(rail, 6)) problem = 'The railway is here';
  else if (slopes.some(s => inTheWay(s.path, s.width / 2))) problem = 'A slope is in the way';
  else if (trails.some(t => inTheWay(t.path, t.width / 2) || near(t.path, t.width / 2 + 1))) problem = 'A trail is in the way';
  else if (lifts.some(l => inTheWay([{ ...l.bottom, at: 0 }, { ...l.top, at: l.length }], 10))) problem = 'A lift is in the way';
  else if (layout.streets.some(s => near(s.path, s.half - 1))) problem = 'No room here: try further along the street';
  else if (work?.problem) problem = work.problem;
  return { type, at, turn, problem, work };
}
