import { distance, type Point } from '../sim/terrain';

/** Meters across the squares in which trees go. */
const SQUARE = 20;
/** The same for narrow lines, which would slip through between the middles of large squares. */
const FINE = 4;
const keyOf = (x: number, z: number, side: number): number => Math.round(z / side) * 10_000 + Math.round(x / side);

export interface Cleared {
  points: readonly Point[];
  /** Meters from the points. */
  width: number;
  narrow?: boolean;
}

/** Ground without trees. Marked in squares, so thousands of trees need only a lookup or two each. */
export class Clearing {
  private readonly wide = new Set<number>();
  private readonly fine = new Set<number>();

  constructor(lines: readonly Cleared[]) {
    for (const line of lines) {
      if (line.narrow) this.mark(this.fine, FINE, { ...line, points: line.points.flatMap((p, i, all) => (i ? [{ x: (p.x + all[i - 1].x) / 2, z: (p.z + all[i - 1].z) / 2 }, p] : [p])) });
      else this.mark(this.wide, SQUARE, line);
    }
  }

  private mark(squares: Set<number>, side: number, { points, width }: Cleared): void {
    const reach = Math.ceil(width / side);
    for (const p of points) {
      const [cx, cz] = [Math.round(p.x / side), Math.round(p.z / side)];
      for (let dz = -reach; dz <= reach; dz++) {
        for (let dx = -reach; dx <= reach; dx++) {
          if (distance({ x: (cx + dx) * side, z: (cz + dz) * side }, p) <= width) squares.add((cz + dz) * 10_000 + cx + dx);
        }
      }
    }
  }

  has({ x, z }: Point): boolean {
    return this.wide.has(keyOf(x, z, SQUARE)) || this.fine.has(keyOf(x, z, FINE));
  }
}
