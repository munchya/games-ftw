import * as THREE from 'three';
import { seeded } from '../../../shared/random';
import { SLOPE_WIDTH, type SlopeColor } from '../data/slopes';
import type { Resort, SlopeState } from '../sim/resort';
import { along, type PathPoint } from '../sim/slope';
import type { Point, Terrain } from '../sim/terrain';
import { grained } from './grain';
import { onGround, strip } from './strips';
import { box, dispose, FORBIDDEN, merged, painted, SCALE, SLOPE_COLORS, toy } from './world';


/** A texture that repeats downhill and is mirrored across. `draw` is called for a tile and its neighbors above and below. */
function tile(background: string | null, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 1024;
  const c = canvas.getContext('2d')!;
  if (background) {
    c.fillStyle = background;
    c.fillRect(0, 0, 512, 1024);
  }
  for (const y of [-1024, 0, 1024]) {
    c.setTransform(1, 0, 0, 1, 0, y);
    draw(c);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.MirroredRepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Corduroy: the fine ribs a groomer leaves behind. */
const corduroy = () =>
  tile('#f4f9ff', c => {
    for (let x = 0; x < 512; x += 8) {
      c.fillStyle = '#b9cfec';
      c.fillRect(x, 0, 3, 1024);
    }
    // Where one pass of the groomer meets the next.
    c.fillStyle = '#93b2dc';
    for (const x of [128, 256, 384]) c.fillRect(x - 2, 0, 5, 1024);
  });

/** The curved tracks of many skiers. */
const tracked = () =>
  tile('#eceff4ee', c => {
    for (let i = 0; i < 34; i++) {
      const middle = 40 + ((i * 173) % 432);
      const wide = 14 + ((i * 37) % 50);
      const turns = 1 + (i % 4);
      for (const side of [-3, 3]) {
        c.strokeStyle = i % 3 ? '#8a9cb866' : '#ffffffcc';
        c.lineWidth = 2.4;
        c.beginPath();
        for (let y = 0; y <= 1024; y += 8) {
          const x = middle + side + Math.sin((y / 1024) * Math.PI * 2 * turns + i) * wide;
          if (y === 0) c.moveTo(x, y);
          else c.lineTo(x, y);
        }
        c.stroke();
      }
    }
  });

/** Rows of bumps with scraped, icy hollows between them. */
const bumps = () => {
  const random = seeded(8);
  const spots = Array.from({ length: 17 * 9 }, (_, i) => {
    const [row, col] = [Math.floor(i / 9), i % 9];
    return { x: (col + (row % 2) / 2) * 60 + (random() - 0.5) * 22, y: row * 60 + (random() - 0.5) * 18, r: 24 + random() * 13 };
  });
  return tile('#a9b4c4', c => {
    for (const { x, y, r } of spots) {
      const shade = c.createRadialGradient(x, y - r * 0.35, r * 0.1, x, y, r);
      shade.addColorStop(0, '#ffffff');
      shade.addColorStop(0.55, '#e6ebf2');
      shade.addColorStop(1, '#a9b4c400');
      c.fillStyle = shade;
      c.fillRect(x - r, y - r, r * 2, r * 2);
      c.fillStyle = '#6f7f9966';
      c.beginPath();
      c.ellipse(x, y + r * 0.85, r * 0.7, r * 0.22, 0, 0, Math.PI * 2);
      c.fill();
    }
  });
};

const SLOPE = { name: 'slope', look: 'snow', patch: 0.75 } as const;
const bold = new THREE.MeshStandardMaterial({ ...onGround, roughness: 0.85 });
const flat = (offset: number) => () => offset;

/** The bright version used while drawing, with each part in its own color. */
export function slopePreview(terrain: Terrain, path: PathPoint[], colorAt: (i: number) => SlopeColor | null, width = SLOPE_WIDTH): THREE.Group {
  const HALF = width / 2;
  const group = new THREE.Group();
  // Stretches of one color each, overlapping by a point so there are no gaps.
  let start = 0;
  for (let i = 1; i <= path.length; i++) {
    if (i < path.length && colorAt(i) === colorAt(start)) continue;
    const part = path.slice(start, Math.min(path.length, i + 1));
    if (part.length > 1) {
      const name = colorAt(start);
      const edge = new THREE.Color(name ? SLOPE_COLORS[name] : FORBIDDEN);
      const middle = new THREE.Color(0xffffff).lerp(edge, 0.3);
      const rails = [-HALF, -HALF + 5, -HALF + 5.01, HALF - 5.01, HALF - 5, HALF].map((offset, k) => ({
        offset: flat(offset),
        color: k < 2 || k > 3 ? edge : middle,
        opacity: 0.95,
      }));
      const from = part[0].at;
      group.add(new THREE.Mesh(strip(terrain, part.map(p => ({ ...p, at: p.at - from })), { rails, above: 2 }), bold));
    }
    start = i;
  }
  return group;
}

/** A line on the ground around a spot. */
export function ringOnGround(terrain: Terrain, center: Point, radius: number, hex: number): THREE.LineLoop {
  const points = Array.from({ length: 72 }, (_, i) => {
    const [x, z] = [center.x + Math.cos((i / 36) * Math.PI) * radius, center.z + Math.sin((i / 36) * Math.PI) * radius];
    return new THREE.Vector3(x * SCALE, (terrain.height(x, z) + 5) * SCALE, z * SCALE);
  });
  return new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color: hex, depthTest: false }));
}

/** The border of the village, as a band on the ground. */
export function borderOnGround(terrain: Terrain, pieces: [Point, Point][], hex: number): THREE.Mesh {
  const HALF = 3.5;
  const position: number[] = [];
  const { r, g, b } = new THREE.Color(hex);
  const color: number[] = [];
  for (const [from, to] of pieces) {
    const run = Math.hypot(to.x - from.x, to.z - from.z) || 1;
    // A bit longer than the piece, so there are no gaps at the bends.
    const [fx, fz] = [((to.x - from.x) / run) * HALF, ((to.z - from.z) / run) * HALF];
    const corner = (p: Point, along: number, side: number) => {
      const [x, z] = [p.x + fx * along * 0.5 - fz * side, p.z + fz * along * 0.5 + fx * side];
      return [x * SCALE, (terrain.height(x, z) + 3) * SCALE, z * SCALE];
    };
    const [a, c, d, e] = [corner(from, -1, -1), corner(from, -1, 1), corner(to, 1, -1), corner(to, 1, 1)];
    position.push(...a, ...c, ...d, ...d, ...c, ...e);
    for (let i = 0; i < 6; i++) color.push(r, g, b, 0.95);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 4));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ ...onGround, side: THREE.DoubleSide }));
  mesh.renderOrder = 4;
  return mesh;
}

const POLE_GAP = 75;
const keyOf = (slope: SlopeState): string => `${slope.width}|${slope.cannons}|${slope.use}`;

/** Meters between two jumps or rails of a snow park, and where the first one stands. */
export const PARK = { first: 70, gap: 95 };
/** Where the features of a park are, in meters from its top. Every third is a rail. */
export const parkSpots = (length: number): number[] => Array.from({ length: Math.max(0, Math.floor((length - PARK.first - 60) / PARK.gap) + 1) }, (_, i) => PARK.first + i * PARK.gap);

/** A jump: a wedge that rises toward +z, with a painted edge. */
const JUMP = (() => {
  const shape = new THREE.Shape([new THREE.Vector2(-0.1, 0), new THREE.Vector2(0.05, 0), new THREE.Vector2(0.05, 0.045), new THREE.Vector2(0.0, 0.028), new THREE.Vector2(-0.05, 0.009)]);
  const wedge = new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(0.06, 0, 0);
  return merged(painted(wedge, 0xf7fbff), box(0.12, 0.005, 0.006, 0, 0.046, 0.05, 0xe0402f), ...[-0.066, 0.066].map(x => box(0.005, 0.09, 0.005, x, 0.045, 0.045, 0xff8a1f)));
})();
const RAIL = merged(box(0.008, 0.006, 0.17, -0.03, 0.03, 0, 0xf2c200), ...[-0.07, 0, 0.07].map(z => box(0.006, 0.03, 0.006, -0.03, 0.015, z, 0x4c5568)), box(0.03, 0.02, 0.14, 0.04, 0.012, 0, 0x8d5fb0), box(0.026, 0.003, 0.14, 0.04, 0.023, 0, 0xf4f6fa));

/** A snow cannon: a fan on a stand, blowing toward +z. */
const CANNON = merged(
  box(0.05, 0.008, 0.05, 0, 0.004, 0, 0x4c5568),
  box(0.01, 0.08, 0.01, 0, 0.04, 0, 0x4c5568),
  painted(new THREE.CylinderGeometry(0.026, 0.021, 0.07, 14).rotateX(Math.PI / 2 - 0.35).translate(0, 0.095, 0.01), 0xf2a71b),
  painted(new THREE.CylinderGeometry(0.02, 0.02, 0.072, 14).rotateX(Math.PI / 2 - 0.35).translate(0, 0.0955, 0.0112), 0x26324f),
);

interface Layer {
  mesh: THREE.Mesh;
  /** Opacity of each corner when fully shown. */
  full: Float32Array;
}

interface Model {
  key: string;
  group: THREE.Group;
  poles: THREE.InstancedMesh;
  spots: THREE.Vector3[];
  sign: THREE.Mesh;
  tracks: Layer;
  bumps: Layer;
  /** What the layers show now, to skip needless work. */
  shown: string;
  cannons: Cannon[];
}

export interface Cannon {
  at: THREE.Vector3;
  /** Which way it blows. */
  turn: number;
}

const CORNERS = 6;
const smoothstep = (v: number, from: number, to: number): number => {
  const f = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return f * f * (3 - 2 * f);
};

/** Seconds between two looks at how worn the slopes are. */
const LOOK_EVERY = 0.2;

export class SlopeViews {
  readonly group = new THREE.Group();
  private readonly models = new Map<number, Model>();
  private readonly snow = grained(new THREE.MeshStandardMaterial({ ...onGround, map: corduroy(), roughness: 0.65 }), SLOPE);
  private readonly tracked = grained(new THREE.MeshStandardMaterial({ ...onGround, polygonOffsetFactor: -2.4, map: tracked(), roughness: 0.85 }), SLOPE);
  private readonly bumpy = grained(new THREE.MeshStandardMaterial({ ...onGround, polygonOffsetFactor: -2.8, map: bumps(), roughness: 0.9 }), SLOPE);
  /** Colored borders, for seeing the slopes from far away. */
  private readonly borders = new THREE.MeshBasicMaterial({ ...onGround, polygonOffsetFactor: -3.4, polygonOffsetUnits: -3 });
  private looked = -1;

  constructor(private readonly terrain: Terrain) {}

  /** The tracks of many skiers, also for the open mountain. */
  get trackMap(): THREE.Texture {
    return this.tracked.map!;
  }

  private build(slope: SlopeState): void {
    const { terrain } = this;
    const { path, id, color, length } = slope;
    const soft = Math.min(15, slope.width * 0.35);
    const narrow = slope.use === 'sledge';
    const group = new THREE.Group();
    const mark = new THREE.Color(SLOPE_COLORS[color]);
    // The edges wander a little, as they do between real trees.
    const wander = (at: number, side: number) => side * (slope.width / 2 + 3 + (Math.sin(at / 83 + id * side) * 3.5 + Math.sin(at / 31 + id * 2 * side) * 1.6) * (narrow ? 0.2 : 1));
    const white = new THREE.Color(0xffffff).lerp(mark, 0.05);
    const edge = narrow ? 2 : 6;
    const rails = [
      { side: -1, inner: 0, opacity: 0 }, { side: -1, inner: edge, opacity: 1 }, { side: -1, inner: soft, opacity: 1 },
      { side: 1, inner: soft, opacity: 1 }, { side: 1, inner: edge, opacity: 1 }, { side: 1, inner: 0, opacity: 0 },
    ].map(({ side, inner, opacity }) => ({ offset: (at: number) => wander(at, side) - side * inner, color: white, opacity }));
    const layer = (material: THREE.Material, above: number, order: number): Layer => {
      const mesh = new THREE.Mesh(strip(terrain, path, { rails, above, fade: 25, texture: [44, 95] }), material);
      mesh.receiveShadow = true;
      mesh.renderOrder = order;
      group.add(mesh);
      const color = mesh.geometry.attributes.color;
      return { mesh, full: Float32Array.from({ length: color.count }, (_, i) => color.getW(i)) };
    };
    layer(this.snow, 1.4, 1);
    const tracks = layer(this.tracked, 1.55, 1.3);
    const bumps = layer(this.bumpy, 1.7, 1.6);
    for (const side of [-1, 1]) {
      const edge = (narrow ? [0.5, 3] : [4, 8.5]).map(inner => ({ offset: (at: number) => wander(at, side) - side * inner, color: mark, opacity: 1 }));
      if (side > 0) edge.reverse();
      const border = new THREE.Mesh(strip(terrain, path, { rails: edge, above: 1.9 }), this.borders);
      border.renderOrder = 2;
      group.add(border);
    }

    const spots: THREE.Vector3[] = [];
    for (let at = 20; at < length - 20; at += POLE_GAP) {
      const [p, a, b] = [along(path, at), along(path, at - 10), along(path, at + 10)];
      const run = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      for (const side of [-1, 1]) {
        const off = wander(at, side) - side * 3;
        const [x, z] = [p.x + (-(b.z - a.z) / run) * off, p.z + ((b.x - a.x) / run) * off];
        spots.push(new THREE.Vector3(x * SCALE, terrain.height(x, z) * SCALE, z * SCALE));
      }
    }
    const pole = merged(box(0.012, 0.1, 0.012, 0, 0.05, 0, SLOPE_COLORS[color]), box(0.014, 0.022, 0.014, 0, 0.108, 0, 0xff8a1f));
    const poles = new THREE.InstancedMesh(pole, toy, Math.max(1, spots.length));
    poles.count = spots.length;
    poles.frustumCulled = false;
    group.add(poles);

    // A round sign where the slope starts.
    const sign = new THREE.Mesh(
      merged(
        box(0.014, 0.16, 0.014, 0, 0.08, 0, 0x5b4636),
        painted(new THREE.CylinderGeometry(0.058, 0.058, 0.012, 20).rotateX(Math.PI / 2).translate(0, 0.19, 0), 0xffffff),
        painted(new THREE.CylinderGeometry(0.048, 0.048, 0.016, 20).rotateX(Math.PI / 2).translate(0, 0.19, 0), SLOPE_COLORS[color]),
      ),
      toy,
    );
    const first = spots[0];
    if (first) sign.position.copy(first);
    const [a, b] = [along(path, 0), along(path, 30)];
    sign.rotation.y = Math.atan2(a.x - b.x, a.z - b.z);
    sign.castShadow = true;
    group.add(sign);
    if (slope.use === 'park') {
      parkSpots(length).forEach((at, i) => {
        const [p, a, b] = [along(path, at), along(path, at - 10), along(path, at + 10)];
        const mesh = new THREE.Mesh(i % 3 === 2 ? RAIL : JUMP, toy);
        mesh.position.set(p.x * SCALE, (terrain.height(p.x, p.z) + 1.2) * SCALE, p.z * SCALE);
        mesh.rotation.set(Math.atan2(terrain.height(a.x, a.z) - terrain.height(b.x, b.z), 20), Math.atan2(b.x - a.x, b.z - a.z), 0, 'YXZ');
        mesh.scale.setScalar(1.35);
        mesh.castShadow = mesh.receiveShadow = true;
        group.add(mesh);
      });
    }
    if (narrow) {
      // Banks of snow keep the sledges in.
      const bank = new THREE.Color(0xffffff);
      const shade = new THREE.Color(0xc9d9ee);
      for (const side of [-1, 1]) {
        const rails = [1, 3, 5.5].map((out, k) => ({ offset: (at: number) => side * (slope.width / 2 + 2 + out) + Math.sin(at / 9) * 0.3, color: k === 1 ? bank : shade, opacity: 1 }));
        if (side < 0) rails.reverse();
        const mesh = new THREE.Mesh(strip(terrain, path, { rails, above: 1.6 }), bold);
        const position = mesh.geometry.attributes.position;
        for (let i = 1; i < position.count; i += 3) position.setY(i, position.getY(i) + 0.028);
        mesh.geometry.computeVertexNormals();
        mesh.renderOrder = 2;
        group.add(mesh);
      }
    }
    // Snow cannons stand along one side.
    const cannons: Cannon[] = [];
    if (slope.cannons) {
      for (let at = 45; at < length - 20; at += 130) {
        const [p, a, b] = [along(path, at), along(path, at - 10), along(path, at + 10)];
        const run = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const [fx, fz] = [(b.x - a.x) / run, (b.z - a.z) / run];
        const off = slope.width / 2 + 9;
        const [x, z] = [p.x - fz * off, p.z + fx * off];
        const turn = Math.atan2(fz + fx * 0.6, -fx + fz * 0.6);
        const mesh = new THREE.Mesh(CANNON, toy);
        mesh.position.set(x * SCALE, terrain.height(x, z) * SCALE, z * SCALE);
        mesh.rotation.y = turn;
        mesh.castShadow = true;
        group.add(mesh);
        cannons.push({ at: mesh.position.clone().add(new THREE.Vector3(Math.sin(turn) * 0.05, 0.1, Math.cos(turn) * 0.05)), turn });
      }
    }
    this.models.set(id, { key: keyOf(slope), group, poles, spots, sign, tracks, bumps, shown: '', cannons });
    this.group.add(group);
  }

  sync(slopes: readonly SlopeState[]): void {
    for (const [id, { group, key }] of this.models) {
      if (slopes.some(s => s.id === id && keyOf(s) === key)) continue;
      dispose(group, CANNON, JUMP, RAIL);
      this.models.delete(id);
    }
    for (const slope of slopes) if (!this.models.has(slope.id)) this.build(slope);
  }

  /** For someone standing on it, the ribs of the groomer are much finer. */
  closeUp(on: boolean): void {
    this.snow.map!.repeat.set(on ? 4 : 1, on ? 4 : 1);
  }

  /** Every snow cannon there is. */
  get cannons(): Cannon[] {
    return [...this.models.values()].flatMap(m => m.cannons);
  }

  /** Fades from corduroy to tracks to bumps along each slope, as far as it is worn there. */
  showWear(resort: Resort, now: number): void {
    if (Math.abs(now - this.looked) < LOOK_EVERY * 1000) return;
    this.looked = now;
    for (const slope of resort.slopes) {
      const model = this.models.get(slope.id);
      if (!model) continue;
      const thin = 1 - resort.cover(slope);
      const key = slope.wear.map(w => Math.round(w * 50)).join() + Math.round(thin * 20);
      if (key === model.shown) continue;
      model.shown = key;
      const rows = model.tracks.full.length / CORNERS;
      const { wear } = slope;
      for (const [layer, from, to] of [[model.tracks, 0.03, 0.3], [model.bumps, 0.28, 0.75]] as const) {
        const color = layer.mesh.geometry.attributes.color as THREE.BufferAttribute;
        let any = false;
        for (let row = 0; row < rows; row++) {
          const f = (row / (rows - 1)) * wear.length - 0.5;
          const i = Math.floor(f);
          const [a, b] = [wear[Math.max(0, i)], wear[Math.min(wear.length - 1, i + 1)]];
          const w = a + (b - a) * (f - i);
          const shown = Math.max(smoothstep(w, from, to), layer === model.bumps ? thin * 0.9 : 0);
          any ||= shown > 0.01;
          for (let k = 0; k < CORNERS; k++) {
            const n = row * CORNERS + k;
            // Where snow is thin the ground makes it brownish.
            color.setXYZW(n, 1 - thin * 0.28, 1 - thin * 0.42, 1 - thin * 0.62, layer.full[n] * shown);
          }
        }
        layer.mesh.visible = any;
        color.needsUpdate = true;
      }
    }
  }

  /** Close up the poles mark the slope; from far away the colored borders take over. */
  update(distance: number, size: number, building: boolean, dark: number): void {
    this.borders.color.setScalar(1 - 0.6 * dark);
    this.borders.opacity = building ? 0.95 : Math.min(0.85, Math.max(0, (distance - 9) / 16));
    this.borders.visible = this.borders.opacity > 0.01;
    const matrix = new THREE.Matrix4();
    for (const { poles, spots, sign } of this.models.values()) {
      spots.forEach((p, i) => poles.setMatrixAt(i, matrix.makeScale(size, size, size).setPosition(p)));
      poles.instanceMatrix.needsUpdate = true;
      sign.scale.setScalar(size);
    }
  }
}
