import { distance, type Point } from './terrain';

/** Kinds of ground, numbered as in the files made by tools/fetch-map.mjs. */
export const GROUND = ['open', 'scrub', 'forest', 'marsh', 'scree', 'glacier', 'rock', 'water', 'wild'] as const;
export type Ground = (typeof GROUND)[number];

/** A map file. Lines are flat lists: x, z, x, z and so on, in meters. */
export interface MapFile {
  /** The way from the village to the edge of the map. */
  road: number[];
  main: number[][];
  small: number[][];
  rails: number[][];
  streams: number[][];
  /** Seven numbers each: x, z, width, depth, turn, floors (0 if unknown), and 1 for a church. */
  houses: number[];
  /** Middles of the wildlife areas. */
  wild: number[];
  peaks: [string, number, number][];
  lakes: [string, number, number][];
}

export interface House extends Point {
  w: number;
  d: number;
  turn: number;
  floors: number;
  church: boolean;
}

export const pointsOf = (flat: number[]): Point[] => Array.from({ length: flat.length / 2 }, (_, i) => ({ x: flat[i * 2], z: flat[i * 2 + 1] }));

const CELL = 60;
/** Finds what is near a spot without looking at everything on the map. */
class Finder<T> {
  private readonly cells = new Map<number, T[]>();
  private key = (x: number, z: number): number => Math.floor(z / CELL) * 1000 + Math.floor(x / CELL);

  add(item: T, { x, z }: Point, reach: number): void {
    for (let cz = Math.floor((z - reach) / CELL); cz <= Math.floor((z + reach) / CELL); cz++) {
      for (let cx = Math.floor((x - reach) / CELL); cx <= Math.floor((x + reach) / CELL); cx++) {
        const key = cz * 1000 + cx;
        const list = this.cells.get(key);
        if (!list) this.cells.set(key, [item]);
        else if (list[list.length - 1] !== item) list.push(item);
      }
    }
  }

  at({ x, z }: Point): T[] {
    return this.cells.get(this.key(x, z)) ?? [];
  }
}

export type Piece = [Point, Point];
/** Meters from a spot to the nearest part of a straight line. */
export const awayFrom = ([a, b]: Piece, p: Point): number => {
  const [dx, dz] = [b.x - a.x, b.z - a.z];
  const f = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(a.x + dx * f - p.x, a.z + dz * f - p.z);
};

/** Whether a house of the map is not there any more. */
export type Gone = (house: House) => boolean;

/** What really lies on the mountain: forest, cliffs, lakes, streams, roads and other people's houses. */
export class Land {
  readonly houses: House[];
  private readonly side: number;
  private readonly houseFinder = new Finder<House>();
  private readonly roadFinder = new Finder<Piece>();
  private readonly streamFinder = new Finder<Piece>();
  private readonly laneFinder = new Finder<Piece>();

  constructor(
    readonly kinds: Uint8Array,
    readonly size: number,
    readonly map: MapFile,
  ) {
    this.side = Math.round(Math.sqrt(kinds.length));
    const { houses } = map;
    this.houses = Array.from({ length: houses.length / 7 }, (_, i) => {
      const [x, z, w, d, turn, floors, church] = houses.slice(i * 7, i * 7 + 7);
      return { x, z, w, d, turn, floors, church: church === 1 };
    });
    for (const h of this.houses) this.houseFinder.add(h, h, Math.max(h.w, h.d) / 2 + CELL);
    const lay = (finder: Finder<Piece>, lines: number[][]) => {
      for (const line of lines) {
        const points = pointsOf(line);
        for (let i = 1; i < points.length; i++) {
          const [a, b] = [points[i - 1], points[i]];
          const run = distance(a, b);
          const piece: Piece = [a, b];
          for (let d = 0; d <= run; d += CELL / 2) finder.add(piece, { x: a.x + ((b.x - a.x) * d) / (run || 1), z: a.z + ((b.z - a.z) * d) / (run || 1) }, CELL);
        }
      }
    };
    lay(this.roadFinder, map.main);
    lay(this.streamFinder, map.streams);
    lay(this.laneFinder, [map.road, ...map.small]);
  }

  at({ x, z }: Point): Ground {
    const { side, size } = this;
    const [col, row] = [x, z].map(v => Math.min(side - 1, Math.max(0, Math.floor((v / size) * side))));
    return GROUND[this.kinds[row * side + col]] ?? 'open';
  }

  /** Someone's house closer than `room` meters to a spot, of those that are not `gone`. */
  houseNear(p: Point, room: number, gone?: Gone): House | undefined {
    return this.houseFinder.at(p).find(house => {
      const { x, z, w, d, turn } = house;
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      const [u, v] = [(p.x - x) * c + (p.z - z) * s, (p.z - z) * c - (p.x - x) * s];
      return Math.hypot(Math.max(0, Math.abs(u) - w / 2), Math.max(0, Math.abs(v) - d / 2)) < room && !gone?.(house);
    });
  }

  roadNear(p: Point, room: number): boolean {
    return this.roadFinder.at(p).some(piece => awayFrom(piece, p) < room);
  }

  /** Small streets, which may be built on. */
  laneNear(p: Point, room: number): boolean {
    return this.laneFinder.at(p).some(piece => awayFrom(piece, p) < room);
  }

  streamNear(p: Point, room: number): boolean {
    return this.streamFinder.at(p).some(piece => awayFrom(piece, p) < room);
  }

  /** The name of the lake at a spot, if it has one. */
  lakeAt(p: Point): string | null {
    const near = this.map.lakes.map(([name, x, z]) => ({ name, away: Math.hypot(x - p.x, z - p.z) })).sort((a, b) => a.away - b.away)[0];
    return near && near.away < 900 ? near.name : null;
  }
}

/** What has to be done to the land before something can stand there. */
export interface Work {
  problem: string | null;
  /** Square meters of forest to cut, and of loose rock to clear. */
  forest: number;
  scree: number;
  /** Roads to bridge and streams to cover. */
  roads: number;
  streams: number;
}

const WHY: Partial<Record<Ground, string>> = {
  water: 'A lake is in the way',
  rock: 'Cliffs and rocks are in the way',
  wild: 'This forest is a wildlife area',
};

const nothing = (): Work => ({ problem: null, forest: 0, scree: 0, roads: 0, streams: 0 });

/** Looks along a line `width` meters wide. `free` meters at its end may pass between houses. On `frozen` lakes there is no water in the way. */
export function workAlong(land: Land, path: readonly Point[], width: number, free = 0, frozen = false, gone?: Gone): Work {
  const work = nothing();
  const STEP = 10;
  const total = path.reduce((sum, p, i) => sum + (i ? distance(path[i - 1], p) : 0), 0);
  let covered = 0;
  let [onRoad, onStream] = [false, false];
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]];
    const run = distance(a, b);
    const pieces = Math.max(1, Math.round(run / STEP));
    const [sx, sz] = [-(b.z - a.z) / (run || 1), (b.x - a.x) / (run || 1)];
    for (let k = 0; k < pieces; k++) {
      const f = (k + 0.5) / pieces;
      const p = { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f };
      covered += run / pieces;
      for (const side of [-1, 0, 1]) {
        const q = { x: p.x + (sx * side * width) / 3, z: p.z + (sz * side * width) / 3 };
        const ground = land.at(q);
        if (ground !== 'water' || !frozen) work.problem ??= WHY[ground] ?? null;
        const area = ((run / pieces) * width) / 3;
        if (ground === 'forest') work.forest += area;
        if (ground === 'scree') work.scree += area;
      }
      if (covered < total - free && land.houseNear(p, width / 2 - 3, gone)) work.problem ??= 'Houses are in the way';
      const [road, stream] = [land.roadNear(p, 7), land.streamNear(p, 6)];
      if (road && !onRoad) work.roads++;
      if (stream && !onStream) work.streams++;
      [onRoad, onStream] = [road, stream];
    }
  }
  return work;
}

/** Lifts pass over almost anything, but their ends need firm, free ground. Button lifts pull skiers along the ground. */
export function workForLift(land: Land, bottom: Point, top: Point, grounded: boolean): Work {
  const end = (p: Point): string | null =>
    land.at(p) === 'water' ? 'A lift can’t stand in a lake' : land.at(p) === 'wild' ? WHY.wild! : land.houseNear(p, 9) ? 'A house stands here' : land.roadNear(p, 9) ? 'The road is here' : null;
  const work = workAlong(land, [bottom, top], 14);
  let problem = end(bottom) ?? end(top);
  if (!problem && grounded) problem = work.problem;
  if (!problem) {
    // Towers can't stand in water, so the cable has to reach from shore to shore.
    const run = distance(bottom, top);
    let wet = 0;
    for (let d = 0; d <= run && !problem; d += 10) {
      const f = d / run;
      wet = land.at({ x: bottom.x + (top.x - bottom.x) * f, z: bottom.z + (top.z - bottom.z) * f }) === 'water' ? wet + 10 : 0;
      if (wet > 230) problem = 'The lake is too wide for this lift';
    }
  }
  return { ...work, problem, scree: 0, roads: 0, streams: 0 };
}

export function workForBuilding(land: Land, at: Point, radius: number, gone?: Gone): Work {
  const work = nothing();
  const spots = [at, ...Array.from({ length: 8 }, (_, i) => ({ x: at.x + Math.cos((i / 4) * Math.PI) * radius * 0.7, z: at.z + Math.sin((i / 4) * Math.PI) * radius * 0.7 }))];
  for (const p of spots) {
    const ground = land.at(p);
    work.problem ??= ground === 'marsh' ? 'The ground is too wet here' : (WHY[ground] ?? null);
    const area = (Math.PI * radius * radius) / spots.length;
    if (ground === 'forest') work.forest += area;
    if (ground === 'scree') work.scree += area;
  }
  if (land.houseNear(at, radius * 0.75, gone)) work.problem ??= 'Someone’s house is here';
  if (land.roadNear(at, radius * 0.6 + 5)) work.problem ??= 'The road is here';
  if (land.streamNear(at, radius * 0.55)) work.problem ??= 'A stream runs here';
  return work;
}

/** Short words about the ground, for the player pointing at it. */
export function describeGround(land: Land, p: Point): string {
  if (land.houseNear(p, 2)) return 'Houses';
  switch (land.at(p)) {
    case 'water': return land.lakeAt(p) ?? 'Lake';
    case 'rock': return 'Cliffs';
    case 'wild': return 'Wildlife area';
    case 'forest': return 'Forest';
    case 'scree': return 'Loose rock';
    case 'glacier': return 'Glacier';
    case 'marsh': return 'Marsh';
    case 'scrub': return 'Bushes';
    default: return land.streamNear(p, 6) ? 'Stream' : '';
  }
}
