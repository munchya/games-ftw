import { BUILDINGS, type BuildingType } from '../data/buildings';
import { FAR_OUT, LIVELY, SPOT, SPOT_RULES, VIEW } from '../data/spots';
import { streetsOf } from './building';
import type { Land } from './land';
import type { Layout } from './layout';
import type { PathPoint } from './slope';
import { closest, type Lift, type Slope } from './network';
import { distance, type Point, type Terrain } from './terrain';

export interface Reason {
  text: string;
  /** 0.2 is a fifth more. */
  by: number;
}
export interface Spot {
  by: number;
  reasons: Reason[];
}

interface Standing {
  id: number;
  type: BuildingType;
  at: Point;
  style?: number;
}
/** The village with its streets. */
interface Village {
  village: Point;
  layout: Layout;
  road: PathPoint[];
  land: Land | null;
}
interface Around extends Partial<Village> {
  terrain: Terrain;
  lifts: readonly Lift[];
  slopes: readonly Slope[];
  buildings: readonly Standing[];
}

/** Whether where it stands matters for a building. */
export const isRated = (type: BuildingType): boolean => SPOT_RULES.some(r => r.for.includes(type));

export function hasView(terrain: Terrain, at: Point): boolean {
  const here = terrain.height(at.x, at.z);
  let open = 0;
  for (let i = 0; i < 16; i++) {
    const p = { x: at.x + Math.cos((i / 8) * Math.PI) * VIEW.away, z: at.z + Math.sin((i / 8) * Math.PI) * VIEW.away };
    if (terrain.inside(p, 0) && here - terrain.height(p.x, p.z) >= VIEW.drop) open++;
  }
  return open >= VIEW.ways;
}

const known = ({ village, layout, road, land = null }: Around): Village | null => (village && layout && road ? { village, layout, road, land } : null);

/** How many different kinds of places are together on the street of a building there, with its own. At a corner the better street counts, unless `only` names one. */
export function kindsAround(type: BuildingType, at: Point, around: Around, own?: number, style?: number, only?: PathPoint[]): number {
  const [town, mine] = [known(around), LIVELY.kinds[type]];
  if (!town || !mine) return 0;
  const streets = streetsOf(type, at, town, style).filter(s => !only || s.path === only);
  if (streets.length === 0) return 0;
  // Along the street is never shorter than straight ahead.
  const others = around.buildings.filter(b => b.id !== own && LIVELY.kinds[b.type] && distance(b.at, at) <= LIVELY.within + 60).map(b => ({ kind: LIVELY.kinds[b.type]!, on: streetsOf(b.type, b.at, town, b.style) }));
  return Math.max(...streets.map(s => new Set([mine, ...others.filter(o => o.on.some(p => p.path === s.path && Math.abs(p.at - s.at) <= LIVELY.within)).map(o => o.kind)]).size));
}

/** What is near a spot, and how much more or less a building earns there. `harm` is how much bad things count. */
export function rateSpot(type: BuildingType, at: Point, around: Around, harm = 1, own?: number, style?: number): Spot {
  const { terrain, lifts, slopes, buildings } = around;
  const { radius } = BUILDINGS[type];
  const reasons: Reason[] = [];
  for (const { for: types, near, within, by, most = 1, text } of SPOT_RULES) {
    if (!types.includes(type)) continue;
    let found: number;
    if (near === 'view') found = hasView(terrain, at) ? 1 : 0;
    else if (near === 'lift') found = lifts.filter(l => distance(l.bottom, at) - radius <= within).length;
    else if (near === 'slope' || near === 'easySlope') {
      found = slopes.filter(s => (near === 'slope' || s.color === 'green' || s.color === 'blue') && closest(s.path, at).away - radius - s.width / 2 <= within).length;
    } else found = buildings.filter(b => b.id !== own && near.includes(b.type) && distance(b.at, at) - radius - BUILDINGS[b.type].radius <= within).length;
    if (found > 0) reasons.push({ text, by: by * Math.min(most, found) * (by < 0 ? harm : 1) });
  }
  const town = known(around);
  const lively = Math.min(LIVELY.most, (kindsAround(type, at, around, own, style) - 1) * LIVELY.each);
  if (lively > 0) reasons.push({ text: LIVELY.text, by: lively });
  const far = FAR_OUT.by[type];
  if (town && far && distance(at, town.village) > FAR_OUT.from && streetsOf(type, at, town, style).length === 0) reasons.push({ text: FAR_OUT.text, by: far * harm });
  const sum = reasons.reduce((all, r) => all + r.by, 0);
  return { by: Math.round(Math.min(SPOT.most, Math.max(SPOT.least, sum)) * 1000) / 1000, reasons };
}

/** What a new building would change for the ones that stand nearby. */
export function changesNearby(type: BuildingType, at: Point, around: Around, harm = 1, style?: number): { id: number; at: Point; by: number }[] {
  const { terrain, lifts, slopes, village, layout, road, land } = around;
  const next = { terrain, lifts, slopes, village, layout, road, land };
  const more = [...around.buildings, { id: -1, type, at, style }];
  return around.buildings
    .filter(b => isRated(b.type))
    .map(b => ({ id: b.id, at: b.at, by: rateSpot(b.type, b.at, { ...next, buildings: more }, harm, b.id, b.style).by - rateSpot(b.type, b.at, around, harm, b.id, b.style).by }))
    .filter(c => Math.abs(c.by) > 0.001);
}
