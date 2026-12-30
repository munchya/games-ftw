import type { BuildingType } from '../data/buildings';
import { CHURCH, OLD_HOUSE } from '../data/footprints';
import { awayFromBox, type Box, boxAt, boxOf, from } from './footprint';
import type { House as MapHouse, Land } from './land';
import { goneFrom, type Layout, type Lot, ROAD, SQUARE } from './layout';
import type { Slope } from './network';
import type { PathPoint } from './slope';
import { distance, type Point } from './terrain';

/** Meters between two points of the grid that ways are searched on, and between people and a wall. */
const CELL = 4;
const CLEAR = 1.6;
/** Meters between a front door and where people turn to it. */
const STEP_OUT = 4;
/** Farther apart than this nobody looks for a way on foot. A search looks at so many cells in each direction. */
const FAR = 700;
const WINDOW = 256;
/** Used again for every search. */
const search = { cost: new Float32Array(WINDOW * WINDOW), came: new Int32Array(WINDOW * WINDOW), state: new Uint8Array(WINDOW * WINDOW) };
const REMEMBER = 3000;
/** How much longer a meter feels: beside the street or across the square, between the cars, and through the snow. */
const FEEL = { street: 1, cars: 1.4, snow: 1.15 };
/** What a cell can be: nothing to walk on, or one of these. Eight more means that no wall is near. */
const KINDS = [0, FEEL.street, FEEL.cars, FEEL.snow];
const OPEN = 8;
/** How long a meter between two walls feels when there is no other way. */
const SQUEEZE = 12;
/** Cells for finding the houses near a spot. */
const NEAR = 48;
/** People wait in rows of four behind a lift. */
const LINE = { from: 18, row: 10, wide: 7, turns: [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4, 1.8, -1.8, 2.2, -2.2], rows: 6 };

interface Around {
  village: Point;
  land: Land | null;
  road: PathPoint[];
  layout: Layout;
  standing: ReadonlySet<Lot>;
  groomed: readonly Slope[];
  streets: readonly { path: PathPoint[] }[];
  buildings: readonly { type: BuildingType; style?: number; at: Point; turn: number }[];
}
interface House extends Box {
  door: Point;
}

const keyOf = (x: number, z: number, size: number): number => Math.floor(x / size) + 4096 + (Math.floor(z / size) + 4096) * 16384;

/** Ways on foot around everything that stands in the village. Made again whenever something is built. */
export class Walks {
  /** What people can't walk through, besides the houses on the map. */
  readonly boxes: House[];
  /** Small round things. */
  private readonly things: { at: Point; room: number }[];
  private readonly near = new Map<number, { boxes: House[]; things: { at: Point; room: number }[] }>();
  private readonly paved = new Map<number, number>();
  /** How each cell feels, in tiles; 255 is not known yet. */
  private readonly tiles = new Map<number, Uint8Array>();
  private readonly goes: (house: MapHouse) => boolean;
  private readonly gone = new Map<MapHouse, boolean>();
  private readonly found = new Map<string, Point[]>();
  private readonly turns = new Map<string, number>();

  constructor(private readonly around: Around) {
    const { village, road, layout, standing, buildings } = around;
    this.goes = goneFrom(around);
    const house = (box: Box, at: Point, turn: number, front: number): House => ({ ...box, door: from(at, turn, 0, front + STEP_OUT) });
    this.boxes = [
      // Skiers may cross a car park.
      ...buildings.filter(b => b.type !== 'parking').map(b => { const box = boxOf(b); return house(box, b.at, b.turn, (box.x - b.at.x) * Math.sin(b.turn) + (box.z - b.at.z) * Math.cos(b.turn) + box.d); }),
      ...layout.lots.filter(l => standing.has(l)).map(l => house(boxAt(OLD_HOUSE, l.at, l.turn), l.at, l.turn, OLD_HOUSE[3])),
      ...(standing.has(layout.church) ? [house(boxAt(CHURCH, layout.church.at, layout.church.turn), layout.church.at, layout.church.turn, CHURCH[3])] : []),
    ];
    this.things = layout.things.filter(t => standing.has(t) && t.name !== 'lamp' && t.name !== 'potted').map(t => ({ at: t.at, room: t.name === 'tree' ? 9 : t.name === 'parking' ? 13 : Math.min(6, t.room) }));
    const lay = (p: Point, reach: number, put: (cell: { boxes: House[]; things: { at: Point; room: number }[] }) => void) => {
      for (let z = Math.floor((p.z - reach) / NEAR); z <= Math.floor((p.z + reach) / NEAR); z++) {
        for (let x = Math.floor((p.x - reach) / NEAR); x <= Math.floor((p.x + reach) / NEAR); x++) {
          const key = keyOf(x * NEAR, z * NEAR, NEAR);
          let cell = this.near.get(key);
          if (!cell) this.near.set(key, (cell = { boxes: [], things: [] }));
          put(cell);
        }
      }
    };
    for (const box of this.boxes) lay(box, Math.hypot(box.w, box.d) + CLEAR, cell => cell.boxes.push(box));
    for (const thing of this.things) lay(thing.at, thing.room + CLEAR, cell => cell.things.push(thing));

    const pave = (path: PathPoint[], half: number, feel: number) => {
      for (let i = 1; i < path.length; i++) {
        const [a, b] = [path[i - 1], path[i]];
        const run = distance(a, b) || 1;
        for (let d = 0; d < run; d += CELL / 2) {
          for (let side = -half; side <= half; side += CELL / 2) {
            this.paved.set(keyOf(a.x + ((b.x - a.x) * d - (b.z - a.z) * side) / run, a.z + ((b.z - a.z) * d + (b.x - a.x) * side) / run, CELL), feel);
          }
        }
      }
    };
    const close = road.filter(p => distance(p, village) < FAR);
    pave(close, ROAD + 5, FEEL.street);
    pave(close.filter(p => p.at > SQUARE), ROAD - 3, FEEL.cars);
    for (const { path, half } of layout.streets) pave(path, half, FEEL.street);
  }

  /** The building or old house at a spot. */
  private houseAt(p: Point): House | undefined {
    return this.near.get(keyOf(p.x, p.z, NEAR))?.boxes.find(b => awayFromBox(b, p) === 0);
  }

  private solid(p: Point, clear: number): boolean {
    const { land } = this.around;
    const near = this.near.get(keyOf(p.x, p.z, NEAR));
    if (near && (near.boxes.some(b => awayFromBox(b, p) < clear) || near.things.some(t => distance(t.at, p) < t.room + clear - CLEAR))) return true;
    if (!land) return false;
    if (land.at(p) === 'water') return true;
    const house = land.houseNear(p, clear);
    if (!house) return false;
    let gone = this.gone.get(house);
    if (gone === undefined) this.gone.set(house, (gone = this.goes(house)));
    return !gone;
  }

  private cell(cx: number, cz: number): number {
    const key = (cx >> 6) + 512 + ((cz >> 6) + 512) * 2048;
    let tile = this.tiles.get(key);
    if (!tile) this.tiles.set(key, (tile = new Uint8Array(4096).fill(255)));
    const i = (cx & 63) + (cz & 63) * 64;
    if (tile[i] === 255) {
      const { land, village } = this.around;
      const p = { x: (cx + 0.5) * CELL, z: (cz + 0.5) * CELL };
      const feel = this.solid(p, CLEAR) ? 0 : (this.paved.get(keyOf(p.x, p.z, CELL)) ?? (distance(p, village) < SQUARE || land?.laneNear(p, 5) || land?.roadNear(p, 7) ? FEEL.street : FEEL.snow));
      tile[i] = KINDS.indexOf(feel) + (feel && !this.solid(p, CLEAR + CELL * 0.71) ? OPEN : 0);
    }
    return tile[i];
  }
  /** How long a meter feels here, or 0 where nobody can walk. */
  private feel(cx: number, cz: number): number {
    return KINDS[this.cell(cx, cz) % OPEN];
  }

  /** The nearest free cell, on this side of the houses around. */
  private free(p: Point): [number, number] | null {
    const [cx, cz] = [Math.floor(p.x / CELL), Math.floor(p.z / CELL)];
    let beyond: [number, number] | null = null;
    for (let ring = 0; ring < 14; ring++) {
      const cells: { cell: [number, number]; middle: Point; away: number }[] = [];
      for (let dz = -ring; dz <= ring; dz++) {
        for (let dx = -ring; dx <= ring; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring || !this.feel(cx + dx, cz + dz)) continue;
          const middle = { x: (cx + dx + 0.5) * CELL, z: (cz + dz + 0.5) * CELL };
          cells.push({ cell: [cx + dx, cz + dz], middle, away: distance(p, middle) });
        }
      }
      cells.sort((a, b) => a.away - b.away);
      const good = cells.find(c => this.clear(p, c.middle));
      if (good) return good.cell;
      beyond ??= cells[0]?.cell ?? null;
    }
    return beyond;
  }

  /** Whether a straight line is free, and how long it feels. */
  private line(a: Point, b: Point): number {
    const far = distance(a, b);
    const pieces = Math.max(1, Math.ceil(far / 2));
    let sum = 0;
    for (let i = 0; i <= pieces; i++) {
      const p = { x: a.x + ((b.x - a.x) * i) / pieces, z: a.z + ((b.z - a.z) * i) / pieces };
      const cell = this.cell(Math.floor(p.x / CELL), Math.floor(p.z / CELL));
      if (cell < OPEN && this.solid(p, CLEAR - 0.8)) return Infinity;
      sum += KINDS[cell % OPEN] || FEEL.cars;
    }
    return (sum / (pieces + 1)) * far;
  }

  /** Whether no wall stands between two spots, even if one is right next to a wall. */
  clear(a: Point, b: Point): boolean {
    const pieces = Math.max(1, Math.ceil(distance(a, b) * 3));
    for (let i = 0; i <= pieces; i++) if (this.solid({ x: a.x + ((b.x - a.x) * i) / pieces, z: a.z + ((b.z - a.z) * i) / pieces }, 0.05)) return false;
    return true;
  }

  private search([sx, sz]: [number, number], [ex, ez]: [number, number], wall = 0): Point[] | null {
    // A window with both of them in the middle.
    const [left, top] = [((sx + ex) >> 1) - WINDOW / 2, ((sz + ez) >> 1) - WINDOW / 2];
    const { cost, came, state } = search;
    state.fill(0);
    const guess = (x: number, z: number) => {
      const [dx, dz] = [Math.abs(x - ex), Math.abs(z - ez)];
      return Math.max(dx, dz) + Math.min(dx, dz) * 0.414;
    };
    // A heap with the most promising cell on top.
    const heap: number[] = [];
    const rank: number[] = [];
    const push = (cell: number, f: number) => {
      let i = heap.length;
      for (; i > 0; i = (i - 1) >> 1) {
        const up = (i - 1) >> 1;
        if (rank[up] <= f) break;
        [heap[i], rank[i]] = [heap[up], rank[up]];
      }
      [heap[i], rank[i]] = [cell, f];
    };
    const pop = (): number => {
      const first = heap[0];
      const [cell, f] = [heap.pop()!, rank.pop()!];
      const count = heap.length;
      if (count > 0) {
        let i = 0;
        for (;;) {
          let k = 2 * i + 1;
          if (k >= count) break;
          if (k + 1 < count && rank[k + 1] < rank[k]) k++;
          if (rank[k] >= f) break;
          [heap[i], rank[i]] = [heap[k], rank[k]];
          i = k;
        }
        [heap[i], rank[i]] = [cell, f];
      }
      return first;
    };
    const [start, end] = [sx - left + (sz - top) * WINDOW, ex - left + (ez - top) * WINDOW];
    [cost[start], came[start], state[start]] = [0, -1, 1];
    push(start, guess(sx, sz));
    while (heap.length > 0) {
      const here = pop();
      if (state[here] === 2) continue;
      state[here] = 2;
      if (here === end) {
        const cells: Point[] = [];
        for (let k = here; k >= 0; k = came[k]) cells.push({ x: ((k % WINDOW) + left + 0.5) * CELL, z: (Math.floor(k / WINDOW) + top + 0.5) * CELL });
        return cells.reverse();
      }
      const [x, z] = [(here % WINDOW) + left, Math.floor(here / WINDOW) + top];
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const [nx, nz] = [x + dx, z + dz];
          if ((!dx && !dz) || nx < left || nz < top || nx >= left + WINDOW || nz >= top + WINDOW) continue;
          const next = here + dx + dz * WINDOW;
          if (state[next] === 2) continue;
          const feel = this.feel(nx, nz) || wall;
          // Not across the corner of a house either.
          if (!feel || (!wall && dx && dz && (!this.feel(nx, z) || !this.feel(x, nz)))) continue;
          const total = cost[here] + feel * (dx && dz ? 1.414 : 1);
          if (state[next] === 1 && total >= cost[next]) continue;
          [cost[next], came[next], state[next]] = [total, here, 1];
          push(next, total + guess(nx, nz));
        }
      }
    }
    return null;
  }

  /** Takes out the corners that the grid made. */
  private straighten(points: Point[]): Point[] {
    const feels = [0];
    for (let i = 1; i < points.length; i++) feels.push(feels[i - 1] + Math.min(this.line(points[i - 1], points[i]), distance(points[i - 1], points[i]) * FEEL.cars));
    const way = [points[0]];
    for (let i = 0; i < points.length - 1; ) {
      let next = i + 1;
      for (let k = i + 2, misses = 0; k < points.length && misses < 12; k++) {
        if (this.line(points[i], points[k]) <= (feels[k] - feels[i]) * 1.02) [next, misses] = [k, 0];
        else misses++;
      }
      way.push(points[(i = next)]);
    }
    return way;
  }

  /** The way on foot from one place to another, with both of them. Straight ahead where there is none. */
  route(start: Point, end: Point): Point[] {
    if (distance(start, end) > FAR || distance(start, end) < 1) return [start, end];
    const key = [start.x, start.z, end.x, end.z].map(v => Math.round(v * 2)).join();
    let middle = this.found.get(key);
    if (!middle) {
      if (this.found.size > REMEMBER) this.found.clear();
      this.found.set(key, (middle = this.find(start, end)));
    }
    return [start, ...middle, end];
  }

  private find(start: Point, end: Point): Point[] {
    const [out, goal] = [this.houseAt(start), this.houseAt(end)];
    if (out && out === goal) return [];
    // Through the front door.
    const [a, b] = [out?.door ?? start, goal?.door ?? end];
    const [first, last] = [this.free(a), this.free(b)];
    // Where an older resort has built its houses too close to each other they squeeze through.
    const cells = first && last && (this.search(first, last) ?? this.search(first, last, SQUEEZE));
    if (!cells) return [...(out ? [a] : []), ...(goal ? [b] : [])];
    const open = (p: Point) => !this.solid(p, CLEAR - 0.8);
    const way = this.straighten([...(open(a) ? [a] : []), ...cells, ...(open(b) ? [b] : [])]);
    return way.filter(p => p !== start && p !== end);
  }

  /** The same with some room between those who go the same way: `lane` is from -1 to 1. */
  beside(way: Point[], lane: number): Point[] {
    return way.map((p, i) => {
      if (i === 0 || i === way.length - 1) return p;
      const [a, b] = [way[i - 1], way[i + 1]];
      const run = distance(a, b) || 1;
      const moved = { x: p.x - ((b.z - a.z) / run) * lane * 3, z: p.z + ((b.x - a.x) / run) * lane * 3 };
      return [a, b].every(q => this.line(q, moved) < Infinity) ? moved : p;
    });
  }

  /** Where someone waits in front of a lift. The line bends around what stands behind it. */
  inLine({ bottom, top }: { bottom: Point; top: Point }, k: number): Point {
    const ahead = Math.atan2(top.x - bottom.x, top.z - bottom.z);
    const spot = (turn: number, i: number): Point => from(bottom, ahead + turn, ((i % 4) - 1.5) * -LINE.wide, -LINE.from - Math.floor(i / 4) * LINE.row);
    const key = `${bottom.x},${bottom.z},${ahead}`;
    let turn = this.turns.get(key);
    if (turn === undefined) {
      const hits = (t: number) => Array.from({ length: LINE.rows * 4 }, (_, i) => i).filter(i => this.solid(spot(t, i), CLEAR)).length;
      turn = LINE.turns.map(t => ({ t, bad: hits(t) })).reduce((a, b) => (b.bad < a.bad ? b : a)).t;
      this.turns.set(key, turn);
    }
    return spot(turn, k);
  }
}
