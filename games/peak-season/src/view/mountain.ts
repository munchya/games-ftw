import * as THREE from 'three';
import { seeded } from '../../../shared/random';
import type { Mountain } from '../data/mountains';
import { SLOPE_WIDTH } from '../data/slopes';
import type { Resort } from '../sim/resort';
import { colorFor } from '../sim/slope';
import { distance, type Terrain } from '../sim/terrain';
import { FORBIDDEN, merged, painted, SCALE, SLOPE_COLORS, toy } from './world';

const SNOW = new THREE.Color(0xf7faff);
const SHADE = new THREE.Color(0xdfe9f3);
const ROCK = new THREE.Color(0x8c8b95);
const WOODS = new THREE.Color(0xdde7e4);
const between = (v: number, from: number, to: number): number => Math.min(1, Math.max(0, (v - from) / (to - from)));

/** Soft random patches, 0 to 1. */
function patches(seed: number, size: number): (x: number, z: number) => number {
  const random = seeded(seed);
  const side = 64;
  const values = Float32Array.from({ length: side * side }, random);
  const value = (x: number, z: number) => values[(((z % side) + side) % side) * side + (((x % side) + side) % side)];
  return (x, z) => {
    const [gx, gz] = [x / size, z / size];
    const [ix, iz] = [Math.floor(gx), Math.floor(gz)];
    const ease = (f: number) => f * f * (3 - 2 * f);
    const [fx, fz] = [ease(gx - ix), ease(gz - iz)];
    const north = value(ix, iz) * (1 - fx) + value(ix + 1, iz) * fx;
    const south = value(ix, iz + 1) * (1 - fx) + value(ix + 1, iz + 1) * fx;
    return north * (1 - fz) + south * fz;
  };
}

/** The four cut sides, like a model standing on a table. */
function sides(terrain: Terrain, bottom: number): THREE.Mesh {
  const { side, cell, size, heights } = terrain;
  const position: number[] = [];
  const color: number[] = [];
  const snow = new THREE.Color(0xe8f0f8);
  const earth = new THREE.Color(0x8a6f5a);
  const deep = new THREE.Color(0x6b5546);
  const wall = (point: (i: number) => [number, number, number]) => {
    for (let i = 0; i < side - 1; i++) {
      const [a, b] = [point(i), point(i + 1)];
      const layers: [number, number, THREE.Color][] = [[0, 25, snow], [25, 160, earth]];
      for (const [top, low, tone] of [...layers, [160, Infinity, deep] as (typeof layers)[0]]) {
        const y = (p: number[], down: number) => Math.max(bottom, p[1] - down);
        const corners = [
          [a[0], y(a, top), a[2]], [a[0], y(a, low), a[2]], [b[0], y(b, top), b[2]],
          [b[0], y(b, top), b[2]], [a[0], y(a, low), a[2]], [b[0], y(b, low), b[2]],
        ];
        for (const [x, h, z] of corners) {
          position.push(x * SCALE, h * SCALE, z * SCALE);
          color.push(tone.r, tone.g, tone.b);
        }
      }
    }
  };
  const last = side - 1;
  wall(i => [i * cell, heights[last * side + i], size]);
  wall(i => [size - i * cell, heights[last - i], 0]);
  wall(i => [size, heights[(last - i) * side + last], size - i * cell]);
  wall(i => [0, heights[i * side], i * cell]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
}

export class MountainView {
  readonly group = new THREE.Group();
  private readonly ground: THREE.BufferGeometry;
  private readonly natural: THREE.BufferAttribute;
  private readonly steepness: THREE.BufferAttribute;
  private readonly trees: THREE.InstancedMesh;
  private readonly spots: { x: number; z: number; size: number; turn: number }[] = [];

  constructor(
    private readonly terrain: Terrain,
    mountain: Mountain,
  ) {
    const { side, cell, heights, size } = terrain;
    const woods = patches(11, 420);
    const detail = patches(12, 130);
    /** 0 on open ground, 1 in thick forest. */
    const forest = (x: number, z: number): number => {
      const h = terrain.height(x, z);
      const tall = 1 - between(h, mountain.treeLine - 160, mountain.treeLine + 60);
      return tall * between(woods(x, z) * 0.7 + detail(x, z) * 0.3, 0.36, 0.56) * (1 - between(terrain.grade(x, z), 0.75, 1));
    };

    const position = new Float32Array(side * side * 3);
    const natural = new Float32Array(side * side * 3);
    const steepness = new Float32Array(side * side * 3);
    const tone = new THREE.Color();
    const mark = new THREE.Color();
    for (let row = 0; row < side; row++) {
      for (let col = 0; col < side; col++) {
        const i = row * side + col;
        const [x, z] = [col * cell, row * cell];
        const grade = terrain.grade(x, z);
        position.set([x * SCALE, heights[i] * SCALE, z * SCALE], i * 3);
        tone.copy(SNOW).lerp(SHADE, between(detail(x, z), 0.4, 0.9) * 0.5);
        tone.lerp(WOODS, forest(x, z) * 0.8).lerp(ROCK, between(grade + (detail(x, z) - 0.5) * 0.25, 0.62, 0.95) * 0.85);
        natural.set([tone.r, tone.g, tone.b], i * 3);
        const color = colorFor(grade);
        tone.copy(SNOW).lerp(mark.set(color ? SLOPE_COLORS[color] : FORBIDDEN), 0.5);
        steepness.set([tone.r, tone.g, tone.b], i * 3);
      }
    }
    const index: number[] = [];
    for (let row = 0; row < side - 1; row++) {
      for (let col = 0; col < side - 1; col++) {
        const a = row * side + col;
        index.push(a, a + side, a + 1, a + side, a + side + 1, a + 1);
      }
    }
    this.natural = new THREE.BufferAttribute(natural, 3);
    this.steepness = new THREE.BufferAttribute(steepness, 3);
    this.ground = new THREE.BufferGeometry();
    this.ground.setAttribute('position', new THREE.BufferAttribute(position, 3));
    this.ground.setAttribute('color', this.natural);
    this.ground.setIndex(index);
    this.ground.computeVertexNormals();
    const ground = new THREE.Mesh(this.ground, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
    ground.receiveShadow = true;
    ground.castShadow = true;

    const bottom = heights.reduce((low, h) => Math.min(low, h), Infinity) - 220;
    const table = new THREE.Mesh(
      new THREE.CylinderGeometry(size * SCALE * 0.82, size * SCALE * 0.84, 1.2, 96),
      new THREE.MeshStandardMaterial({ color: 0xc79a6b, roughness: 0.7 }),
    );
    table.position.set((size * SCALE) / 2, bottom * SCALE - 0.6, (size * SCALE) / 2);
    table.receiveShadow = true;
    this.group.add(ground, sides(terrain, bottom), table);

    const random = seeded(5);
    const gap = 58;
    for (let z = gap; z < size - gap; z += gap) {
      for (let x = gap; x < size - gap; x += gap) {
        const spot = { x: x + (random() - 0.5) * gap, z: z + (random() - 0.5) * gap, size: 0.75 + random() * 0.6, turn: random() * 6 };
        if (random() < forest(spot.x, spot.z) * 0.92) this.spots.push(spot);
      }
    }
    const cone = (radius: number, height: number, y: number, hex: number) =>
      painted(new THREE.ConeGeometry(radius, height, 6).translate(0, y, 0), hex);
    const tree = merged(cone(0.12, 0.22, 0.13, 0x2f6b4f), cone(0.092, 0.2, 0.24, 0x3b7d5c), cone(0.055, 0.13, 0.35, 0xeaf3f6));
    this.trees = new THREE.InstancedMesh(tree, toy, this.spots.length);
    this.trees.castShadow = true;
    this.trees.frustumCulled = false;
    this.group.add(this.trees);
  }

  /** Clears the trees from everything that has been built. */
  clearFor(resort: Resort): void {
    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const lines = [
      ...resort.slopes.map(s => ({ points: s.path as { x: number; z: number }[], width: SLOPE_WIDTH / 2 + 14 })),
      ...resort.lifts.map(l => {
        const count = Math.ceil(l.length / 20);
        const step = (i: number) => ({
          x: l.bottom.x + ((l.top.x - l.bottom.x) * i) / count,
          z: l.bottom.z + ((l.top.z - l.bottom.z) * i) / count,
        });
        return { points: Array.from({ length: count + 1 }, (_, i) => step(i)), width: 26 };
      }),
      { points: [resort.village], width: 210 },
    ];
    // Marks the ground near each line, so thousands of trees need only one lookup each.
    const cell = 20;
    const taken = new Set<number>();
    for (const { points, width } of lines) {
      for (const p of points) {
        const reach = Math.ceil(width / cell);
        const [cx, cz] = [Math.round(p.x / cell), Math.round(p.z / cell)];
        for (let dz = -reach; dz <= reach; dz++) {
          for (let dx = -reach; dx <= reach; dx++) {
            if (distance({ x: (cx + dx) * cell, z: (cz + dz) * cell }, p) <= width) taken.add((cz + dz) * 10_000 + cx + dx);
          }
        }
      }
    }
    this.spots.forEach(({ x, z, size, turn: angle }, i) => {
      const cleared = taken.has(Math.round(z / cell) * 10_000 + Math.round(x / cell));
      turn.setFromAxisAngle(up, angle);
      const s = cleared ? 0 : size;
      matrix.compose(
        new THREE.Vector3(x * SCALE, (this.terrain.height(x, z) - 3) * SCALE, z * SCALE),
        turn,
        new THREE.Vector3(s, s, s),
      );
      this.trees.setMatrixAt(i, matrix);
    });
    this.trees.instanceMatrix.needsUpdate = true;
  }

  showSteepness(on: boolean): void {
    this.ground.setAttribute('color', on ? this.steepness : this.natural);
  }
}
