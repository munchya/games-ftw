/** A spot on the map in meters: x to the east, z to the south, from the north-west corner. */
export interface Point {
  x: number;
  z: number;
}

export const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.z - b.z);

/** Height files hold little-endian 16-bit numbers in tenths of a meter. */
export function decodeHeights(file: ArrayBuffer): Float32Array {
  const view = new DataView(file);
  return Float32Array.from({ length: file.byteLength / 2 }, (_, i) => view.getUint16(i * 2, true) / 10);
}

export class Terrain {
  readonly cell: number;

  constructor(
    readonly heights: Float32Array,
    /** Height points along one side. */
    readonly side: number,
    /** Width of the square map in meters. */
    readonly size: number,
  ) {
    this.cell = size / (side - 1);
  }

  /** Height in meters, on the same triangles that get drawn. */
  height(x: number, z: number): number {
    const { side, heights } = this;
    const gx = Math.min(side - 1, Math.max(0, x / this.cell));
    const gz = Math.min(side - 1, Math.max(0, z / this.cell));
    const col = Math.min(side - 2, Math.floor(gx));
    const row = Math.min(side - 2, Math.floor(gz));
    const fx = gx - col;
    const fz = gz - row;
    const i = row * side + col;
    const east = heights[i + 1];
    const south = heights[i + side];
    if (fx + fz <= 1) return heights[i] + fx * (east - heights[i]) + fz * (south - heights[i]);
    const far = heights[i + side + 1];
    return far + (1 - fx) * (south - far) + (1 - fz) * (east - far);
  }

  /** Steepness where 1 means 45 degrees. */
  grade(x: number, z: number): number {
    const d = this.cell;
    return Math.hypot(this.height(x + d, z) - this.height(x - d, z), this.height(x, z + d) - this.height(x, z - d)) / (2 * d);
  }

  inside({ x, z }: Point, margin = 0): boolean {
    return x >= margin && z >= margin && x <= this.size - margin && z <= this.size - margin;
  }
}
