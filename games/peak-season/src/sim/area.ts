import { SETTLED, VILLAGE_AREA } from '../data/buildings';
import type { Land } from './land';
import { distance, type Point } from './terrain';

/** Meters between two points of the grid. */
const CELL = 25;
/** Meters outside the border that the grid still tells apart. */
const BEYOND = 60;

type Circle = Point & { radius: number };

/** Houses in towns, not the few huts and hotels that stand together up on the mountain. */
function settled({ houses }: Land): Circle[] {
  const { near, houses: enough, room } = SETTLED;
  const cells = new Map<string, Point[]>();
  const cellOf = (v: number) => Math.floor(v / near);
  for (const h of houses) {
    const k = `${cellOf(h.x)},${cellOf(h.z)}`;
    const cell = cells.get(k);
    if (cell) cell.push(h);
    else cells.set(k, [h]);
  }
  const around = ({ x, z }: Point): Point[] => [-1, 0, 1].flatMap(dz => [-1, 0, 1].flatMap(dx => cells.get(`${cellOf(x) + dx},${cellOf(z) + dz}`) ?? []));
  const seen = new Set<Point>();
  const towns: Circle[] = [];
  for (const first of houses) {
    if (seen.has(first)) continue;
    seen.add(first);
    const town: Point[] = [first];
    // Goes from house to house; the list grows while it is read.
    for (const h of town) {
      for (const next of around(h)) {
        if (seen.has(next) || distance(next, h) > near) continue;
        seen.add(next);
        town.push(next);
      }
    }
    if (town.length >= enough) towns.push(...town.map(({ x, z }) => ({ x, z, radius: room })));
  }
  return towns;
}

const known = new WeakMap<Land, Circle[]>();

/** Everything that counts as the village: the square, the houses that stand together, and what was built next to them. */
export class VillageArea {
  private readonly side: number;
  /** Meters to the border at each point of the grid, negative inside. */
  private readonly away: Float32Array;

  constructor(
    village: Point,
    private readonly size: number,
    land: Land | null,
    /** What the player built, oldest first. Each makes the village larger if it stands inside. */
    built: readonly Circle[] = [],
  ) {
    this.side = Math.ceil(size / CELL) + 1;
    this.away = new Float32Array(this.side * this.side).fill(BEYOND);
    this.grow({ ...village, radius: VILLAGE_AREA });
    if (land) {
      let houses = known.get(land);
      if (!houses) known.set(land, (houses = settled(land)));
      for (const h of houses) this.grow(h);
    }
    // Something new can connect what was out of reach before.
    let waiting = [...built];
    for (let before = -1; before !== waiting.length; ) {
      before = waiting.length;
      waiting = waiting.filter(b => {
        if (!this.has(b)) return true;
        this.grow(b);
        return false;
      });
    }
  }

  private grow({ x, z, radius }: Circle): void {
    const reach = radius + BEYOND;
    const [low, high] = [(v: number) => Math.max(0, Math.ceil((v - reach) / CELL)), (v: number) => Math.min(this.side - 1, Math.floor((v + reach) / CELL))];
    for (let row = low(z); row <= high(z); row++) {
      for (let col = low(x); col <= high(x); col++) {
        const i = row * this.side + col;
        this.away[i] = Math.min(this.away[i], Math.hypot(col * CELL - x, row * CELL - z) - radius);
      }
    }
  }

  has({ x, z }: Point): boolean {
    if (x < 0 || z < 0 || x > this.size || z > this.size) return false;
    const [col, row] = [Math.min(this.side - 2, Math.floor(x / CELL)), Math.min(this.side - 2, Math.floor(z / CELL))];
    const [fx, fz] = [x / CELL - col, z / CELL - row];
    const i = row * this.side + col;
    const { away, side } = this;
    return (away[i] * (1 - fx) + away[i + 1] * fx) * (1 - fz) + (away[i + side] * (1 - fx) + away[i + side + 1] * fx) * fz <= 0;
  }

  /** The border, as short pieces. */
  outline(): [Point, Point][] {
    const { side, away } = this;
    const pieces: [Point, Point][] = [];
    for (let row = 0; row < side - 1; row++) {
      for (let col = 0; col < side - 1; col++) {
        const corners = [[col, row], [col + 1, row], [col + 1, row + 1], [col, row + 1]].map(([x, z]) => ({ x: x * CELL, z: z * CELL, v: away[z * side + x] }));
        const cuts: Point[] = [];
        corners.forEach((a, k) => {
          const b = corners[(k + 1) % 4];
          if (a.v <= 0 === b.v <= 0) return;
          const f = a.v / (a.v - b.v);
          cuts.push({ x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f });
        });
        for (let k = 0; k + 1 < cuts.length; k += 2) pieces.push([cuts[k], cuts[k + 1]]);
      }
    }
    return pieces;
  }
}
