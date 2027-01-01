import * as THREE from 'three';
import { seeded } from '../../../shared/random';
import { SLOPE_WIDTH, type SlopeColor } from '../data/slopes';
import { closest } from '../sim/network';
import type { Resort, SlopeState } from '../sim/resort';
import { parkSpots, parkThings } from '../sim/park';
import { along, type PathPoint } from '../sim/slope';
import { edgeOf, markersOf, standsClear } from '../sim/markers';
import type { Point, Terrain } from '../sim/terrain';
import { grained } from './grain';
import { jump, SHARED, slides } from './park';
import { ROUGH, roughPictures } from './snow';
import { onGround, strip } from './strips';
import { box, dispose, FORBIDDEN, merged, painted, SCALE, SLOPE_COLORS, toy } from './world';

/** A texture that repeats downhill and is mirrored across. `draw` is called for a tile and its neighbors above and below. */
export function tile(background: string | null, draw: (c: CanvasRenderingContext2D) => void, sharp = 1): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512 * sharp;
  canvas.height = 1024 * sharp;
  const c = canvas.getContext('2d')!;
  if (background) {
    c.fillStyle = background;
    c.fillRect(0, 0, canvas.width, canvas.height);
  }
  for (const y of [-1024, 0, 1024]) {
    c.setTransform(sharp, 0, 0, sharp, 0, y * sharp);
    draw(c);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.MirroredRepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = sharp > 1 ? 16 : 8;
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

/** The same for someone standing on it: soft ribs, a few tracks across them and crumbs of snow. One tile is 11 m wide and 24 m long. */
const ribs = () => {
  const random = seeded(31);
  const lines = Array.from({ length: 7 }, () => ({ x: random() * 512, wide: 30 + random() * 110, turns: 1 + Math.floor(random() * 1.4), from: random() * 6 }));
  const crumbs = Array.from({ length: 420 }, () => ({ x: random() * 512, y: random() * 1024, r: 0.5 + random() ** 3 * 2 }));
  return tile('#f7faff', c => {
    for (let x = 0; x < 512; x += 4) {
      c.fillStyle = '#c3d4ee';
      c.fillRect(x, 0, 1.5, 1024);
    }
    c.fillStyle = '#a3bbe0';
    c.fillRect(254, 0, 3, 1024);
    for (const { x, wide, turns, from } of lines) {
      for (const [side, color, thick] of [[-7, '#93aedb', 3.4], [7, '#93aedb', 3.4], [-9.4, '#ffffff', 1.6], [9.4, '#ffffff', 1.6]] as const) {
        c.strokeStyle = color;
        c.lineWidth = thick;
        c.beginPath();
        for (let y = 0; y <= 1024; y += 16) {
          const px = x + side + Math.sin((y / 1024) * Math.PI * 2 * turns + from) * wide;
          if (y === 0) c.moveTo(px, y);
          else c.lineTo(px, y);
        }
        c.stroke();
      }
    }
    for (const { x, y, r } of crumbs) {
      c.fillStyle = '#8fa9d6';
      c.beginPath();
      c.arc(x + r * 0.5, y + r * 0.7, r, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
    }
  }, 2);
};

/**
 * Snow of a race: hard and scraped. The ribs are nearly gone, edges have left fine scratches in the direction everybody
 * goes, and loose snow lies in between. One tile is 11 m wide and 24 m long, as for `ribs`.
 */
const scraped = () => {
  const random = seeded(77);
  const lines = Array.from({ length: 330 }, () => {
    const long = 60 + random() ** 2 * 420;
    return { x: random() * 512, y: random() * 1024, long, lean: (random() - 0.5) * 0.7, bow: (random() - 0.5) * 60, deep: random() ** 2, wide: 0.4 + random() ** 4 * 2.2 };
  });
  const crumbs = Array.from({ length: 520 }, () => ({ x: random() * 512, y: random() * 1024, r: 0.4 + random() ** 4 * 2.2 }));
  return tile('#f1f5fc', c => {
    for (let x = 0; x < 512; x += 2.56) {
      c.fillStyle = '#d3dff2';
      c.fillRect(x, 0, 0.9, 1024);
    }
    for (const { x, y, long, lean, bow, deep, wide } of lines) {
      // Both edges of a pair of skis, and the snow pushed up beside each.
      for (const [aside, color, alpha, thick] of [[0, '#7f9cd0', 0.25 + deep * 0.6, wide], [wide + 0.5, '#ffffff', 0.5 + deep * 0.5, wide * 0.8]] as const) {
        c.strokeStyle = color;
        c.globalAlpha = alpha;
        c.lineWidth = thick;
        c.beginPath();
        c.moveTo(x + aside, y);
        c.quadraticCurveTo(x + aside + lean * long * 0.5 + bow, y + long / 2, x + aside + lean * long, y + long);
        c.stroke();
      }
    }
    c.globalAlpha = 1;
    for (const { x, y, r } of crumbs) {
      c.fillStyle = '#93abd6';
      c.beginPath();
      c.arc(x + r * 0.5, y + r * 0.6, r, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
    }
  }, 2);
};

/** A safety net: orange mesh between two bands. */
export const net = (): THREE.Texture => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d')!;
  c.strokeStyle = '#f0531c';
  c.lineWidth = 7;
  for (let i = -128; i <= 256; i += 32) for (const way of [1, -1]) {
    c.beginPath();
    c.moveTo(i, way > 0 ? 0 : 128);
    c.lineTo(i + 128, way > 0 ? 128 : 0);
    c.stroke();
  }
  c.fillStyle = '#ff6a2a';
  c.fillRect(0, 0, 128, 12);
  c.fillRect(0, 116, 128, 12);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
};

/** Meters that groomed snow lies above the ground, from far away and close up. */
export const ABOVE = { far: 1.6, close: 0.24 };
/** Close up the layers of snow lie on each other almost without a gap, so that people stand on all of them. `above` is how high one is from far away. */
export const layered = (above: number): number => ABOVE.close - (1.7 - above) * 0.02;
/** Where nets stand: how sharply a slope turns within 60 m, as an angle. */
const SHARP = 0.42;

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

/** Rows of bumps with scraped, icy hollows between them, as they look from above. */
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
/** For someone skiing over it: ruts (0) or bumps (1) that the light falls on. */
const uneven = (worn: number, alpha: number) => {
  const pictures = roughPictures(worn, [512, 1024], alpha);
  for (const picture of [pictures.color, pictures.high]) picture.repeat.setScalar(2);
  return pictures;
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

/** A street that isn't built yet. */
export function streetPreview(terrain: Terrain, path: PathPoint[], half: number, good: boolean): THREE.Mesh {
  const [edge, middle] = good ? [new THREE.Color(0x8d857c), new THREE.Color(0xd8cdbf)] : [new THREE.Color(FORBIDDEN), new THREE.Color(0xffffff).lerp(new THREE.Color(FORBIDDEN), 0.4)];
  const rails = [-half, -half + 1.8, -half + 1.81, half - 1.81, half - 1.8, half].map((offset, k) => ({ offset: flat(offset), color: k < 2 || k > 3 ? edge : middle, opacity: 0.95 }));
  return new THREE.Mesh(strip(terrain, path, { rails, above: 2, step: 6 }), bold);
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
/** The same for someone skiing past them. */
const CLOSE_GAP = 25;
const keyOf = (slope: SlopeState): string => `${slope.width}|${slope.cannons}|${slope.use}`;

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
  /** Points across the layers. */
  across: number;
  /** What the layers show now, to skip needless work. */
  shown: string;
  cannons: Cannon[];
}

export interface Cannon {
  at: THREE.Vector3;
  /** Which way it blows. */
  turn: number;
}

const smoothstep = (v: number, from: number, to: number): number => {
  const f = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return f * f * (3 - 2 * f);
};

/** Seconds between two looks at how worn the slopes are. */
const LOOK_EVERY = 0.2;

export class SlopeViews {
  readonly group = new THREE.Group();
  /** The slope with a race of the player on it. */
  private racing: number | null = null;
  private readonly models = new Map<number, Model>();
  private readonly snow = grained(new THREE.MeshStandardMaterial({ ...onGround, map: corduroy(), roughness: 0.65 }), SLOPE);
  /** The same for snow that is piled up. */
  private readonly built = grained(new THREE.MeshStandardMaterial({ vertexColors: true, map: this.snow.map, roughness: 0.65 }), { ...SLOPE, name: 'park' });
  private readonly tracked = grained(new THREE.MeshStandardMaterial({ ...onGround, polygonOffsetFactor: -2.4, map: tracked(), roughness: 0.85 }), SLOPE);
  private readonly bumpy = grained(new THREE.MeshStandardMaterial({ ...onGround, polygonOffsetFactor: -2.8, map: bumps(), roughness: 0.9 }), SLOPE);
  /** Colored borders, for seeing the slopes from far away. */
  private readonly borders = new THREE.MeshBasicMaterial({ ...onGround, polygonOffsetFactor: -3.4, polygonOffsetUnits: -3 });
  private readonly nets = new THREE.MeshStandardMaterial({ map: net(), alphaTest: 0.05, transparent: true, side: THREE.DoubleSide, roughness: 0.8, emissive: 0xff5a1e, emissiveIntensity: 0.22 });
  private readonly maps = { far: this.snow.map!, close: ribs() };
  /** Only for the slope with a race on it, made for the first one. */
  private hard: THREE.MeshStandardMaterial | null = null;
  /** Worn snow, close up: made when somebody skis for the first time. */
  private worn: { ruts: ReturnType<typeof uneven>; bumps: ReturnType<typeof uneven> } | null = null;
  private readonly fromAbove = { ruts: this.tracked.map!, bumps: this.bumpy.map! };
  private close = false;
  private all: readonly SlopeState[] = [];
  private looked = -1;

  constructor(private readonly terrain: Terrain) {}

  /** The tracks of many skiers, also for the open mountain. */
  get trackMap(): THREE.Texture {
    return this.fromAbove.ruts;
  }

  private build(slope: SlopeState): void {
    const { terrain, close } = this;
    const { path, id, color, length } = slope;
    const soft = Math.min(15, slope.width * 0.35);
    const narrow = slope.use === 'sledge';
    const group = new THREE.Group();
    const mark = new THREE.Color(SLOPE_COLORS[color]);
    const wander = (at: number, side: number) => edgeOf(slope, at, side);
    const white = new THREE.Color(0xffffff).lerp(mark, 0.05);
    const edge = narrow ? 2 : 6;
    const rails = [
      { side: -1, inner: 0, opacity: 0 }, { side: -1, inner: edge, opacity: 1 }, { side: -1, inner: soft, opacity: 1 },
      { side: 1, inner: soft, opacity: 1 }, { side: 1, inner: edge, opacity: 1 }, { side: 1, inner: 0, opacity: 0 },
    ].map(({ side, inner, opacity }) => ({ offset: (at: number) => wander(at, side) - side * inner, color: white, opacity }));
    if (close) {
      // More lines in the middle, so the snow follows the ground.
      const fine = Math.max(1, Math.round((slope.width - soft * 2) / 2.5));
      const [left, right] = [rails[2].offset, rails[3].offset];
      rails.splice(3, 0, ...Array.from({ length: fine - 1 }, (_, i) => ({ offset: (at: number) => left(at) + (right(at) - left(at)) * ((i + 1) / fine), color: white, opacity: 1 })));
    }
    const layer = (material: THREE.Material, above: number, order: number): Layer => {
      const mesh = new THREE.Mesh(strip(terrain, path, { rails, above: close ? layered(above) : above, fade: close ? 6 : 25, texture: [44, 95], ...(close ? { step: 1.5 } : {}) }), material);
      mesh.receiveShadow = true;
      mesh.renderOrder = order;
      group.add(mesh);
      const color = mesh.geometry.attributes.color;
      return { mesh, full: Float32Array.from({ length: color.count }, (_, i) => color.getW(i)) };
    };
    const raced = close && id === this.racing;
    if (raced && !this.hard) {
      const map = scraped();
      map.repeat.setScalar(4);
      this.hard = grained(new THREE.MeshStandardMaterial({ ...onGround, map, roughness: 0.62 }), { ...SLOPE, name: 'race' });
    }
    layer(raced ? this.hard! : this.snow, 1.4, 1);
    const tracks = layer(this.tracked, 1.55, 1.3);
    const bumps = layer(this.bumpy, 1.7, 1.6);
    for (const side of [-1, 1]) {
      const edge = (narrow ? [0.5, 3] : [4, 8.5]).map(inner => ({ offset: (at: number) => wander(at, side) - side * inner, color: mark, opacity: 1 }));
      if (side > 0) edge.reverse();
      const border = new THREE.Mesh(strip(terrain, path, { rails: edge, above: 1.9 }), this.borders);
      border.renderOrder = 2;
      group.add(border);
    }

    const spots = markersOf(slope, this.all, close ? CLOSE_GAP : POLE_GAP, this.racing).map(({ x, z }) => new THREE.Vector3(x * SCALE, terrain.height(x, z) * SCALE, z * SCALE));
    // A race brings its own.
    if (close && id !== this.racing) this.fence(group, slope, wander);
    const pole = close
      ? merged(...[[0, 0.074, SLOPE_COLORS[color]], [0.074, 0.1, 0xff7a14]].map(([from, to, hex]) => painted(new THREE.CylinderGeometry(0.0032, 0.0032, to - from, 8).translate(0, (from + to) / 2, 0), hex)), painted(new THREE.SphereGeometry(0.0034, 8, 5).translate(0, 0.1, 0), 0xff7a14))
      : merged(box(0.012, 0.1, 0.012, 0, 0.05, 0, SLOPE_COLORS[color]), box(0.014, 0.022, 0.014, 0, 0.108, 0, 0xff8a1f));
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
    sign.visible = first !== undefined;
    const [a, b] = [along(path, 0), along(path, 30)];
    sign.rotation.y = Math.atan2(a.x - b.x, a.z - b.z);
    sign.castShadow = true;
    group.add(sign);
    if (slope.use === 'park') {
      const spots = parkSpots(length);
      const above = close ? ABOVE.close : ABOVE.far;
      parkThings(path, terrain).forEach((thing, i) => group.add(...(thing.rail ? slides(terrain, thing, close, above) : jump(terrain, thing, spots[i], close, above, this.built, bold))));
    }
    if (narrow) {
      // Banks of snow keep the sledges in.
      const bank = new THREE.Color(0xffffff);
      const shade = new THREE.Color(0xc9d9ee);
      for (const side of [-1, 1]) {
        const rails = (close ? [0.4, 1.3, 2.4] : [1, 3, 5.5]).map((out, k) => ({ offset: (at: number) => side * (slope.width / 2 + 2 + out) + Math.sin(at / 9) * 0.3, color: k === 1 ? bank : shade, opacity: 1 }));
        if (side < 0) rails.reverse();
        const mesh = new THREE.Mesh(strip(terrain, path, { rails, above: close ? ABOVE.close : 1.6, ...(close ? { step: 3 } : {}) }), bold);
        const position = mesh.geometry.attributes.position;
        for (let i = 1; i < position.count; i += 3) position.setY(i, position.getY(i) + (close ? 0.008 : 0.028));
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
        if (!this.clear(slope, { x, z }, at)) continue;
        const turn = Math.atan2(fz + fx * 0.6, -fx + fz * 0.6);
        const mesh = new THREE.Mesh(CANNON, toy);
        mesh.position.set(x * SCALE, terrain.height(x, z) * SCALE, z * SCALE);
        mesh.rotation.y = turn;
        // Drawn large to be seen from above.
        const big = close ? 0.36 : 1;
        mesh.scale.setScalar(big);
        mesh.castShadow = true;
        group.add(mesh);
        cannons.push({ at: mesh.position.clone().add(new THREE.Vector3(Math.sin(turn) * 0.05, 0.1, Math.cos(turn) * 0.05).multiplyScalar(big)), turn });
      }
    }
    this.models.set(id, { key: this.keyFor(slope), across: rails.length, group, poles, spots, sign, tracks, bumps, shown: '', cannons });
    this.group.add(group);
  }

  /** Nets on the outer side of sharp bends. */
  private fence(group: THREE.Group, slope: SlopeState, wander: (at: number, side: number) => number): void {
    if (slope.use === 'sledge') return;
    const { terrain } = this;
    const { path, length } = slope;
    const way = (at: number) => {
      const [a, b] = [along(path, Math.max(0, at - 8)), along(path, Math.min(length, at + 8))];
      return Math.atan2(b.x - a.x, b.z - a.z);
    };
    const position: number[] = [];
    const uv: number[] = [];
    const posts: THREE.BufferGeometry[] = [];
    const step = 6;
    for (let at = 40; at < length - 60; at += step) {
      const turn = way(at + 30) - way(at - 30);
      const bend = Math.atan2(Math.sin(turn), Math.cos(turn));
      if (Math.abs(bend) < SHARP) continue;
      const side = bend > 0 ? 1 : -1;
      const spot = (s: number) => {
        const p = along(path, s);
        const w = way(s);
        const off = side * (Math.abs(wander(s, side)) + 2.5);
        const [x, z] = [p.x - Math.cos(w) * off, p.z + Math.sin(w) * off];
        return new THREE.Vector3(x, terrain.height(x, z), z).multiplyScalar(SCALE);
      };
      const [a, b] = [spot(at), spot(at + step)];
      if ([a, b].some(p => !this.clear(slope, { x: p.x / SCALE, z: p.z / SCALE }, at))) continue;
      const high = 0.021;
      position.push(a.x, a.y, a.z, b.x, b.y, b.z, a.x, a.y + high, a.z, a.x, a.y + high, a.z, b.x, b.y, b.z, b.x, b.y + high, b.z);
      const [u, v] = [at / 1.9, (at + step) / 1.9];
      uv.push(u, 0, v, 0, u, 1, u, 1, v, 0, v, 1);
      posts.push(painted(new THREE.CylinderGeometry(0.0005, 0.0005, high * 1.15, 6).translate(a.x, a.y + high * 0.55, a.z), 0xf2c200));
    }
    if (position.length === 0) return;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, this.nets);
    mesh.castShadow = true;
    group.add(mesh, new THREE.Mesh(merged(...posts), toy));
  }

  /** Whether something beside a slope would not stand in the middle of another one, or of a later part of the same. */
  private clear(slope: SlopeState, p: Point, at: number): boolean {
    return standsClear(slope, this.all, p, at, this.racing);
  }

  private keyFor(slope: SlopeState): string {
    // What stands beside it depends on the slopes it meets.
    const met = this.all.filter(o => o !== slope && o.path.some(p => closest(slope.path, p).away < (o.width + slope.width) / 2 + 25));
    return `${keyOf(slope)}|${this.close}|${met.map(o => `${o.id}:${o.width}`)}|${[slope, ...met].some(o => o.id === this.racing)}`;
  }

  sync(slopes: readonly SlopeState[]): void {
    this.all = slopes;
    const keys = new Map(slopes.map(s => [s.id, this.keyFor(s)]));
    for (const [id, { group, key }] of this.models) {
      if (keys.get(id) === key) continue;
      dispose(group, CANNON, ...SHARED);
      this.models.delete(id);
    }
    for (const slope of slopes) if (!this.models.has(slope.id)) this.build(slope);
  }

  /** For someone standing on them, slopes need finer snow, more poles, and nets. All of that makes room on the one with a race (`racing`). */
  closeUp(on: boolean, slopes: readonly SlopeState[], racing: number | null = null): void {
    const same = this.racing === racing;
    this.racing = racing;
    if (this.close === on) {
      if (!same) this.sync(slopes);
      return;
    }
    this.close = on;
    this.snow.map = this.built.map = on ? this.maps.close : this.maps.far;
    this.maps.close.repeat.setScalar(4);
    if (on) this.worn ??= { ruts: uneven(0, 0.93), bumps: uneven(1, 1) };
    for (const [material, kind] of [[this.tracked, 'ruts'], [this.bumpy, 'bumps']] as const) {
      material.map = on ? this.worn![kind].color : this.fromAbove[kind];
      material.bumpMap = on ? this.worn![kind].high : null;
      // Drawn a bit rougher than it is, because no shadows fall between the bumps.
      material.bumpScale = ROUGH * SCALE * 1.7;
      material.needsUpdate = true;
    }
    this.fromAbove.ruts.repeat.setScalar(on ? 2 : 1);
    this.looked = -1e9;
    this.sync(slopes);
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
      const { across } = model;
      const rows = model.tracks.full.length / across;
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
          for (let k = 0; k < across; k++) {
            const n = row * across + k;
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
