import * as THREE from 'three';
import type { Sky } from '../data/weather';
import type { Cannon } from './slopes';

const FLAKES = 7000;
const DROPS = 420;

/** How each kind of weather looks: gray sky, falling snow and wind. */
const LOOKS: Record<Sky, { gray: number; falling: number; wind: number }> = {
  sunny: { gray: 0, falling: 0, wind: 0.2 },
  cloudy: { gray: 0.6, falling: 0, wind: 0.3 },
  snow: { gray: 0.75, falling: 0.45, wind: 0.35 },
  storm: { gray: 1, falling: 1, wind: 2.6 },
  warm: { gray: 0.25, falling: 0, wind: 0.2 },
};

/** A soft round dot. */
function dot(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const c = canvas.getContext('2d')!;
  const shade = c.createRadialGradient(16, 16, 1, 16, 16, 15);
  shade.addColorStop(0, '#ffffffff');
  shade.addColorStop(0.5, '#ffffffcc');
  shade.addColorStop(1, '#ffffff00');
  c.fillStyle = shade;
  c.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(canvas);
}

/** Falling snow, and what comes out of the snow cannons. */
export class WeatherView {
  readonly group = new THREE.Group();
  gray = 0;
  falling = 0;
  wind = 0.2;
  private readonly flakes: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private readonly spray: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  /** Places in a box from 0 to 1, moved to wherever the camera looks. */
  private readonly places = Float32Array.from({ length: FLAKES * 3 }, () => Math.random());

  constructor() {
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
  }

  update(sky: Sky, cannons: Cannon[], blowing: boolean, camera: THREE.Camera, target: THREE.Vector3, time: number, seconds: number, dark: number): void {
    const look = LOOKS[sky];
    // Weather comes and goes slowly.
    const near = 1 - Math.exp(-seconds * 0.9);
    this.gray += (look.gray - this.gray) * near;
    this.falling += (look.falling - this.falling) * near;
    this.wind += (look.wind - this.wind) * near;

    const bright = 1 - dark * 0.6;
    this.flakes.visible = this.falling > 0.02;
    if (this.flakes.visible) {
      const side = Math.max(8, camera.position.distanceTo(target) * 1.5);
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
}
