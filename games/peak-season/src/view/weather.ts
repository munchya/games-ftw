import * as THREE from 'three';
import type { Sky } from '../data/weather';
import type { Terrain } from '../sim/terrain';
import { clouds } from './grain';
import type { Cannon } from './slopes';
import { SCALE } from './world';

const FLAKES = 7000;
const DROPS = 420;
/** Snow the wind blows off the highest places. */
const SUMMITS = 14;
const WISPS = 70;

/** How each kind of weather looks: gray sky, falling snow, wind, fog in the valley, how dark the shadows of clouds are and how many. */
const LOOKS: Record<Sky, { gray: number; falling: number; wind: number; fog: number; shade: number; cover: number }> = {
  sunny: { gray: 0, falling: 0, wind: 0.2, fog: 0, shade: 0.85, cover: 0.46 },
  cloudy: { gray: 0.6, falling: 0, wind: 0.5, fog: 0.7, shade: 0.8, cover: 0.62 },
  snow: { gray: 0.75, falling: 0.45, wind: 0.35, fog: 0.55, shade: 0, cover: 0.62 },
  storm: { gray: 1, falling: 1, wind: 2.6, fog: 0.2, shade: 0, cover: 0.62 },
  warm: { gray: 0.25, falling: 0, wind: 0.2, fog: 0.75, shade: 0.7, cover: 0.52 },
};

/** A soft round dot. Its pixels are counted out here: some browsers add colored noise to everything drawn on a canvas, to protect privacy. */
export function dot(): THREE.DataTexture {
  const side = 32;
  const pixels = new Uint8Array(side * side * 4).fill(255);
  for (let i = 0; i < side * side; i++) {
    const away = Math.hypot((i % side) + 0.5 - side / 2, Math.floor(i / side) + 0.5 - side / 2) / (side / 2 - 1);
    pixels[i * 4 + 3] = 255 * (away < 0.5 ? 1 - away * 0.4 : Math.max(0, 0.8 * (1 - (away - 0.5) * 2)));
  }
  const texture = new THREE.DataTexture(pixels, side, side);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/** The highest places, not too close to each other. */
function summits(terrain: Terrain): THREE.Vector3[] {
  const { heights, side, cell } = terrain;
  const step = Math.max(1, Math.round(60 / cell));
  const all: { x: number; z: number; y: number }[] = [];
  for (let row = step; row < side - step; row += step) {
    for (let col = step; col < side - step; col += step) {
      const y = heights[row * side + col];
      // Higher than everything around it: a top, or the edge of a ridge.
      const lower = [[2, 0], [-2, 0], [0, 2], [0, -2]].filter(([a, b]) => terrain.height((col + a * step) * cell, (row + b * step) * cell) < y - 6).length;
      if (lower >= 3) all.push({ x: col * cell, z: row * cell, y });
    }
  }
  const found: typeof all = [];
  for (const p of all.sort((a, b) => b.y - a.y)) {
    if (found.length === SUMMITS) break;
    if (found.every(o => Math.hypot(o.x - p.x, o.z - p.z) > 420)) found.push(p);
  }
  return found.map(({ x, y, z }) => new THREE.Vector3(x, y, z).multiplyScalar(SCALE));
}

/** How bright blown snow is. Next to someone skiing at night the sky is darker than on the map. */
export const glow = (dark: number, close: boolean): number => 1 - dark * (close ? 0.88 : 0.6);

/** Falling snow, shadows of clouds, snow blown off the peaks, and what comes out of the snow cannons. */
export class WeatherView {
  readonly group = new THREE.Group();
  gray = 0;
  falling = 0;
  wind = 0.2;
  fog = 0;
  private shade = 0;
  private readonly wisps: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private readonly peaks: THREE.Vector3[];
  private readonly flakes: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private readonly spray: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  /** Places in a box from 0 to 1, moved to wherever the camera looks. */
  private readonly places = Float32Array.from({ length: FLAKES * 3 }, () => Math.random());

  constructor(terrain: Terrain) {
    const map = dot();
    const points = (count: number, size: number) => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
      const mesh = new THREE.Points(geometry, new THREE.PointsMaterial({ color: 0xffffff, map, size, transparent: true, depthWrite: false, fog: false }));
      mesh.frustumCulled = false;
      mesh.renderOrder = 6;
      this.group.add(mesh);
      return mesh;
    };
    this.flakes = points(FLAKES, 0.1);
    this.spray = points(DROPS, 0.12);
    this.peaks = summits(terrain);
    this.wisps = points(this.peaks.length * WISPS, 0.55);
  }

  update(sky: Sky, cannons: Cannon[], blowing: boolean, camera: THREE.Camera, target: THREE.Vector3, time: number, seconds: number, dark: number, close = false): void {
    const look = LOOKS[sky];
    // Weather comes and goes slowly.
    const near = 1 - Math.exp(-seconds * 0.9);
    this.gray += (look.gray - this.gray) * near;
    this.falling += (look.falling - this.falling) * near;
    this.wind += (look.wind - this.wind) * near;

    this.fog += (look.fog - this.fog) * near;
    this.shade += (look.shade - this.shade) * near;
    clouds.value.x += seconds * (0.35 + this.wind * 0.5);
    clouds.value.y += seconds * 0.12;
    clouds.value.z = this.shade * (1 - dark);
    clouds.value.w += (look.cover - clouds.value.w) * near;

    const bright = glow(dark, false);
    this.blow(time, glow(dark, close));
    this.flakes.visible = this.falling > 0.02;
    if (this.flakes.visible) {
      // Skiing through it, every flake counts; from above only the many.
      const side = Math.max(close ? 0.9 : 8, camera.position.distanceTo(target) * 1.5);
      const { places } = this;
      const position = this.flakes.geometry.attributes.position as THREE.BufferAttribute;
      const middle = camera.position.clone().lerp(target, 0.45);
      // Fixed in the world, so the snow doesn't move along with the camera.
      const wrap = (v: number, center: number) => center + ((((v * side - center) % side) + side * 1.5) % side) - side / 2;
      const count = Math.floor(FLAKES * Math.min(1, this.falling * 1.1));
      for (let i = 0; i < count; i++) {
        const k = i * 3;
        const speed = 0.05 + places[k + 1] * 0.03;
        places[k] = (places[k] + (this.wind * 0.06 * seconds * 8) / side + 1) % 1;
        places[k + 1] = (places[k + 1] - (speed * seconds * 14 * (0.6 + this.falling)) / side + 1) % 1;
        const sway = Math.sin(time * 1.3 + i) * 0.05;
        position.setXYZ(i, wrap(places[k], middle.x) + sway, wrap(places[k + 1], middle.y), wrap(places[k + 2], middle.z));
      }
      position.needsUpdate = true;
      this.flakes.geometry.setDrawRange(0, count);
      this.flakes.material.size = 0.0058 * side;
      this.flakes.material.opacity = 0.9;
      this.flakes.material.color.setScalar(bright);
    }

    this.spray.visible = blowing && cannons.length > 0;
    if (!this.spray.visible) return;
    const position = this.spray.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < DROPS; i++) {
      const { at, turn } = cannons[i % cannons.length];
      const age = (time * 0.55 + i * 0.6180339) % 1;
      const spread = (((i * 0.754877) % 1) - 0.5) * 0.9;
      const out = age * 0.42;
      position.setXYZ(i, at.x + Math.sin(turn + spread * 0.5) * out, at.y + age * 0.2 - age * age * 0.32 + spread * 0.03, at.z + Math.cos(turn + spread * 0.5) * out);
    }
    position.needsUpdate = true;
    this.spray.material.opacity = 0.55;
    this.spray.material.color.setScalar(bright);
  }

  /** Long veils of snow from the peaks, in gusts. */
  private blow(time: number, bright: number): void {
    const position = this.wisps.geometry.attributes.position as THREE.BufferAttribute;
    const strong = Math.min(1, this.wind);
    this.peaks.forEach((peak, p) => {
      const gust = 0.55 + 0.45 * Math.sin(time * 0.5 + p * 2.1);
      for (let i = 0; i < WISPS; i++) {
        const own = (i * 0.754877 + p * 0.31) % 1;
        const age = (time * (0.16 + strong * 0.12) + i * 0.6180339) % 1;
        const out = age * (1.6 + strong * 2.4) * (0.6 + gust * 0.6);
        // Thin at the peak, wider and lower farther out.
        const wide = (own - 0.5) * (0.35 + age * 0.9);
        position.setXYZ(p * WISPS + i, peak.x + out, peak.y + 0.12 + age * 0.5 * gust + Math.sin(time * 1.4 + i) * 0.04 * age - age * age * 0.5 + (((i * 0.569) % 1) - 0.5) * 0.18 * age, peak.z + out * 0.3 + wide);
      }
    });
    position.needsUpdate = true;
    this.wisps.material.opacity = 0.2 + strong * 0.25;
    this.wisps.material.color.setScalar(bright);
  }
}
