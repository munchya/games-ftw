import { BUILDINGS, type BuildingType, MOUNTAIN_REACH } from '../data/buildings';
import type { Mountain } from '../data/mountains';
import type { VillageArea } from './area';
import { type Land, type Work, workForBuilding } from './land';
import { beside, type Layout, ROAD, ROAD_HOUSES, SQUARE } from './layout';
import { closest, type Lift, type Network, type Slope } from './network';
import type { PathPoint } from './slope';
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
  village: Point;
  area: VillageArea;
  mountain: Mountain;
  land: Land | null;
  lifts: readonly Lift[];
  slopes: readonly Slope[];
  buildings: readonly { type: BuildingType; at: Point }[];
  network: Network;
  road: PathPoint[];
  layout: Layout;
  /** The railway, if there is one. */
  rail: PathPoint[] | null;
}

/** Meters from a building's place in the row within which it is pulled there, and how far it moves along to get past its neighbors. */
const PULL = 34;
/** Nothing ends up farther from where it was asked for than from the middle of the street to its row and this. */
const JUMP = 24;
const ALONG = { step: 6, most: 48 };
/** How much of a building's room reaches to the street: its yard is mostly at the sides and behind. */
const FRONT = 0.72;

/** Places in the rows along the streets close to a spot, the best first. */
function rowsNear(type: BuildingType, at: Point, { layout, road, village }: Surroundings): { at: Point; turn: number }[] {
  const { radius } = BUILDINGS[type];
  const lines = [
    ...layout.streets.map(({ path, half }) => ({ path, away: half + radius * FRONT, until: path[path.length - 1].at })),
    { path: road, away: ROAD + radius + 0.5, until: ROAD_HOUSES.to },
  ];
  return lines
    .flatMap(({ path, away, until }) => {
      const near = closest(path, at);
      if (near.away > away + PULL || near.at > until) return [];
      const heading = beside(path, near.at, 1).at;
      const side = distance(heading, at) < near.away ? 1 : -1;
      const found: { at: Point; turn: number; cost: number }[] = [];
      for (let shift = -ALONG.most; shift <= ALONG.most; shift += ALONG.step) {
        const place = beside(path, Math.min(until, Math.max(0, near.at + shift)), side * away);
        if (distance(place.at, village) >= radius + SQUARE && distance(place.at, at) <= away + JUMP) found.push({ ...place, cost: distance(place.at, at) });
      }
      return found;
    })
    .sort((a, b) => a.cost - b.cost);
}

/** Plans a building. In the village it lines up along the street next to it, or its front faces the square; on the mountain it faces downhill. */
export function planBuilding(terrain: Terrain, type: BuildingType, at: Point, around: Surroundings): BuildingPlan {
  const { where } = BUILDINGS[type];
  const { village } = around;
  const d = terrain.cell;
  const downhill = Math.atan2(terrain.height(at.x - d, at.z) - terrain.height(at.x + d, at.z), terrain.height(at.x, at.z - d) - terrain.height(at.x, at.z + d));
  const free = check(terrain, type, at, where === 'village' ? Math.atan2(village.x - at.x, village.z - at.z) : downhill, around);
  if (where === 'mountain') return free;
  for (const place of rowsNear(type, at, around)) {
    const plan = check(terrain, type, place.at, place.turn, around);
    if (!plan.problem) return plan;
  }
  return free;
}

/** Whether a building can stand exactly here. */
function check(terrain: Terrain, type: BuildingType, at: Point, turn: number, around: Surroundings): BuildingPlan {
  const { radius, where } = BUILDINGS[type];
  const { village, area, lifts, slopes, buildings, network, road, rail, land, mountain, layout } = around;
  const inTheWay = (path: { x: number; z: number; at: number }[], width: number) => closest(path, at).away < radius + width;
  const work = land && workForBuilding(land, at, radius);
  let problem: string | null = null;
  if (!terrain.inside(at, radius)) problem = 'That is off the map';
  else if (where === 'village' && !area.has(at)) problem = 'Too far from the village: stay inside the orange line';
  else if (where === 'village' && distance(at, village) < radius + 34) problem = 'The village square is here';
  else if (where === 'mountain' && !network.places.some(p => p.points.some(q => distance(at, q) <= MOUNTAIN_REACH))) {
    problem = 'Put it where a lift or slope starts, ends or meets another';
  } else if (terrain.grade(at.x, at.z) > mountain.buildingGrade) problem = 'Too steep to build here';
  else if (buildings.some(b => distance(at, b.at) < radius + BUILDINGS[b.type].radius)) problem = 'Too close to another building';
  else if (inTheWay(road, 8)) problem = 'The road is here';
  else if (rail && inTheWay(rail, 6)) problem = 'The railway is here';
  else if (slopes.some(s => inTheWay(s.path, s.width / 2))) problem = 'A slope is in the way';
  else if (lifts.some(l => inTheWay([{ ...l.bottom, at: 0 }, { ...l.top, at: l.length }], 10))) problem = 'A lift is in the way';
  else if (layout.streets.some(s => closest(s.path, at).away < s.half + radius * FRONT - 1)) problem = 'No room here: try further along the street';
  else if (work?.problem) problem = work.problem;
  return { type, at, turn, problem, work };
}
