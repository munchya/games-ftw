import * as THREE from 'three';
import { seeded } from '../../../shared/random';
import type { SlopeColor } from '../data/slopes';
import { TRAIL } from '../data/trail';
import { closest } from '../sim/network';
import type { Resort, SlopeState, TrailState } from '../sim/resort';
import { along, type PathPoint } from '../sim/slope';
import { ALONG } from '../sim/stride';
import type { Point, Terrain } from '../sim/terrain';
import { grained } from './grain';
import { ABOVE, tile } from './slopes';
import { onGround, strip } from './strips';
import { box, dispose, FORBIDDEN, merged, painted, SCALE, SLOPE_COLORS, toy } from './world';

const HALF = TRAIL.width / 2;
/** Meters over which the snow beside a trail runs out. */
const SOFT = 0.9;
/** Pairs of tracks from the middle to each side. */
const PAIRS = 2;
/** Meters of trail that one picture of its snow covers, across and about along: a whole number of them fits. It goes from between two pairs over one to between the next. */
const TILE = { wide: TRAIL.pairs * 2, long: 6 };
/** Points of that picture. */
const POINTS = { wide: 1024, long: 1024 };
/** Meters from the middle to where the last pair of tracks ends, and the plain edge begins. */
const PLAIN = TRAIL.pairs * (PAIRS + 0.5);
/** About how many meters one picture of worn snow covers. */
const LONG = 16;
/** Meters between two posts. */
const POSTS = 60;
/** Meters of a dash and the gap behind it, seen from far away, and how wide the line is. */
const DASH = { long: 46, part: 0.6, wide: 9 };
const LOOK_EVERY = 0.2;

const smooth = (from: number, to: number, v: number): number => {
  const f = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return f * f * (3 - 2 * f);
};
/** Meters: how deep a groove is, half its floor, and where its walls end; half the plate that presses a pair, and from one rib to the next. */
const GROOVE = { deep: 0.045, floor: 0.026, wall: 0.045, plate: 0.33, rib: 0.048 };
/** The snow of a trail in meters above or below its surface, so far to the side of a pair of tracks. */
export function pressedAt(across: number): number {
  const away = Math.abs(across);
  const ski = Math.abs(away - TRAIL.ski);
  const { deep, floor, wall, plate, rib } = GROOVE;
  const cut = -deep * (1 - smooth(floor, wall, ski));
  // The snow pushed out of a groove stands a little higher beside it.
  const rim = ski > wall && ski < wall + 0.03 ? Math.sin(((ski - wall) / 0.03) * Math.PI) * 0.005 : 0;
  const ribs = (Math.cos((across / rib) * Math.PI * 2) * 0.5 - 0.5) * 0.012 * smooth(plate - 0.02, plate + 0.03, away);
  return cut + rim + ribs;
}
/** Meters between black and white in the picture of heights, and the height of its lightest gray. */
const RELIEF = { range: 0.07, top: 0.012 };

/** Snow for a trail: pairs of tracks cut by a machine, fine ribs between them, and holes where poles went in. */
function pressed(): { color: THREE.DataTexture; high: THREE.DataTexture } {
  const { wide, long } = POINTS;
  const random = seeded(17);
  const [color, high] = [new Uint8Array(wide * long * 4), new Uint8Array(wide * long * 4)];
  const [mx, my] = [TILE.wide / wide, TILE.long / long];
  // Loose snow, and poles beside the tracks: a hole, and the scratch where it came out.
  const loose = new Float32Array(wide * long);
  const dab = (x: number, y: number, rx: number, ry: number, height: number) => {
    const [w, h] = [Math.ceil(rx / mx), Math.ceil(ry / my)];
    const [cx, cy] = [Math.round(x / mx), Math.round(y / my)];
    for (let j = -h; j <= h; j++) for (let i = -w; i <= w; i++) {
      if (cx + i < 0 || cx + i >= wide) continue;
      const far = Math.hypot((i * mx) / rx, (j * my) / ry);
      if (far < 1) loose[(((cy + j) % long) + long) % long * wide + cx + i] += height * (1 - far * far);
    }
  };
  for (let i = 0; i < 1100; i++) {
    const r = 0.006 + random() ** 4 * 0.014;
    dab(random() * TILE.wide, random() * TILE.long, r, r, r * 0.45);
  }
  for (const pair of [0, 1, 2]) for (const side of [-1, 1]) for (let k = 0; k < 5; k++) {
    const x = pair * TRAIL.pairs + side * (0.43 + random() * 0.09);
    const y = ((k + random() * 0.8) / 5) * TILE.long;
    dab(x, y, 0.018, 0.026, -0.03);
    for (let s = 1; s < 5; s++) dab(x + side * s * 0.003, y - s * 0.03, 0.009, 0.03, -0.006);
    dab(x + side * 0.03, y + 0.03, 0.026, 0.03, 0.006);
  }
  const profile = (x: number) => pressedAt(((((x / TRAIL.pairs) % 1) + 1.5) % 1 - 0.5) * TRAIL.pairs);
  for (let i = 0; i < wide; i++) {
    const x = (i + 0.5) * mx;
    const h = profile(x);
    const wall = Math.min(1, Math.abs(profile(x + 0.004) - profile(x - 0.004)) / 0.008);
    // Less of the sky reaches the bottom.
    const deep = Math.min(1, Math.max(0, -h / GROOVE.deep));
    for (let j = 0; j < long; j++) {
      const o = j * wide + i;
      const more = loose[o];
      const shade = deep * 0.75 + wall * 0.22 + Math.max(0, -more) * 14;
      const light = Math.min(1, Math.max(0, more) * 90) * 9 + (random() - 0.5) * 5;
      color.set([240 - shade * 104 + light, 246 - shade * 76 + light, Math.min(255, 253 - shade * 34 + light)].map(v => Math.min(255, Math.max(0, v))), o * 4);
      color[o * 4 + 3] = 255;
      const gray = Math.min(255, Math.max(0, Math.round((1 + (h + more - RELIEF.top) / RELIEF.range) * 255)));
      high.fill(gray, o * 4, o * 4 + 4);
    }
  }
  const make = (data: Uint8Array, space: THREE.ColorSpace) => {
    const texture = new THREE.DataTexture(data, wide, long);
    texture.colorSpace = space;
    texture.wrapS = THREE.MirroredRepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = 16;
    texture.needsUpdate = true;
    return texture;
  };
  return { color: make(color, THREE.SRGBColorSpace), high: make(high, THREE.NoColorSpace) };
}

/** What is left of it after many skiers: soft snow that has fallen into the tracks. */
const scuffed = () => {
  const random = seeded(23);
  const spots = Array.from({ length: 300 }, () => ({ x: random() * 512, y: random() * 1024, r: 5 + random() * 22, light: random() > 0.45 }));
  return tile('#e4eaf4', c => {
    for (const { x, y, r, light } of spots) {
      const shade = c.createRadialGradient(x, y, 0, x, y, r);
      shade.addColorStop(0, light ? '#ffffffcc' : '#a5b6d2aa');
      shade.addColorStop(1, light ? '#ffffff00' : '#a5b6d200');
      c.fillStyle = shade;
      c.fillRect(x - r, y - r, r * 2, r * 2);
    }
  });
};

/** A dash and a gap, for the line seen from far away. */
function dashes(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [32, 128];
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#ffffff';
  c.beginPath();
  c.roundRect(2, 8, 28, 128 * DASH.part, 12);
  c.fill();
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Meters from the middle to each line of points along the snow of a trail. */
const across = (close: boolean): number[] => {
  const right = [...(close ? [0.8, 2.2] : []), PLAIN, HALF, HALF + SOFT];
  return [...right.map(o => -o).reverse(), ...right];
};
const flat = (offset: number) => () => offset;
const rail = (offset: number, color: THREE.Color, opacity = 1) => ({ offset: flat(offset), color, opacity });
const bold = new THREE.MeshStandardMaterial({ ...onGround, polygonOffsetFactor: -4, roughness: 0.85 });

/** A trail while it is being drawn, each part in the color it would have. The way back to the start is paler. */
export function trailPreview(terrain: Terrain, path: PathPoint[], colorAt: (i: number) => SlopeColor | null, back: number): THREE.Group {
  const group = new THREE.Group();
  const kind = (i: number) => `${colorAt(i)}${path[i].at > back}`;
  let start = 0;
  for (let i = 1; i <= path.length; i++) {
    if (i < path.length && kind(i) === kind(start)) continue;
    const part = path.slice(start, Math.min(path.length, i + 1));
    if (part.length > 1) {
      const name = colorAt(start);
      const color = new THREE.Color(name ? SLOPE_COLORS[name] : FORBIDDEN);
      const opacity = path[start].at > back && name ? 0.45 : 0.95;
      const from = part[0].at;
      const mesh = new THREE.Mesh(strip(terrain, part.map(p => ({ ...p, at: p.at - from })), { rails: [-6, 6].map(o => rail(o, color, opacity)), above: 2.2 }), bold);
      mesh.renderOrder = 3;
      group.add(mesh);
    }
    start = i;
  }
  return group;
}

/** So many meters to the right of a spot on a trail. */
function beside(path: PathPoint[], at: number, off: number): Point {
  const [p, a, b] = [along(path, at), along(path, at - 6), along(path, at + 6)];
  const run = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  return { x: p.x - ((b.z - a.z) / run) * off, z: p.z + ((b.x - a.x) / run) * off };
}

type Line = Pick<SlopeState, 'id' | 'path' | 'width' | 'length'>;
/** Where the posts of a trail stand: not on a slope, another trail or a later part of the same one. */
export function postsOf(trail: Line, all: readonly Line[]): Point[] {
  const free = (p: Point, at: number) =>
    all.every(other => {
      if (other.id !== trail.id) return closest(other.path, p).away > other.width / 2 + 1;
      return other.path.every(q => Math.abs(q.at - at) < 45 || Math.hypot(q.x - p.x, q.z - p.z) > HALF + 11);
    });
  const posts: Point[] = [];
  for (let at = POSTS; at < trail.length - POSTS / 2; at += POSTS) {
    const p = beside(trail.path, at, HALF + 1.1);
    // On the inside of a hairpin that is the trail again.
    if (closest(trail.path, p).away > HALF + 0.7 && free(p, at)) posts.push(p);
  }
  return posts;
}

interface Model {
  key: string;
  group: THREE.Group;
  posts: THREE.InstancedMesh;
  spots: THREE.Vector3[];
  sign: THREE.Mesh;
  worn: THREE.Mesh;
  /** Opacity of each corner of the worn snow when fully shown. */
  full: number[];
  shown: string;
}

/** Cross-country trails: pressed tracks, posts and a sign from close by, and a dashed line from far away. */
export class TrailViews {
  readonly group = new THREE.Group();
  private readonly models = new Map<number, Model>();
  private readonly pictures = pressed();
  private readonly snow = grained(new THREE.MeshStandardMaterial({ ...onGround, polygonOffsetFactor: -3, map: this.pictures.color, bumpMap: this.pictures.high, bumpScale: RELIEF.range * SCALE, roughness: 0.7 }), { name: 'trail', look: 'snow', patch: 0.5 });
  private readonly scuffs = grained(new THREE.MeshStandardMaterial({ ...onGround, polygonOffsetFactor: -3.4, map: scuffed(), roughness: 0.9 }), { name: 'trail', look: 'snow', patch: 0.5 });
  private readonly lines = new THREE.MeshBasicMaterial({ ...onGround, polygonOffsetFactor: -4, polygonOffsetUnits: -4, map: dashes() });
  private close = false;
  private all: readonly SlopeState[] = [];
  private looked = -1;

  constructor(private readonly terrain: Terrain) {}

  /** `others` are the slopes it may cross, where no post can stand. */
  sync(trails: readonly TrailState[], others: readonly SlopeState[] = []): void {
    this.all = [...others, ...trails];
    const beside = this.all.map(s => `${s.id}:${s.width}`).join();
    const key = `${this.close}|${beside}`;
    for (const [id, model] of this.models) {
      if (model.key === key && trails.some(t => t.id === id)) continue;
      dispose(model.group);
      this.models.delete(id);
    }
    for (const trail of trails) if (!this.models.has(trail.id)) this.build(trail, key);
  }

  private build(trail: TrailState, key: string): void {
    const { terrain, close } = this;
    const { path, length, id } = trail;
    const color = new THREE.Color(SLOPE_COLORS[trail.color]);
    const white = new THREE.Color(0xffffff);
    const group = new THREE.Group();
    const offsets = across(close);
    const rails = offsets.map(o => rail(o, white, Math.abs(o) > HALF ? 0 : 1));
    const wide = (HALF + SOFT) * 2;
    const fits = (long: number) => length / Math.max(1, Math.round(length / long));
    const layer = (material: THREE.Material, above: number, order: number, texture: [number, number]) => {
      const mesh = new THREE.Mesh(strip(terrain, path, { rails, above, texture, step: close ? 1 : 7, bend: ALONG }), material);
      mesh.receiveShadow = true;
      mesh.renderOrder = order;
      group.add(mesh);
      return mesh;
    };
    // Above slopes, where they cross.
    const snow = layer(this.snow, close ? ABOVE.close + 0.002 : 1.85, 2.2, [TILE.wide, fits(TILE.long)]);
    // Beyond the last pair there are only ribs, no half of another one.
    const { uv } = snow.geometry.attributes;
    for (let i = 0; i < uv.count; i++) {
      const o = offsets[i % offsets.length];
      if (Math.abs(o) > PLAIN) uv.setX(i, (Math.sign(o) * (PLAIN - ((Math.abs(o) - PLAIN) / (HALF + SOFT - PLAIN)) * 0.3)) / TILE.wide + 0.5);
    }
    const worn = layer(this.scuffs, close ? ABOVE.close + 0.004 : 1.95, 2.4, [wide, fits(LONG)]);
    const line = new THREE.Mesh(strip(terrain, path, { rails: [rail(-DASH.wide / 2, color), rail(DASH.wide / 2, color)], above: 2.4, texture: [DASH.wide, length / Math.max(1, Math.round(length / DASH.long))] }), this.lines);
    line.renderOrder = 2.6;
    group.add(line);

    const put = (p: Point) => new THREE.Vector3(p.x * SCALE, terrain.height(p.x, p.z) * SCALE, p.z * SCALE);
    const spots = postsOf(trail, this.all).map(put);
    const hex = SLOPE_COLORS[trail.color];
    const post = close
      ? merged(painted(new THREE.CylinderGeometry(0.0022, 0.0022, 0.055, 8).translate(0, 0.0275, 0), 0x8a6a48), painted(new THREE.CylinderGeometry(0.0025, 0.0025, 0.013, 8).translate(0, 0.054, 0), hex))
      : merged(box(0.01, 0.055, 0.01, 0, 0.0275, 0, 0x8a6a48), box(0.013, 0.02, 0.013, 0, 0.062, 0, hex));
    const posts = new THREE.InstancedMesh(post, toy, Math.max(1, spots.length));
    posts.count = spots.length;
    posts.frustumCulled = false;
    group.add(posts);

    // A wooden board on two legs at the start, across the way out.
    const sign = new THREE.Mesh(
      merged(
        box(0.012, 0.15, 0.012, -0.075, 0.075, 0, 0x6e4f33), box(0.012, 0.15, 0.012, 0.075, 0.075, 0, 0x6e4f33),
        box(0.2, 0.07, 0.01, 0, 0.125, 0, 0x9a7148), box(0.2, 0.014, 0.012, 0, 0.142, 0, hex),
        box(0.1, 0.01, 0.012, -0.03, 0.12, 0, 0xf4ead8), box(0.13, 0.008, 0.012, -0.015, 0.104, 0, 0xf4ead8),
      ),
      toy,
    );
    sign.position.copy(put(beside(path, 8, -HALF - 3)));
    const [a, b] = [along(path, 0), along(path, 20)];
    sign.rotation.y = Math.atan2(a.x - b.x, a.z - b.z);
    sign.castShadow = true;
    group.add(sign);

    const { color: shade } = worn.geometry.attributes;
    this.models.set(id, { key, group, posts, spots, sign, worn, full: Array.from({ length: shade.count }, (_, i) => shade.getW(i)), shown: '' });
    this.group.add(group);
  }

  /** For someone standing on them, the ground is followed more closely and posts are thinner. */
  closeUp(on: boolean, trails: readonly TrailState[], others: readonly SlopeState[] = []): void {
    if (this.close === on) return;
    this.close = on;
    this.looked = -1e9;
    this.sync(trails, others);
  }

  /** The tracks disappear as far as each stretch is worn. */
  showWear(resort: Resort, now: number): void {
    if (Math.abs(now - this.looked) < LOOK_EVERY * 1000) return;
    this.looked = now;
    for (const trail of resort.trails) {
      const model = this.models.get(trail.id);
      if (!model) continue;
      const thin = 1 - resort.cover(trail);
      const { wear } = trail;
      const key = wear.map(w => Math.round(w * 50)).join() + Math.round(thin * 20);
      if (key === model.shown) continue;
      model.shown = key;
      const color = model.worn.geometry.attributes.color as THREE.BufferAttribute;
      const points = across(this.close).length;
      const rows = color.count / points;
      let any = false;
      for (let row = 0; row < rows; row++) {
        const f = (row / (rows - 1)) * wear.length - 0.5;
        const i = Math.floor(f);
        const [a, b] = [wear[Math.max(0, i)], wear[Math.min(wear.length - 1, i + 1)]];
        const shown = Math.min(1, Math.max((a + (b - a) * (f - i)) * 1.35, thin * 0.8));
        any ||= shown > 0.01;
        for (let k = 0; k < points; k++) color.setXYZW(row * points + k, 1 - thin * 0.28, 1 - thin * 0.42, 1 - thin * 0.62, model.full[row * points + k] * shown);
      }
      model.worn.visible = any;
      color.needsUpdate = true;
    }
  }

  /** From close by there are tracks and posts to see, from far away the dashed line. */
  update(distance: number, size: number, building: boolean, dark: number): void {
    this.lines.color.setScalar(1 - 0.6 * dark);
    this.lines.opacity = building ? 0.95 : Math.min(0.95, Math.max(0, (distance - 8) / 10));
    this.lines.visible = this.lines.opacity > 0.01;
    const matrix = new THREE.Matrix4();
    for (const { posts, spots, sign } of this.models.values()) {
      spots.forEach((p, i) => posts.setMatrixAt(i, matrix.makeScale(size, size, size).setPosition(p)));
      posts.instanceMatrix.needsUpdate = true;
      sign.scale.setScalar(size);
    }
  }
}
