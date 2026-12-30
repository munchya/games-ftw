import * as THREE from 'three';
import { seeded } from '../../../shared/random';
import { BUILDINGS } from '../data/buildings';
import type { Mountain } from '../data/mountains';
import type { Land } from '../sim/land';
import type { Resort } from '../sim/resort';
import { colorFor } from '../sim/slope';
import { distance, type Point, type Terrain } from '../sim/terrain';
import type { Weather } from '../sim/weather';
import { paintGround } from './paint';
import { clump, spruce, type Stem, Thicket, TRUNK } from './thicket';
import { TownView } from './town';
import { grained } from './grain';
import { COVERED } from './snow';
import { BELOW, dispose, FORBIDDEN, HEIGHT_COLORS, merged, painted, SCALE, SLOPE_COLORS } from './world';

const SNOW = new THREE.Color(0xfbfdff);
const SHADE = new THREE.Color(0xdce8f8);
const WOODS = new THREE.Color(0xd3e2e2);
/** Lets rock show through where the ground is too steep for snow. It lies in layers, with snow on their ledges. */
function rocky(surface: THREE.MeshStandardMaterial, natural: { value: number }, more = '0.0'): void {
  const before = surface.onBeforeCompile.bind(surface);
  surface.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.uniforms.natural = natural;
    shader.vertexShader = `varying float vSteep;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n vSteep = length(normal.xz) / max(normal.y, 0.05);');
    shader.fragmentShader = `uniform float natural;\nvarying float vSteep;\n${COVERED}\n${shader.fragmentShader}`.replace(
      '#include <alphamap_fragment>',
      `{
        // The map of heights is smoother than real mountains.
        float steep = vSteep * 1.2 + (${more}) * 0.5;
        if (steep > 0.45 && natural > 0.0) {
          vec2 at = vGrain.xz * 100.0;
          float up = vGrain.y * 100.0;
          float broad = texture2D(grainMap, at / 370.0).r - 0.5, middle = texture2D(grainMap, at / 74.0).g - 0.5, small = texture2D(grainMap, at / 13.0).r - 0.5;
          float bed = up + dot(at, vec2(0.13, 0.08)) + broad * 60.0 + middle * 14.0 + small * 2.0;
          float ledge = abs(fract(bed / 11.0) - 0.5) * 2.0, thin = fract(bed / 2.3 + small);
          bareRock = (1.0 - covered(steep + middle * 0.55 + small * 0.5 + (ledge - 0.5) * 0.3, clamp(up / 3000.0, 0.0, 1.0))) * natural;
          vec3 stone = mix(vec3(0.105, 0.10, 0.105), vec3(0.27, 0.255, 0.245), clamp(0.5 + broad * 0.9 + small * 0.7, 0.0, 1.0));
          stone *= 0.8 + 0.3 * thin + 0.25 * smoothstep(0.25, 0.8, ledge);
          // Cracks from top to bottom.
          float crack = abs(texture2D(grainMap, vec2(dot(at, vec2(0.8, -0.6)), up * 0.4) / 41.0).g - 0.5);
          stone *= 0.55 + 0.45 * smoothstep(0.0, 0.035, crack);
          diffuseColor.rgb = mix(diffuseColor.rgb, stone, bareRock);
          snowHeight += (ledge * 0.013 + thin * 0.003 + small * 0.012 + smoothstep(0.0, 0.05, crack) * 0.006) * bareRock * near.w;
        }
      }
      #include <alphamap_fragment>`,
    );
  };
}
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

/** A fir with drooping, uneven branches and snow on them. */
function fir(simple = false): THREE.BufferGeometry {
  const parts = [painted(new THREE.CylinderGeometry(0.012, 0.018, 0.08, 5, 1, true).translate(0, 0.03, 0), 0x5a4030)];
  const [dark, light, snow] = [new THREE.Color(0x1d4a39), new THREE.Color(0x4b8a63), new THREE.Color(0xf4f8fc)];
  const tone = new THREE.Color();
  const TIERS = [[0.122, 0.15, 0.045], [0.103, 0.14, 0.12], [0.082, 0.125, 0.19], [0.058, 0.11, 0.258], [0.034, 0.095, 0.325]];
  if (simple) {
    // From far away only the outline and the snow count.
    const cones = [[0.118, 0.2, 0.05], [0.09, 0.18, 0.16], [0.05, 0.15, 0.28]].map(([radius, height, y], tier) => {
      const cone = painted(new THREE.ConeGeometry(radius, height, 6, 1, true).rotateY(tier * 0.9).translate(0, y + height / 2, 0), 0xffffff);
      const { position, color } = cone.attributes;
      for (let i = 0; i < position.count; i++) {
        const top = position.getY(i) > y + height / 2;
        tone.copy(top ? snow : dark).lerp(light, top ? 0.55 : 0.35 + tier * 0.1);
        if (!top && Math.floor(i / 3) % 3 === tier % 3) tone.lerp(snow, 0.25);
        color.setXYZ(i, tone.r, tone.g, tone.b);
      }
      return cone;
    });
    return merged(...cones);
  }
  TIERS.forEach(([radius, height, y], tier) => {
    const cone = painted(new THREE.ConeGeometry(radius, height, 9, 2, true), 0xffffff);
    const { position, color } = cone.attributes;
    for (let i = 0; i < position.count; i++) {
      const [px, py, pz] = [position.getX(i), position.getY(i), position.getZ(i)];
      const down = 0.5 - py / height;
      const angle = Math.atan2(pz, px);
      // Every other branch reaches further and hangs lower.
      const branch = Math.round((angle / (Math.PI * 2)) * 9 + 9) % 9;
      const reach = 1 + down * (branch % 2 ? 0.13 : -0.13) + down * Math.sin(branch * 2.3 + tier * 1.7) * 0.08;
      position.setXYZ(i, px * reach, py + y + height / 2 - (branch % 2 ? 0.016 : 0) * down, pz * reach);
      const white = down < 0.75 && Math.sin(branch * 1.9 + tier * 2.6) + tier * 0.28 > (down < 0.25 ? -0.2 : 0.35);
      tone.copy(dark).lerp(light, down * 0.75 + tier * 0.06);
      if (white) tone.lerp(snow, 0.9);
      color.setXYZ(i, tone.r, tone.g, tone.b);
    }
    cone.computeVertexNormals();
    parts.push(cone.rotateY(tier * 0.9));
  });
  return merged(...parts);
}

const GRASS = new THREE.Color(0x9c9a6c);
const EARTH = new THREE.Color(0x8b7b5e);

/** A block of rock that broke off: flat faces, sharp edges, and wider than it is tall. */
function boulder(sort: number): THREE.BufferGeometry {
  const random = seeded(90 + sort);
  const shape = new THREE.IcosahedronGeometry(1, 4);
  const { position } = shape.attributes;
  // It broke along planes. Those that belong to the same layers lie parallel.
  const planes = Array.from({ length: 13 }, () => {
    const [a, up] = [random() * Math.PI * 2, random() * 1.9 - 0.75];
    return { n: new THREE.Vector3(Math.cos(a), up, Math.sin(a)).normalize(), d: 0.4 + random() * 0.32 };
  });
  const p = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    const cut = planes.reduce((least, { n, d }) => {
      const along = p.dot(n);
      return along > 0.01 ? Math.min(least, d / along) : least;
    }, 1);
    p.multiplyScalar(cut * 0.25);
    position.setXYZ(i, p.x * (1 + sort * 0.12), p.y * 0.72, p.z);
  }
  shape.computeVertexNormals();
  return painted(shape, 0x6f6a6c);
}

/** Boulders: rough stone, with snow on whatever faces the sky. */
const stony = grained(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }), { name: 'stony', look: 'thing', still: true, amount: 1.5, caps: 'stone' });
/** Trees, which turn white after snowfall and green when it thaws. */
const needles = grained(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), { name: 'needles', look: 'thing', still: true, amount: 2.1, caps: 'tree' });
/** Single branches, which can also be seen from below. */
const branches = grained(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }), { name: 'branches', look: 'thing', still: true, amount: 1.2, caps: 'tree' });

/** Meters along one square of forest, and units to its middle within which its trees are detailed. */
const SQUARE = 700;
const DETAILED = 13;

const CLEAR = 20;
const NEAR = 40;
const square = (x: number, z: number, side: number): number => Math.round(z / side) * 10_000 + Math.round(x / side);

interface Spot extends Point {
  size: number;
  turn: number;
}

export class MountainView {
  /** 1 shows a line every 20 m of height, and a bold one every 100 m. */
  private readonly lines = { value: 0 };
  /** 0 while colors help with planning. */
  private readonly plain = { value: 1 };
  /** 1 marks where nothing can be built. */
  private readonly warn = { value: 0 };
  private readonly paint: ReturnType<typeof paintGround>;
  private readonly town: TownView;
  /** The colors under deep snow, and how easily each spot loses its snow. */
  private readonly deep: Float32Array;
  private readonly windy: Float32Array;
  private snowShown = -1;
  readonly group = new THREE.Group();
  private readonly ground: THREE.BufferGeometry;
  private readonly natural: THREE.BufferAttribute;
  private readonly steepness: THREE.BufferAttribute;
  /** Colors for the height above the village, made when they are first needed. */
  private levels: { home: number; colors: THREE.BufferAttribute } | null = null;
  /** The forest in squares, so that only what is close by needs detailed trees, and nothing is drawn behind the camera. */
  private readonly woods: { mesh: THREE.InstancedMesh; spots: Spot[]; middle: THREE.Vector3 }[] = [];
  private readonly near = fir();
  private readonly far = fir(true);
  private readonly fine = spruce(11, 11);
  private readonly slim = spruce(6, 7);
  private readonly clump = clump();
  private readonly tiny = spruce(3, 4);
  private readonly thicket: Thicket;
  private readonly floor: THREE.Mesh;
  /** Trees that are drawn with every branch instead, while the player skis past them. */
  private hidden: { mesh: THREE.InstancedMesh; i: number }[] = [];
  private readonly rocks: { mesh: THREE.InstancedMesh; spots: Spot[] }[] = [];
  private readonly crags: Spot[] = [];
  /** Ground that has been cleared, in squares of `CLEAR` meters. */
  private taken = new Set<number>();
  /** How large trees and rocks are drawn. */
  private scale = 1;
  /** Trees and rocks by the square of `NEAR` meters they stand in, for running into them. */
  private readonly standing = new Map<number, { x: number; z: number; r: number }[]>();

  constructor(
    private readonly terrain: Terrain,
    mountain: Mountain,
    ground: Land,
  ) {
    const { side, cell, heights, size } = terrain;
    const woods = patches(11, 420);
    const detail = patches(12, 130);
    const land = surroundings(terrain);
    this.paint = paintGround(ground);
    this.town = new TownView(terrain, ground);
    /** 0 on open ground, 1 in thick forest. */
    const forest = (x: number, z: number): number => {
      if (terrain.inside({ x, z })) {
        const kind = ground.at({ x, z });
        return kind === 'forest' || kind === 'wild' ? 1 : kind === 'scrub' ? 0.12 : 0;
      }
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
      // Values that differ between mountains have to be uniforms: three.js reuses the compiled shader.
      Object.assign(shader.uniforms, { across: { value: size * SCALE }, lines: this.lines, warn: this.warn, paint: { value: this.paint.color }, mask: { value: this.paint.mask } });
      shader.vertexShader = `uniform float across;\nvarying float vUp;\nvarying vec2 vMap;\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\n vUp = position.y * 100.0;\n vMap = position.xz / across;`,
      );
      shader.fragmentShader = `uniform float lines;\nuniform float warn;\nuniform sampler2D paint;\nuniform sampler2D mask;\nvarying float vUp;\nvarying vec2 vMap;\n${shader.fragmentShader}`
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.28, onMap.b);')
        .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 onMap = texture2D(mask, vMap).rgb;
        diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(paint, vMap).rgb, onMap.r * mix(1.0, max(onMap.b, 0.22), lines) * (1.0 - smoothstep(0.86, 1.0, onMap.g) * (1.0 - onMap.b) * near.w * 0.75));
        float stripe = step(0.5, fract((vMap.x + vMap.y) * 110.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.69, 0.1, 0.45), warn * smoothstep(0.35, 0.6, onMap.g) * (0.16 + 0.3 * stripe));
        float fine = 1.0 - min(abs(fract(vUp / 20.0 - 0.5) - 0.5) / fwidth(vUp / 20.0), 1.0);
        float bold = 1.0 - min(abs(fract(vUp / 100.0 - 0.5) - 0.5) / fwidth(vUp / 100.0) / 1.8, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.2, 0.32), lines * max(fine * 0.3, bold * 0.75));`,
      );
    };
    // What is painted as rock is bare even where it is less steep. From close by its paint gives way to real stone.
    rocky(surface, this.plain, 'smoothstep(0.86, 1.0, texture2D(mask, vMap).g) * (1.0 - texture2D(mask, vMap).b)');
    // Lakes stay smoother than snow, and rock is rougher. The help colors stay clear.
    grained(surface, { name: 'ground', look: 'snow', where: '(1.0 - onMap.b * 0.55) * (1.0 - lines * 0.6)' });
    const floor = (this.floor = new THREE.Mesh(this.ground, surface));
    this.thicket = new Thicket(terrain, ground, branches, p => !this.taken.has(square(p.x, p.z, CLEAR)), this.fine, this.slim);
    floor.receiveShadow = true;
    floor.castShadow = true;

    this.group.add(floor, this.town.group, this.outland(land, forest), this.thicket.group);

    const random = seeded(5);
    const spots: Spot[] = [];
    const gap = 46;
    for (let z = gap; z < size - gap; z += gap) {
      for (let x = gap; x < size - gap; x += gap) {
        const spot = { x: x + (random() - 0.5) * gap, z: z + (random() - 0.5) * gap, size: 0.75 + random() * 0.6, turn: random() * 6 };
        const kind = ground.at(spot);
        if ((kind === 'rock' && random() < 0.75) || (kind === 'scree' && random() < 0.18)) this.crags.push({ ...spot, size: spot.size * (kind === 'rock' ? 1 : 0.45) });
        if (random() > forest(spot.x, spot.z) * 0.94) continue;
        if (!ground.houseNear(spot, 14) && !ground.roadNear(spot, 12) && !ground.streamNear(spot, 8)) spots.push(spot);
      }
    }
    // Bluish, yellowish, lighter and darker ones.
    const shade = new THREE.Color();
    const tinted = (mesh: THREE.InstancedMesh, count: number) => {
      for (let i = 0; i < count; i++) mesh.setColorAt(i, shade.setHSL(0.17 + random() * 0.4, 0.35 * random(), 0.72 + random() * 0.2).multiplyScalar(1.25));
    };
    const squares = new Map<string, Spot[]>();
    for (const spot of spots) {
      const key = `${Math.floor(spot.x / SQUARE)},${Math.floor(spot.z / SQUARE)}`;
      const square = squares.get(key);
      if (square) square.push(spot);
      else squares.set(key, [spot]);
    }
    for (const square of squares.values()) {
      const mesh = new THREE.InstancedMesh(this.far, needles, square.length);
      tinted(mesh, square.length);
      mesh.castShadow = true;
      const [x, z] = [square.reduce((sum, s) => sum + s.x, 0) / square.length, square.reduce((sum, s) => sum + s.z, 0) / square.length];
      this.woods.push({ mesh, spots: square, middle: new THREE.Vector3(x, terrain.height(x, z), z).multiplyScalar(SCALE) });
      this.group.add(mesh);
    }

    // Four shapes, so that no two neighbors look the same.
    const sorts: Spot[][] = [[], [], [], []];
    this.crags.forEach((spot, i) => sorts[i % 4].push(spot));
    sorts.forEach((spots, i) => {
      const mesh = new THREE.InstancedMesh(boulder(i), stony, Math.max(1, spots.length));
      mesh.count = spots.length;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.rocks.push({ mesh, spots });
    });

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
    const others = new THREE.InstancedMesh(this.far, needles, outside.length);
    outside.forEach((matrix, i) => others.setMatrixAt(i, matrix));
    tinted(others, outside.length);
    others.frustumCulled = false;
    this.group.add(...this.rocks.map(r => r.mesh), others);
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
    const surface = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    rocky(surface, this.plain);
    return new THREE.Mesh(geometry, grained(surface, { name: 'outland', look: 'snow' }));
  }

  /** Clears the trees from everything that has been built. */
  clearFor(resort: Resort, meeting: { x: number; z: number }[] = [], town: { x: number; z: number }[] = [], event: { x: number; z: number }[] = []): void {
    this.town.sync(resort);
    const lines = [
      ...resort.slopes.map(s => ({ points: s.path as { x: number; z: number }[], width: s.width / 2 + 12 })),
      // Glades, where groups ski between the trees.
      ...resort.powder.map(l => ({ points: l.path as { x: number; z: number }[], width: 17 })),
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
      { points: [resort.village], width: 75 },
      { points: meeting, width: 32 },
      { points: town, width: 22 },
      { points: event, width: 30 },
    ];
    // Marks the ground near each line, so thousands of trees need only one lookup each.
    const cell = CLEAR;
    const taken = (this.taken = new Set<number>());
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
    this.plantAll();
  }

  /** Puts every tree and rock where nothing was built. */
  private plantAll(): void {
    this.hidden = [];
    this.thicket.replant();
    const { taken, scale } = this;
    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const plant = (mesh: THREE.InstancedMesh, spots: Spot[], sink: number) => {
      spots.forEach(({ x, z, size, turn: angle }, i) => {
      const cleared = taken.has(square(x, z, CLEAR));
      turn.setFromAxisAngle(up, angle);
      const s = cleared ? 0 : size * scale;
      matrix.compose(
        new THREE.Vector3(x * SCALE, (this.terrain.height(x, z) - sink * scale) * SCALE, z * SCALE),
        turn,
        new THREE.Vector3(s, s, s),
      );
        mesh.setMatrixAt(i, matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    };
    for (const { mesh, spots } of this.woods) {
      plant(mesh, spots, 3);
      mesh.computeBoundingSphere();
    }
    for (const { mesh, spots } of this.rocks) plant(mesh, spots, 2.5);
  }

  /** Trees and rocks at another size, which is closer to life for someone standing next to them. */
  resize(scale: number): void {
    if (scale === this.scale) return;
    this.scale = scale;
    // The mountain itself would hide small shadows behind its own coarse ones.
    this.floor.castShadow = scale === 1;
    // Everything close enough for a shadow belongs to the thicket.
    for (const { mesh } of this.woods) mesh.castShadow = scale === 1;
    this.thicket.show(scale !== 1);
    this.plantAll();
  }

  /** Plants the forest around someone skiing. */
  surround(at: Point): void {
    this.thicket.update(at, (p, reach) => this.closeBy(p, reach));
  }

  /** The large trees around a spot, which are taken out of the forest for as long as they are close. */
  private closeBy(p: Point, reach: number): Stem[] {
    const matrix = new THREE.Matrix4();
    const changed = new Set<THREE.InstancedMesh>();
    const resize = (mesh: THREE.InstancedMesh, i: number, s: number, spot: Spot) => {
      mesh.setMatrixAt(i, matrix.makeRotationY(spot.turn).scale(new THREE.Vector3(s, s, s)).setPosition(spot.x * SCALE, (this.terrain.height(spot.x, spot.z) - 3 * this.scale) * SCALE, spot.z * SCALE));
      changed.add(mesh);
    };
    const spotsOf = new Map(this.woods.map(w => [w.mesh, w.spots]));
    for (const { mesh, i } of this.hidden) {
      const spot = spotsOf.get(mesh)![i];
      resize(mesh, i, spot.size * this.scale, spot);
    }
    this.hidden = [];
    const found: Stem[] = [];
    for (const { mesh, spots, middle } of this.woods) {
      if (Math.hypot(middle.x / SCALE - p.x, middle.z / SCALE - p.z) > SQUARE + reach) continue;
      spots.forEach((spot, i) => {
        if (Math.hypot(spot.x - p.x, spot.z - p.z) > reach || this.taken.has(square(spot.x, spot.z, CLEAR))) return;
        found.push({ x: spot.x, z: spot.z, size: spot.size * this.scale, turn: spot.turn });
        this.hidden.push({ mesh, i });
        resize(mesh, i, 0, spot);
      });
    }
    for (const mesh of changed) mesh.instanceMatrix.needsUpdate = true;
    return found;
  }

  /** A tree or rock someone would run into at a spot. */
  obstacle(p: Point & { y?: number }): { x: number; z: number; r: number } | null {
    if (p.y !== undefined && p.y > this.terrain.height(p.x, p.z) + 9) return null;
    const { standing, taken, scale } = this;
    if (standing.size === 0) {
      const add = ({ x, z }: Spot, r: number) => {
        const key = square(x, z, NEAR);
        const list = standing.get(key);
        if (list) list.push({ x, z, r });
        else standing.set(key, [{ x, z, r }]);
      };
      // Only the trunk stops someone; branches give way.
      for (const { spots } of this.woods) for (const spot of spots) add(spot, TRUNK);
      for (const spot of this.crags) add(spot, 11 * spot.size * scale);
    }
    for (const dz of [-NEAR, 0, NEAR]) {
      for (const dx of [-NEAR, 0, NEAR]) {
        const hit = standing.get(square(p.x + dx, p.z + dz, NEAR))?.find(o => distance(o, p) < o.r && !taken.has(square(o.x, o.z, CLEAR)));
        if (hit) return { ...hit, r: hit.r + 0.2 };
      }
    }
    return this.thicket.hit(p);
  }

  /** The real houses. */
  get houses(): THREE.Group {
    return this.town.group;
  }

  /** Smoke over the old houses. */
  live(time: number, middle: THREE.Vector3, far: number, wind: number): void {
    this.town.update(time, middle, far, wind);
  }

  /** Detailed trees only where they can be seen as such. */
  showDetail(camera: THREE.Vector3): void {
    if (this.scale !== 1) {
      for (const { mesh, middle } of this.woods) mesh.geometry = camera.distanceTo(middle) < DETAILED * 0.65 ? this.clump : this.tiny;
      return;
    }
    for (const { mesh, middle } of this.woods) mesh.geometry = camera.distanceTo(middle) < DETAILED ? this.near : this.far;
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

  /** Stripes over lakes, cliffs and wildlife areas. */
  showBlocked(on: boolean): void {
    this.warn.value = on ? 1 : 0;
  }

  dispose(): void {
    this.town.dispose();
    this.paint.color.dispose();
    this.paint.mask.dispose();
    dispose(this.group);
    this.thicket.dispose();
    for (const shape of [this.near, this.far, this.fine, this.slim, this.clump, this.tiny]) shape.dispose();
  }

  showLines(on: boolean): void {
    this.lines.value = on ? 1 : 0;
  }

  /** Colors that help while planning: how steep the ground is, or how high above the village at `home` meters. */
  showColors(help: 'steep' | 'height' | null, home: number): void {
    this.plain.value = help ? 0 : 1;
    this.ground.setAttribute('color', help === 'steep' ? this.steepness : help === 'height' ? this.heightColors(home) : this.natural);
  }

  private heightColors(home: number): THREE.BufferAttribute {
    if (this.levels?.home === home) return this.levels.colors;
    const { heights } = this.terrain;
    const top = heights.reduce((most, h) => Math.max(most, h), home + 1);
    const colors = new Float32Array(heights.length * 3);
    const [tone, next] = [new THREE.Color(), new THREE.Color()];
    heights.forEach((h, i) => {
      const at = h < home ? Math.max(-1, (h - home) / BELOW) : (h - home) / (top - home);
      const k = Math.max(1, HEIGHT_COLORS.findIndex(c => c.at >= at));
      const [a, b] = [HEIGHT_COLORS[k - 1], HEIGHT_COLORS[k]];
      tone.set(a.color).lerp(next.set(b.color), (at - a.at) / (b.at - a.at));
      colors.set([tone.r, tone.g, tone.b], i * 3);
    });
    this.levels = { home, colors: new THREE.BufferAttribute(colors, 3) };
    return this.levels.colors;
  }
}
