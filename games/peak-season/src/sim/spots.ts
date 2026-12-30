import { BUILDINGS, type BuildingType } from '../data/buildings';
import { SPOT, SPOT_RULES, VIEW } from '../data/spots';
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
}
interface Around {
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

/** What is near a spot, and how much more or less a building earns there. `harm` is how much bad things count. */
export function rateSpot(type: BuildingType, at: Point, { terrain, lifts, slopes, buildings }: Around, harm = 1, own?: number): Spot {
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
  const sum = reasons.reduce((all, r) => all + r.by, 0);
  return { by: Math.round(Math.min(SPOT.most, Math.max(SPOT.least, sum)) * 1000) / 1000, reasons };
}

/** What a new building would change for the ones that stand nearby. */
export function changesNearby(type: BuildingType, at: Point, around: Around, harm = 1): { id: number; at: Point; by: number }[] {
  const more = [...around.buildings, { id: -1, type, at }];
  return around.buildings
    .filter(b => isRated(b.type))
    .map(b => ({ id: b.id, at: b.at, by: rateSpot(b.type, b.at, { ...around, buildings: more }, harm, b.id).by - rateSpot(b.type, b.at, around, harm, b.id).by }))
    .filter(c => Math.abs(c.by) > 0.001);
}
