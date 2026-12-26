import * as THREE from 'three';
import { seeded } from '../../../shared/random';
import { BUILDINGS } from '../data/buildings';
import type { Mountain } from '../data/mountains';
import type { Resort } from '../sim/resort';
import { colorFor } from '../sim/slope';
import { distance, type Terrain } from '../sim/terrain';
import type { Weather } from '../sim/weather';
import { FORBIDDEN, merged, painted, SCALE, SLOPE_COLORS, toy } from './world';

const SNOW = new THREE.Color(0xfbfdff);
const SHADE = new THREE.Color(0xdce8f8);
const ROCK = new THREE.Color(0x8c8b95);
const WOODS = new THREE.Color(0xd3e2e2);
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

/** How far the land goes on past the map, in meters. */
const BEYOND = 26_000;

/** Made-up hills around the real map, so it doesn't end in the air. */
function surroundings(terrain: Terrain): (x: number, z: number) => number {
  const { size } = terrain;
  const hills = patches(21, 2600);
  const knolls = patches(22, 900);
  const edge = Array.from({ length: 200 }, (_, i) => {
    const at = ((i % 50) / 50) * size;
    return [terrain.height(at, 0), terrain.height(at, size), terrain.height(0, at), terrain.height(size, at)][i % 4];
  });
  const usual = edge.reduce((sum, h) => sum + h, 0) / edge.length;
  return (x, z) => {
    const [cx, cz] = [Math.min(size, Math.max(0, x)), Math.min(size, Math.max(0, z))];
    const away = Math.hypot(x - cx, z - cz);
    const near = between(away, 0, 3200);
    const far = usual - 260 + (hills(x, z) - 0.5) * 900 + (knolls(x, z) - 0.5) * 260;
    return terrain.height(cx, cz) + (far - terrain.height(cx, cz)) * near * near * (3 - 2 * near);
  };
}

const GRASS = new THREE.Color(0x9c9a6c);
const EARTH = new THREE.Color(0x8b7b5e);

export class MountainView {
  /** 1 shows a line every 20 m of height, and a bold one every 100 m. */
  private readonly lines = { value: 0 };
  /** The colors under deep snow, and how easily each spot loses its snow. */
  private readonly deep: Float32Array;
  private readonly windy: Float32Array;
  private snowShown = -1;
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
    const land = surroundings(terrain);
    /** 0 on open ground, 1 in thick forest. */
    const forest = (x: number, z: number): number => {
      const h = land(x, z);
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
    this.deep = natural.slice();
    this.windy = Float32Array.from({ length: side * side }, (_, i) => detail((i % side) * cell, Math.floor(i / side) * cell) + terrain.grade((i % side) * cell, Math.floor(i / side) * cell) * 0.5);
    this.natural = new THREE.BufferAttribute(natural, 3);
    this.steepness = new THREE.BufferAttribute(steepness, 3);
    this.ground = new THREE.BufferGeometry();
    this.ground.setAttribute('position', new THREE.BufferAttribute(position, 3));
    this.ground.setAttribute('color', this.natural);
    this.ground.setIndex(index);
    this.ground.computeVertexNormals();
    this.smoothEdge(this.ground, land);
    const surface = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    surface.onBeforeCompile = shader => {
      shader.uniforms.lines = this.lines;
      shader.vertexShader = `varying float vUp;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n vUp = position.y * 100.0;');
      shader.fragmentShader = `uniform float lines;\nvarying float vUp;\n${shader.fragmentShader}`.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float fine = 1.0 - min(abs(fract(vUp / 20.0 - 0.5) - 0.5) / fwidth(vUp / 20.0), 1.0);
        float bold = 1.0 - min(abs(fract(vUp / 100.0 - 0.5) - 0.5) / fwidth(vUp / 100.0) / 1.8, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.2, 0.32), lines * max(fine * 0.3, bold * 0.75));`,
      );
    };
    const ground = new THREE.Mesh(this.ground, surface);
    ground.receiveShadow = true;
    ground.castShadow = true;

    this.group.add(ground, this.outland(land, forest));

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

    // The forest thins out past the map instead of stopping at a line.
    const outside: THREE.Matrix4[] = [];
    const reach = 2600;
    for (let z = -reach; z < size + reach; z += 95) {
      for (let x = -reach; x < size + reach; x += 95) {
        const [px, pz] = [x + (random() - 0.5) * 95, z + (random() - 0.5) * 95];
        const away = Math.max(-px, -pz, px - size, pz - size);
        if (away < 20 || random() > forest(px, pz) * (1 - away / reach)) continue;
        const s = 0.9 + random() * 0.7;
        outside.push(new THREE.Matrix4().makeRotationY(random() * 6).scale(new THREE.Vector3(s, s, s)).setPosition(px * SCALE, (land(px, pz) - 3) * SCALE, pz * SCALE));
      }
    }
    const others = new THREE.InstancedMesh(tree, toy, outside.length);
    outside.forEach((matrix, i) => others.setMatrixAt(i, matrix));
    others.frustumCulled = false;
    this.group.add(this.trees, others);
  }

  /** The same light on both sides of the line where the real map ends. */
  private smoothEdge(geometry: THREE.BufferGeometry, land: (x: number, z: number) => number): void {
    const { cell: d, size } = this.terrain;
    const { position, normal } = geometry.attributes;
    const n = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      const [x, z] = [position.getX(i) / SCALE, position.getZ(i) / SCALE];
      if (Math.abs(Math.max(-x, -z, x - size, z - size)) > d / 2) continue;
      n.set(land(x - d, z) - land(x + d, z), 2 * d, land(x, z - d) - land(x, z + d)).normalize();
      normal.setXYZ(i, n.x, n.y, n.z);
    }
  }

  /** The ground around the map. Its inner edge uses the map's own points, so there is no gap. */
  private outland(land: (x: number, z: number) => number, forest: (x: number, z: number) => number): THREE.Mesh {
    const { side, cell, size } = this.terrain;
    const steps = 44;
    const out = Array.from({ length: steps }, (_, i) => BEYOND * ((i + 1) / steps) ** 2.2);
    const lines = [...out.map(d => -d).reverse(), ...Array.from({ length: side }, (_, i) => i * cell), ...out.map(d => size + d)];
    const position: number[] = [];
    const color: number[] = [];
    const tone = new THREE.Color();
    const pines = new THREE.Color(0x7f9f97);
    // Larger woods out there, because the far grid is too coarse for small ones.
    const groves = patches(23, 2100);
    for (const z of lines) {
      for (const x of lines) {
        position.push(x * SCALE, land(x, z) * SCALE, z * SCALE);
        const away = Math.max(-x, -z, x - size, z - size);
        // Single trees are too small to see far away, so the ground takes their color.
        const far = between(away, 600, 2600);
        tone.copy(SNOW).lerp(WOODS, forest(x, z) * 0.8 * (1 - far)).lerp(pines, far * between(groves(x, z), 0.25, 0.75) * 0.75);
        color.push(tone.r, tone.g, tone.b);
      }
    }
    const n = lines.length;
    const inside = (i: number) => i >= steps && i < steps + side - 1;
    const index: number[] = [];
    for (let row = 0; row < n - 1; row++) {
      for (let col = 0; col < n - 1; col++) {
        if (inside(row) && inside(col)) continue;
        const a = row * n + col;
        index.push(a, a + n, a + 1, a + n, a + n + 1, a + 1);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    this.smoothEdge(geometry, land);
    return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
  }

  /** Clears the trees from everything that has been built. */
  clearFor(resort: Resort): void {
    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const lines = [
      ...resort.slopes.map(s => ({ points: s.path as { x: number; z: number }[], width: s.width / 2 + 12 })),
      { points: resort.road, width: 24 },
      { points: resort.rail ?? [], width: 20 },
      ...resort.buildings.map(b => ({ points: [b.at], width: BUILDINGS[b.type].radius + 14 })),
      ...resort.lifts.map(l => {
        const count = Math.ceil(l.length / 20);
        const step = (i: number) => ({
          x: l.bottom.x + ((l.top.x - l.bottom.x) * i) / count,
          z: l.bottom.z + ((l.top.z - l.bottom.z) * i) / count,
        });
        return { points: Array.from({ length: count + 1 }, (_, i) => step(i)), width: 26 };
      }),
      { points: [resort.village], width: 150 },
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

  /** Lets grass and earth show where there is little snow. */
  showSnow(weather: Weather): void {
    if (Math.abs(weather.snow - this.snowShown) < 3) return;
    this.snowShown = weather.snow;
    const { heights } = this.terrain;
    const { array } = this.natural;
    for (let i = 0; i < heights.length; i++) {
      const bare = between(26 + this.windy[i] * 26 - weather.depthAt(heights[i]), 0, 22) * 0.85;
      const ground = this.windy[i] > 0.62 ? EARTH : GRASS;
      const k = i * 3;
      array[k] = this.deep[k] + (ground.r - this.deep[k]) * bare;
      array[k + 1] = this.deep[k + 1] + (ground.g - this.deep[k + 1]) * bare;
      array[k + 2] = this.deep[k + 2] + (ground.b - this.deep[k + 2]) * bare;
    }
    this.natural.needsUpdate = true;
  }

  showLines(on: boolean): void {
    this.lines.value = on ? 1 : 0;
  }

  showSteepness(on: boolean): void {
    this.ground.setAttribute('color', on ? this.steepness : this.natural);
  }
}
