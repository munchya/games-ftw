import { readFileSync } from 'node:fs';
import { MAP_SIDE, type Mountain, type MountainId, MOUNTAINS } from '../src/data/mountains';
import { GROUP_IDS } from '../src/data/groups';
import type { Resort } from '../src/sim/resort';
import { Land, type MapFile } from '../src/sim/land';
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

const file = (name: string): Buffer => readFileSync(`${import.meta.dirname}/../src/data/terrain/${name}`);

export function real(id: MountainId): { mountain: Mountain; terrain: Terrain; land: Land } {
  const mountain = MOUNTAINS[id];
  return {
    mountain,
    terrain: new Terrain(decodeHeights(new Uint8Array(file(`${id}.bin`)).buffer), MAP_SIDE, mountain.size),
    land: new Land(new Uint8Array(file(`${id}-land.bin`)), mountain.size, JSON.parse(file(`${id}-map.json`).toString()) as MapFile),
  };
}

export const kopaonik = (): Terrain => real('kopaonik').terrain;

/** Every group has come already, so everything can be built. */
export const welcomeAll = (resort: Resort): void => resort.groups.restore({ here: [...GROUP_IDS], legend: false });
