import { BUILDINGS, type BuildingType, MOUNTAIN_REACH } from '../data/buildings';
import type { Mountain } from '../data/mountains';
import type { VillageArea } from './area';
import { type Land, type Work, workForBuilding } from './land';
import { closest, type Lift, type Network, type Slope } from './network';
import type { PathPoint } from './slope';
import { distance, type Point, type Terrain } from './terrain';

export interface BuildingPlan {
  type: BuildingType;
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
  trails?: readonly Slope[];
  buildings: readonly { type: BuildingType; at: Point }[];
  network: Network;
  road: PathPoint[];
  /** The railway, if there is one. */
  rail: PathPoint[] | null;
}

/** Plans a building; its front faces the village, or downhill on the mountain. */
export function planBuilding(terrain: Terrain, type: BuildingType, at: Point, around: Surroundings): BuildingPlan {
  const { radius, where } = BUILDINGS[type];
  const { village, area, lifts, slopes, trails = [], buildings, network, road, rail, land, mountain } = around;
  const d = terrain.cell;
  const downhill = Math.atan2(terrain.height(at.x - d, at.z) - terrain.height(at.x + d, at.z), terrain.height(at.x, at.z - d) - terrain.height(at.x, at.z + d));
  const turn = where === 'village' ? Math.atan2(village.x - at.x, village.z - at.z) : downhill;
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
  else if (trails.some(t => inTheWay(t.path, t.width / 2))) problem = 'A trail is in the way';
  else if (lifts.some(l => inTheWay([{ ...l.bottom, at: 0 }, { ...l.top, at: l.length }], 10))) problem = 'A lift is in the way';
  else if (work?.problem) problem = work.problem;
  return { type, at, turn, problem, work };
}
