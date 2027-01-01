import type { Meeting } from '../sim/nightlife';
import { distance, type Point } from '../sim/terrain';

/**
 * On the map everything in the village is drawn large, so that it can be seen from far away. Next to someone on skis
 * it has the size of real life: houses, small things like tables and lamps, and everything with wheels.
 */
export const REAL = { house: 0.5, thing: 0.3, car: 0.6, stool: 0.2 };
/** Lamps that make a village glow on the map would blind someone standing below them: how much of the lamps and of their light on the snow is left. */
export const LAMPS = { light: 0.12, stage: 0.3, pool: 0.9 };
/** How much slower the village is there, because nobody walks as fast as on the map. */
export const CALM = 0.2;
/** Whether things are drawn for someone on skis, by the size of people. */
export const isClose = (size: number): boolean => size < 0.5;

/** A place that is drawn smaller from close by, so whoever is there has to come closer to its middle. */
export interface Spot {
  at: Point;
  reach: number;
}
/** The spots of a place where people meet. The ice is as large as in real life. */
export function spotsOf({ what, at, tables }: Meeting): Spot[] {
  if (what === 'market') return [{ at, reach: 18 }];
  if (what === 'stand') return [{ at, reach: 12 }];
  if (what === 'snowman') return [{ at, reach: 6 }];
  return tables.map(table => ({ at: table, reach: 6 }));
}

/** How far around a spot people are already on their way in, as a part of its reach. */
const AROUND = 1.7;
/** Moves a point around a spot closer to it, so that people sit at the smaller table. Nobody jumps: farther out it fades. */
export function gather<P extends Point>(p: P, spots: readonly Spot[]): P {
  for (const { at, reach } of spots) {
    const away = distance(p, at);
    if (away >= reach * AROUND) continue;
    const near = reach * REAL.thing;
    const part = away < reach ? REAL.thing : (near + ((away - reach) / (reach * (AROUND - 1))) * (reach * AROUND - near)) / away;
    return { ...p, x: at.x + (p.x - at.x) * part, z: at.z + (p.z - at.z) * part };
  }
  return p;
}

/** A place nobody may walk through for now: the ceremony in the village. `past` is how far around it people make way. */
export const closedOff: { value: (Spot & { past: number }) | null } = { value: null };
/** Leads everyone around that place. Nobody jumps: the closer to its middle their way went, the closer to its edge they pass. */
export function goAround<P extends Point>(p: P): P {
  const { value } = closedOff;
  if (!value) return p;
  const { at, reach, past } = value;
  const away = distance(p, at);
  if (away >= reach + past) return p;
  const part = (reach + (away / (reach + past)) * past) / Math.max(0.01, away);
  return { ...p, x: at.x + (away < 0.01 ? reach : (p.x - at.x) * part), z: at.z + (p.z - at.z) * part };
}
