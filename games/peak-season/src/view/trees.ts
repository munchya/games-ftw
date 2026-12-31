import * as THREE from 'three';
import { seeded } from '../../../shared/random';
import type { MountainId } from '../data/mountains';
import { grained, near } from './grain';

export type Tree = 'spruce' | 'pine' | 'larch' | 'birch';
/** For someone next to it, for the rest of the forest around them, and for looking down from far away. */
type Detail = 'near' | 'middle' | 'map';

/** What grows where, and how much of the forest it makes. */
export const FORESTS: Record<MountainId, { kind: Tree; part: number }[]> = {
  kopaonik: [{ kind: 'spruce', part: 0.78 }, { kind: 'pine', part: 0.22 }],
  stmoritz: [{ kind: 'spruce', part: 0.6 }, { kind: 'larch', part: 0.4 }],
  arosa: [{ kind: 'spruce', part: 0.72 }, { kind: 'larch', part: 0.28 }],
  niseko: [{ kind: 'spruce', part: 0.5 }, { kind: 'birch', part: 0.5 }],
};

/** Pixels along the picture of the branches, which has four parts. */
const SIDE = 2048;
const PART: Record<Tree, number> = { spruce: 0, pine: 1, larch: 2, birch: 3 };

const BARK: Record<Tree, number> = { spruce: 0x4a392d, pine: 0x7a4c33, larch: 0x5b4636, birch: 0xd5d0c6 };
/** The color of needles or twigs, deep inside and at the tips. */
const LEAF: Record<Tree, [number, number]> = { spruce: [0x1a3023, 0x4b6748], pine: [0x2a4a30, 0x64854f], larch: [0x5f4a35, 0x93754e], birch: [0x7a6c62, 0xa99c92] };

/** Collects triangles with everything the shader needs. */
class Builder {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly color: number[] = [];
  private readonly uv: number[] = [];

  /** `flat` is how much each branch is lit by itself. */
  constructor(private readonly flat = 0.35) {}

  private corner(p: THREE.Vector3, face: THREE.Vector3, c: THREE.Color, u: number, v: number): void {
    this.position.push(p.x, p.y, p.z);
    // Rounded light, as if the whole tree was one soft cone. Single needles would only sparkle.
    const n = new THREE.Vector3(p.x, 0, p.z).normalize().multiplyScalar(0.8).add(new THREE.Vector3(0, 0.55, 0)).addScaledVector(face, this.flat).normalize();
    this.normal.push(n.x, n.y, n.z);
    this.color.push(c.r, c.g, c.b);
    this.uv.push(u, v);
  }

  triangle(points: THREE.Vector3[], colors: THREE.Color[], uvs: [number, number][]): void {
    const [a, b, c] = points;
    const face = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize();
    if (face.y < 0) face.negate();
    points.forEach((p, i) => this.corner(p, face, colors[i], uvs[i][0], uvs[i][1]));
  }

  /** A tapering piece of wood, or a dark inside. */
  tube(from: THREE.Vector3, to: THREE.Vector3, r0: number, r1: number, sides: number, color: number | THREE.Color): void {
    const along = to.clone().sub(from).normalize();
    const side = new THREE.Vector3(1, 0, 0).cross(along).lengthSq() < 0.01 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
    const [u, v] = [side.clone().cross(along).normalize(), new THREE.Vector3()];
    v.crossVectors(along, u);
    const c = new THREE.Color(color);
    const at = (base: THREE.Vector3, r: number, i: number) => base.clone().addScaledVector(u, Math.cos((i / sides) * Math.PI * 2) * r).addScaledVector(v, Math.sin((i / sides) * Math.PI * 2) * r);
    for (let i = 0; i < sides; i++) {
      const [a, b, d, e] = [at(from, r0, i), at(from, r0, i + 1), at(to, r1, i), at(to, r1, i + 1)];
      const wood: [number, number] = [0, 0];
      this.triangle([a, b, d], [c, c, c], [wood, wood, wood]);
      if (r1 > 0) this.triangle([b, e, d], [c, c, c], [wood, wood, wood]);
    }
  }

  /** A branch as a picture on a strip that hangs down in `steps` pieces. `fold` lets both halves hang from the middle. */
  branch(kind: Tree, at: THREE.Vector3, angle: number, long: number, wide: number, line: (s: number) => number, { steps = 2, fold = 0, spin = 0, dim = 1 } = {}): void {
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const cell = PART[kind];
    const [left, top] = [(cell & 1) * 0.5, (cell >> 1) * 0.5];
    const [deep, tip] = LEAF[kind].map(c => new THREE.Color(c));
    const rows = Array.from({ length: steps + 1 }, (_, i) => {
      const s = i / steps;
      const c = deep.clone().lerp(tip, 0.12 + s * 0.88).multiplyScalar(dim);
      const middle = new THREE.Vector3(at.x + cos * long * s, at.y + line(s) * long, at.z + sin * long * s);
      const edge = (side: number) => middle.clone().add(new THREE.Vector3(-sin * side * wide * 0.5 * Math.cos(spin), -Math.abs(side) * fold * wide + side * wide * 0.5 * Math.sin(spin), cos * side * wide * 0.5 * Math.cos(spin)));
      const uv = (v: number): [number, number] => [left + (0.004 + s * 0.992) * 0.5, top + v * 0.5];
      return { c, middle, a: edge(-1), b: edge(1), uv };
    });
    for (let i = 0; i < steps; i++) {
      const [p, q] = [rows[i], rows[i + 1]];
      const strip = (from: 'a' | 'middle', to: 'middle' | 'b', v0: number, v1: number) => {
        this.triangle([p[from], q[from], p[to]], [p.c, q.c, p.c], [p.uv(v0), q.uv(v0), p.uv(v1)]);
        this.triangle([p[to], q[from], q[to]], [p.c, q.c, q.c], [p.uv(v1), q.uv(v0), q.uv(v1)]);
      };
      if (fold) {
        strip('a', 'middle', 0.01, 0.5);
        strip('middle', 'b', 0.5, 0.99);
      } else strip('a', 'b', 0.01, 0.99);
    }
  }

  build(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    for (const [name, values, size] of [['position', this.position, 3], ['normal', this.normal, 3], ['color', this.color, 3], ['uv', this.uv, 2]] as const) geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, size));
    return geometry;
  }
}

const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

/** A slim spruce with layers of drooping branches. With fewer of them, each one is larger. */
export function spruce(tiers: number, branches: number, shape = 0): THREE.BufferGeometry {
  const random = seeded(200 + shape * 7);
  const fine = tiers >= 12;
  const tree = new Builder(fine ? 0.9 : 0.35);
  tree.tube(v(0, -0.02, 0), v(0, 0.36, 0), 0.0085, 0.0015, fine ? 6 : 3, BARK.spruce);
  // Slim, usual, or with a broad skirt.
  const [girth, belly] = [[0.094, 0.85], [0.08, 0.7], [0.108, 1.05]][shape];
  const reach = (f: number) => girth * (1 - f) ** belly + 0.007;
  // Dark between the branches, so that nobody looks through the tree.
  const inside = new THREE.Color(LEAF.spruce[0]).multiplyScalar(0.75);
  tree.tube(v(0, 0.05, 0), v(0, 0.29, 0), girth * (fine ? 0.2 : 0.36), 0, fine ? 7 : 4, inside);
  for (let tier = 0; tier < tiers; tier++) {
    const f = tier / tiers;
    const count = Math.max(3, Math.round(branches * (1 - f * 0.4)));
    for (let i = 0; i < count; i++) {
      const own = random();
      const angle = tier * 2.4 + ((i + (own - 0.5) * 0.5) / count) * Math.PI * 2;
      const long = reach(f) * (0.8 + random() * 0.4);
      const y = 0.036 + f * 0.352 + (random() - 0.5) * (0.25 / tiers);
      // Old branches hang, young ones at the top reach for the light.
      const [rise, sag] = [0.05 + f * 0.75, 0.75 - f * 0.45];
      const wide = Math.max(long * (fine ? 0.82 : 1.25), ((Math.PI * 2 * reach(f)) / count) * (fine ? 0.9 : 1.15));
      tree.branch('spruce', v(0, y, 0), angle, long, wide, s => rise * s - sag * s * s, { steps: fine ? 3 : tiers > 5 ? 2 : 1, fold: fine ? 0.12 : 0, spin: (i % 2 ? 1 : -1) * (fine ? own * 0.6 : 0.35 + own * 0.5), dim: 0.7 + own * 0.6 });
    }
  }
  tree.branch('spruce', v(0, 0.37, 0), shape, 0.018, 0.02, s => s * 2.6, { steps: 1 });
  return tree.build();
}

/** Bare below, with an uneven crown of tufts. */
function pine(detail: Detail, shape: number): THREE.BufferGeometry {
  const random = seeded(300 + shape * 7);
  const tree = new Builder();
  const lean = v((random() - 0.5) * 0.03, 0.37, (random() - 0.5) * 0.03);
  const [sides, count] = { near: [7, 110], middle: [4, 46], map: [3, 20] }[detail];
  const knee = v(lean.x * 0.3, 0.17, lean.z * 0.3);
  tree.tube(v(0, -0.02, 0), knee, 0.0105, 0.008, sides, 0x54402f);
  tree.tube(knee, lean, 0.008, 0.002, sides, BARK.pine);
  for (let i = 0; i < count; i++) {
    const f = (i + 0.5) / count;
    const crown = Math.sin(Math.min(1, 0.22 + f * 0.95) * Math.PI) ** 0.7;
    const angle = i * 2.4 + random();
    const y = 0.15 + f * 0.225;
    const long = (0.03 + 0.06 * crown) * (0.65 + random() * 0.6);
    const up = 0.1 + f * 0.7 + random() * 0.25;
    if (detail === 'near' && i % 4 === 0) tree.tube(v(lean.x * f, y, lean.z * f), v(lean.x * f + Math.cos(angle) * long * 0.6, y + up * long * 0.6, lean.z * f + Math.sin(angle) * long * 0.6), 0.002, 0.0008, 3, BARK.pine);
    tree.branch('pine', v(lean.x * f, y, lean.z * f), angle, long, long * (detail === 'near' ? 0.95 : 1.35), s => up * s - 0.25 * s * s, { steps: detail === 'map' ? 1 : 2, fold: detail === 'near' ? 0.12 : 0, spin: (random() - 0.5) * 0.9, dim: 0.75 + f * 0.4 });
  }
  return tree.build();
}

/** Golden twigs on level branches: the only conifer that loses its needles. */
function larch(detail: Detail, shape: number): THREE.BufferGeometry {
  const random = seeded(400 + shape * 7);
  const tree = new Builder();
  const [sides, count] = { near: [7, 170], middle: [4, 62], map: [3, 24] }[detail];
  tree.tube(v(0, -0.02, 0), v(0, 0.4, 0), 0.0095, 0.001, sides, BARK.larch);
  for (let i = 0; i < count; i++) {
    const f = (i / count) ** 1.1;
    const long = ([0.092, 0.08, 0.1][shape] * (1 - f) ** 0.75 + 0.01) * (0.65 + random() * 0.5);
    tree.branch('larch', v(0, 0.065 + f * 0.325, 0), i * 2.4 + random() * 0.5, long, long * (detail === 'near' ? 0.75 : 1.2), s => (0.12 + f * 0.7) * s - 0.3 * s * s, { spin: (random() - 0.5) * 0.7, steps: detail === 'map' ? 1 : 2, fold: detail === 'near' ? 0.1 : 0, dim: 0.8 + random() * 0.4 });
  }
  return tree.build();
}

/** Two or three white trunks with a haze of thin twigs. */
function birch(detail: Detail, shape: number): THREE.BufferGeometry {
  const random = seeded(500 + shape * 7);
  const tree = new Builder();
  const trunks = detail === 'map' ? 1 : [2, 1, 3][shape];
  const [sides, count] = { near: [7, 120], middle: [4, 48], map: [3, 20] }[detail];
  const limbs = Array.from({ length: trunks }, (_, i) => {
    const a = shape + (i / trunks) * Math.PI * 2;
    const out = trunks === 1 ? 0.008 : 0.028;
    return { knee: v(Math.cos(a) * out * 0.5, 0.17, Math.sin(a) * out * 0.5), top: v(Math.cos(a) * out * 1.6, 0.375 - i * 0.03, Math.sin(a) * out * 1.6) };
  });
  for (const { knee, top } of limbs) {
    tree.tube(v(0, -0.02, 0), knee, 0.009, 0.0062, sides, BARK.birch);
    tree.tube(knee, top, 0.0062, 0.0012, sides, 0xb8aea3);
  }
  for (let i = 0; i < count; i++) {
    const f = (i + 0.5) / count;
    const { knee, top } = limbs[i % trunks];
    const at = knee.clone().lerp(top, f * 0.95);
    if (f < 0.12) at.y -= random() * 0.04;
    const long = (0.05 + 0.055 * Math.sin((0.15 + f * 0.75) * Math.PI)) * (0.75 + random() * 0.45);
    tree.branch('birch', at, i * 2.4 + random(), long * 0.8, long * 0.95, s => (0.95 + f * 0.5) * s - 0.35 * s * s, { spin: (random() - 0.5) * 1.6, steps: detail === 'near' ? 3 : detail === 'middle' ? 2 : 1, fold: detail === 'near' ? 0.05 : 0, dim: 0.8 + random() * 0.4 });
  }
  return tree.build();
}

/** A tree of about 0.4 units, in one of three shapes. */
export function fir(kind: Tree, detail: Detail, shape = 0): THREE.BufferGeometry {
  if (kind === 'pine') return pine(detail, shape);
  if (kind === 'larch') return larch(detail, shape);
  if (kind === 'birch') return birch(detail, shape);
  return detail === 'near' ? spruce(23, 10, shape) : detail === 'middle' ? spruce(9, 11, shape) : spruce(5, 8, shape);
}

/** A grove for whole woods far away, with `many` trees within 14 m of its middle. `tiers` rows of branches each make a ragged skirt; with only one it is a plain cone. */
export function grove(kind: Tree, many: number, tiers: number): THREE.BufferGeometry {
  const random = seeded(700 + many);
  const tree = new Builder();
  const [deep, tip] = LEAF[kind].map(c => new THREE.Color(c));
  const snow = new THREE.Color(0xe4ecf5);
  const slim = kind === 'larch' || kind === 'birch' ? 0.8 : 1;
  const wood: [number, number] = [0, 0];
  const sides = tiers > 1 ? 7 : 4;
  for (let i = 0; i < many; i++) {
    const [a, out] = [i * 2.4 + random(), many > 1 ? 0.03 + Math.sqrt((i + 0.3) / many) * 0.115 : 0];
    const [x, z, size, own] = [Math.cos(a) * out, Math.sin(a) * out, 0.34 + random() * 0.2, random()];
    const at = (y: number, r: number, turn: number) => v(x + Math.cos(turn) * r * size * slim, y * size, z + Math.sin(turn) * r * size * slim);
    for (let tier = 0; tier < tiers; tier++) {
      const f = tier / tiers;
      const [low, high] = [0.03 + f * 0.36, tiers > 1 ? Math.min(0.41, 0.03 + f * 0.36 + 0.5 / tiers) : 0.41];
      const wide = 0.1 * (1 - f) ** 0.8 + 0.008;
      for (let k = 0; k < sides; k++) {
        // Every other tip hangs lower and reaches farther, so the outline is as ragged as real branches.
        const tipAt = (n: number) => at(low - (n % 2 ? 0.02 : 0), wide * (n % 2 ? 1.12 : 0.74), ((n % sides) / sides) * Math.PI * 2 + tier * 1.3 + own * 6);
        const needles = deep.clone().lerp(tip, 0.25 + random() * 0.45);
        // Snow lies out on the branches; close to the trunk it is dark.
        const [p, q] = [0, 1].map(() => needles.clone().lerp(snow, tiers > 1 ? random() * 0.5 : 0.2));
        tree.triangle([at(high, 0, 0), tipAt(k + 1), tipAt(k)], [deep.clone().multiplyScalar(0.8), p, q], [wood, wood, wood]);
      }
    }
  }
  return tree.build();
}
/** x: a clock in seconds, y: how strong the wind is, 0 to 1. */
export const breeze = { value: new THREE.Vector2(0, 0.2) };

/**
 * One branch of each kind, growing from left to right, photographed by tools/make-branches.mjs. Red: how light it is.
 * Green: where snow lies on it. Blue: how much of it is wood. Alpha: where there is anything at all.
 */
const picture = new THREE.Texture();
picture.magFilter = THREE.LinearFilter;
picture.minFilter = THREE.LinearMipmapLinearFilter;
picture.anisotropy = 4;
picture.flipY = false;
// Or what is next to a needle would darken it.
picture.premultiplyAlpha = true;
export async function loadBranches(): Promise<void> {
  const image = new Image();
  image.src = new URL('./branches.webp', import.meta.url).href;
  await image.decode();
  picture.image = image;
  picture.needsUpdate = true;
}

/** Branches with gaps between them, snow lying on top, and a little movement in the wind. */
export function foliage(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide, map: picture, alphaTest: 0.42 });
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { breeze, near });
    shader.vertexShader = `uniform vec2 breeze;\nuniform vec4 near;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      if (near.w > 0.0) {
        float own = 0.0;
        #ifdef USE_INSTANCING
          own = instanceMatrix[3].x * 41.0 + instanceMatrix[3].z * 23.0;
        #endif
        // The whole tree leans, and its branches rock.
        float out_ = length(position.xz);
        float gust = 0.35 + 0.65 * sin(breeze.x * 0.43 + own * 0.11);
        transformed.x += (sin(breeze.x * 1.1 + own) * 0.5 + 0.6 * gust) * position.y * position.y * 0.055 * breeze.y;
        transformed.y += sin(breeze.x * 2.3 + own + position.x * 40.0 + position.z * 31.0) * out_ * 0.035 * breeze.y;
      }`,
    );
    shader.fragmentShader = `float laden = 0.0;\nfloat lump = 1.0;\n${shader.fragmentShader}`
      .replace(
        '#include <map_fragment>',
        `vec4 leaf = texture2D(map, vMapUv);
        leaf.rgb /= max(leaf.a, 0.02);
        // Far away gaps and needles melt into one. Without this the trees would get thinner.
        float level = 0.5 * log2(max(dot(dFdx(vMapUv), dFdx(vMapUv)), dot(dFdy(vMapUv), dFdy(vMapUv))) * ${(SIDE * SIDE).toFixed(1)} + 1e-6);
        diffuseColor.a = leaf.a * (1.0 + max(level, 0.0) * 0.32);`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        bool wood = vMapUv.x + vMapUv.y < 0.0001;
        if (wood) diffuseColor.a = 1.0;
        else {
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.13, 0.085), leaf.b * 0.75) * (0.16 + leaf.r * 2.4);
          laden = smoothstep(0.15, 0.65, leaf.g);
          lump = 0.62 + leaf.r * 0.5;
          // Someone skiing sees it lie on top of the branches only, see grain.ts.
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.935, 0.98) * lump, (1.0 - cap.z) * laden * mix(0.88, 0.45, smoothstep(0.0, 0.25, vGrain.y - cameraPosition.y)));
        }`,
      )
      // Both sides of a branch are lit like the tree as a whole.
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);');
  };
  return grained(material, { name: 'foliage', look: 'thing', still: true, amount: 0.5, caps: 'tree' });
}

/** Units around the camera in which every tree is planted by itself, so that whole groves are left out. */
export const OWN = { from: 2.35, to: 2.55 };
/** What groves are made of: nothing one could look through, which makes thousands of them cheap. */
export function thickWoods(): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { near });
    shader.vertexShader = `uniform vec4 near;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      transformed *= smoothstep(${OWN.from.toFixed(2)}, ${OWN.to.toFixed(2)}, distance(instanceMatrix[3].xz, near.xz));`,
    );
    // Both sides are lit like the tree as a whole.
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);');
  };
  return grained(material, { name: 'grove', look: 'thing', still: true, amount: 0.5, caps: 'tree' });
}
