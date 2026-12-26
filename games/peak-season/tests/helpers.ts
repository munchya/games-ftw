import { readFileSync } from 'node:fs';
import { KOPAONIK, MAP_SIDE } from '../src/data/mountains';
import { decodeHeights, Terrain } from '../src/sim/terrain';

/** A map whose height comes from a formula, 5 km wide. */
export function made(height: (x: number, z: number) => number): Terrain {
  const side = 101;
  const cell = 50;
  const heights = Float32Array.from({ length: side * side }, (_, i) => height((i % side) * cell, Math.floor(i / side) * cell));
  return new Terrain(heights, side, 5000);
}

/** Climbs toward the north at the given steepness; z = 5000 is the valley. */
export const ramp = (grade: number): Terrain => made((_x, z) => 1000 + (5000 - z) * grade);

export function kopaonik(): Terrain {
  const file = readFileSync(`${import.meta.dirname}/../src/data/terrain/kopaonik.bin`);
  return new Terrain(decodeHeights(new Uint8Array(file).buffer), MAP_SIDE, KOPAONIK.size);
}
