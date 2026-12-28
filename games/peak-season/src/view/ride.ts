import * as THREE from 'three';
import type { Ride } from '../sim/ride';
import type { Terrain } from '../sim/terrain';
import { BOARDERS, Crowd, FIGURES, SLEDGER } from './figures';
import { onGround } from './strips';
import { dot } from './weather';
import { dispose, SCALE } from './world';

export type Gear = 'skis' | 'board' | 'sledge';

/** How large people, chairs and poles are while the player skis. Seen from above they are drawn much larger than life. */
export const CLOSE = 0.42;
/** Trees and rocks shrink to this, for the same reason. */
export const TREES = 0.55;

const JACKET = new THREE.Color(0xf25c1f);
const FLAKES = 420;
const LIFE = 0.75;

/** The player on the mountain, with the snow thrown up in turns. */
export class RideView {
  readonly group = new THREE.Group();
  private readonly poses: Record<'up' | 'low', Crowd>;
  private readonly shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: dot(), color: 0x2c4470, transparent: true, opacity: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }),
  );
  private readonly snow: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private readonly flakes = Array.from({ length: FLAKES }, () => ({ at: new THREE.Vector3(0, -99, 0), drift: new THREE.Vector3(), age: LIFE }));
  private next = 0;
  private yaw = 0;
  private side = 1;
  private readonly eye = new THREE.Vector3();
  private readonly aim = new THREE.Vector3();
  private way = 0;
  private started = false;

  constructor(
    private readonly terrain: Terrain,
    gear: Gear,
  ) {
    const up = new Crowd(gear === 'board' ? BOARDERS.ride : gear === 'sledge' ? SLEDGER : FIGURES.ski, 1);
    this.poses = { up, low: gear === 'skis' ? new Crowd(FIGURES.tuck, 1) : up };
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(FLAKES * 3), 3));
    this.snow = new THREE.Points(geometry, new THREE.PointsMaterial({ color: 0xf6faff, map: dot(), size: 0.0105, transparent: true, opacity: 0.75, depthWrite: false }));
    this.snow.frustumCulled = false;
    this.snow.renderOrder = 5;
    this.shadow.renderOrder = 4;
    this.group.add(...new Set([up, this.poses.low].flatMap(c => c.meshes)), this.shadow, this.snow);
  }

  /** The surface people stand on: groomed snow lies a bit above the ground. */
  private lift(ride: Ride): number {
    return 0.1 + ride.ground.onSlope * 1.6;
  }

  update(ride: Ride, seconds: number, dark: number): void {
    const { terrain } = this;
    const { x, z, heading, speed } = ride;
    const lift = this.lift(ride);
    const shake = ride.air || ride.fallen > 0 ? 0 : ride.ground.bumps * Math.min(1, speed / 12) * 0.22;
    const y = ride.y + lift + Math.sin(ride.time * 31) * shake;
    // Stopping means turning the skis across.
    if (Math.abs(ride.edge) > 0.15) this.side = -Math.sign(ride.edge);
    const across = ride.braking ? this.side * 1.05 : 0;
    this.yaw += (across - this.yaw) * (1 - Math.exp(-seconds * 9));
    const angle = heading + this.yaw;
    const d = 5;
    const slant = (a: number) => Math.atan2(terrain.height(x - Math.sin(a) * d, z - Math.cos(a) * d) - terrain.height(x + Math.sin(a) * d, z + Math.cos(a) * d), 2 * d);
    let roll = ride.edge * Math.min(1, speed / 14) * 0.62 + (ride.braking ? this.side * 0.3 : 0);
    let turned = angle;
    let pitch = ride.air ? Math.max(-0.2, Math.min(0.5, -ride.vy * 0.03)) : ride.ramp > 0.2 ? -Math.atan2(ride.vy, Math.max(4, speed)) : slant(angle);
    let up = 0;
    if (ride.fallen > 0) {
      const lying = Math.min(1, ride.fallen / 0.6) * Math.min(1, (2.1 - ride.fallen) / 0.25);
      roll = lying * 1.45;
      turned += lying * 2;
      pitch *= 1 - lying;
      up = lying * 0.5;
    }
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y + up, z).multiplyScalar(SCALE),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, turned, roll, 'YXZ')),
      new THREE.Vector3(CLOSE, CLOSE, CLOSE),
    );
    const pose = ride.tucked ? this.poses.low : this.poses.up;
    for (const crowd of new Set(Object.values(this.poses))) {
      crowd.begin(CLOSE);
      if (crowd === pose) crowd.add(matrix, JACKET, 1);
      crowd.end();
    }
    const level = terrain.height(x, z) + ride.ramp;
    const high = Math.max(0, ride.y - level);
    this.shadow.position.set(x * SCALE, (level + lift + 0.12) * SCALE, z * SCALE);
    this.shadow.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(terrain.height(x - d, z) - terrain.height(x + d, z), 2 * d, terrain.height(x, z - d) - terrain.height(x, z + d)).normalize());
    this.shadow.scale.setScalar(0.034 / (1 + high * 0.08));
    this.shadow.material.opacity = (0.42 / (1 + high * 0.25)) * (1 - dark * 0.6);
    this.throwSnow(ride, seconds, lift);
    this.snow.material.color.setScalar(1 - dark * 0.55);
  }

  private throwSnow(ride: Ride, seconds: number, lift: number): void {
    const { ground, speed, edge, heading } = ride;
    let many = 0;
    if (!ride.air) {
      many = Math.min(5, ride.skid * 0.9 + Math.abs(edge) * speed * 0.06) + ground.soft * speed * 0.14 + (ride.braking ? Math.min(8, speed * 0.7) : 0);
      if (ride.fallen > 1.3) many += 7;
      if (ground.friction > 0.2) many = 0;
    }
    many *= seconds * 60;
    if (ride.thump > 3) {
      many += Math.min(60, ride.thump * 6);
      ride.thump = 0;
    }
    const [fx, fz] = [Math.sin(heading), Math.cos(heading)];
    // Snow flies to the outside of the turn, which is where the skis push.
    const out = Math.abs(edge) > 0.1 ? Math.sign(edge) : 0;
    const count = Math.floor(many) + (Math.random() < many % 1 ? 1 : 0);
    for (let i = 0; i < count; i++) {
      const flake = this.flakes[(this.next = (this.next + 1) % FLAKES)];
      const spread = () => Math.random() - 0.5;
      const back = Math.random() * 2.4;
      flake.age = Math.random() * 0.15;
      flake.at.set(ride.x - fx * back + spread() * 1.6, ride.y + lift + 0.2 + Math.random() * 0.5, ride.z - fz * back + spread() * 1.6);
      const push = 1.5 + Math.random() * (1.5 + speed * 0.16);
      flake.drift.set(ride.vx * 0.35 + fz * out * push + spread() * 2.5, 1.2 + Math.random() * (1.4 + speed * 0.12), ride.vz * 0.35 - fx * out * push + spread() * 2.5);
    }
    const position = this.snow.geometry.attributes.position as THREE.BufferAttribute;
    this.flakes.forEach((flake, i) => {
      flake.age += seconds;
      if (flake.age < LIFE) {
        flake.at.addScaledVector(flake.drift, seconds);
        flake.drift.y -= 7 * seconds;
        position.setXYZ(i, flake.at.x * SCALE, flake.at.y * SCALE, flake.at.z * SCALE);
      } else position.setXYZ(i, 0, -99, 0);
    });
    position.needsUpdate = true;
  }

  /** Behind the skier and a bit above, looking where they go. */
  camera(ride: Ride, seconds: number): { eye: THREE.Vector3; aim: THREE.Vector3; roll: number; wide: number } {
    const { terrain } = this;
    const { speed } = ride;
    const going = speed > 3 && ride.fallen <= 0 ? Math.atan2(ride.vx, ride.vz) : ride.heading;
    if (!this.started) this.way = going;
    const turn = Math.atan2(Math.sin(going - this.way), Math.cos(going - this.way));
    this.way += turn * (1 - Math.exp(-seconds * 3.6));
    const [fx, fz] = [Math.sin(this.way), Math.cos(this.way)];
    const back = 12.5 + speed * 0.1;
    const from = { x: ride.x - fx * back, z: ride.z - fz * back };
    const lift = this.lift(ride);
    // Never inside the hill, not even with a ridge between the camera and the skier.
    const over = Math.max(...[0, 0.35, 0.7].map(f => terrain.height(from.x + fx * back * f, from.z + fz * back * f) + lift + 3 - f * 2));
    const eye = new THREE.Vector3(from.x, Math.max(ride.y + lift + 6.2, over), from.z).multiplyScalar(SCALE);
    const aim = new THREE.Vector3(ride.x + fx * 9, ride.y + lift + 2.2 - Math.min(4, Math.max(-2, -ride.vy * 0.25)), ride.z + fz * 9).multiplyScalar(SCALE);
    const near = this.started ? 1 - Math.exp(-seconds * 14) : 1;
    // Sideways and ahead it stays with the skier; only bumps are smoothed away.
    this.eye.set(eye.x, this.eye.y + (eye.y - this.eye.y) * near, eye.z);
    this.aim.set(aim.x, this.aim.y + (aim.y - this.aim.y) * near, aim.z);
    this.started = true;
    return { eye: this.eye, aim: this.aim, roll: ride.edge * Math.min(1, speed / 20) * 0.055, wide: 58 + Math.min(20, speed * 0.5) };
  }

  end(): void {
    for (const mesh of new Set(Object.values(this.poses).flatMap(c => c.meshes))) mesh.dispose();
    this.group.removeFromParent();
    this.shadow.geometry.dispose();
    this.snow.geometry.dispose();
  }
}

const POINTS = 7000;
/** Meters between two points of a track. */
const STEP = 1.6;

/** Two grooves with bright edges. */
function grooves(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 4;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#c3d3ec55';
  c.fillRect(6, 0, 52, 4);
  for (const x of [14, 38]) {
    c.fillStyle = '#ffffff';
    c.fillRect(x - 3, 0, 18, 4);
    c.fillStyle = '#9fb4da';
    c.fillRect(x, 0, 10, 4);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** The player's own tracks. They stay until new snow covers them or a groomer passes. */
export class TrailView {
  readonly group = new THREE.Group();
  private readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly slope = new Uint8Array(POINTS);
  private used = 0;
  private last: { x: number; z: number } | null = null;
  private fresh = 0;
  private covered = 0;

  constructor(private readonly terrain: Terrain) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(POINTS * 6), 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(POINTS * 6).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(POINTS * 8).fill(1), 4));
    geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(POINTS * 4).map((_, i) => (i % 4 === 2 ? 1 : 0)), 2));
    const index: number[] = [];
    for (let i = 1; i < POINTS; i++) {
      const [a, b] = [i * 2 - 2, i * 2];
      index.push(a, a + 1, b, b, a + 1, b + 1);
    }
    geometry.setIndex(index);
    geometry.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ ...onGround, polygonOffsetFactor: -5, polygonOffsetUnits: -5, map: grooves(), roughness: 0.9, side: THREE.DoubleSide }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.group.add(this.mesh);
  }

  /** Lifts the pen, so the next ride isn't joined to this one. */
  pause(): void {
    if (this.last) this.point(this.last, 0, 1, 0, 0);
    this.last = null;
  }

  draw(ride: Ride): void {
    if (ride.air || ride.fallen > 0) return this.pause();
    if (this.last && Math.hypot(ride.x - this.last.x, ride.z - this.last.z) < STEP) return;
    // Along the way they went, not where the skis point.
    const way = ride.speed > 2 ? Math.atan2(ride.vx, ride.vz) : ride.heading;
    const [fx, fz] = [Math.sin(way), Math.cos(way)];
    const { onSlope, soft } = ride.ground;
    if (!this.last) this.point(ride, fx, fz, 0, onSlope);
    this.last = { x: ride.x, z: ride.z };
    this.point(ride, fx, fz, 0.45 + soft * 0.5, onSlope, 1 + soft * 0.35 + Math.min(0.8, ride.skid * 0.12));
  }

  private point({ x, z }: { x: number; z: number }, fx: number, fz: number, alpha: number, onSlope: number, half = 1): void {
    if (this.used >= POINTS) this.forget(POINTS / 4);
    const { position, color } = this.mesh.geometry.attributes as Record<string, THREE.BufferAttribute>;
    const i = this.used++;
    [-1, 1].forEach((side, k) => {
      const [px, pz] = [x + fz * side * half, z - fx * side * half];
      position.setXYZ(i * 2 + k, px * SCALE, (this.terrain.height(px, pz) + 0.12 + onSlope * 1.62) * SCALE, pz * SCALE);
      color.setW(i * 2 + k, alpha);
    });
    this.slope[i] = onSlope > 0.5 ? 1 : 0;
    position.needsUpdate = color.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, Math.max(0, this.used - 1) * 6);
  }

  /** The oldest part goes when there is no more room. */
  private forget(count: number): void {
    const { position, color } = this.mesh.geometry.attributes as Record<string, THREE.BufferAttribute>;
    position.array.copyWithin(0, count * 6);
    color.array.copyWithin(0, count * 8);
    this.slope.copyWithin(0, count);
    this.used -= count;
  }

  /** From high above only darker tracks can be seen. */
  closeUp(on: boolean): void {
    this.mesh.material.color.set(on ? 0xffffff : 0x7f9ad0);
  }

  /** New snow slowly fills the tracks, and groomers clear those on slopes. */
  age(fresh: number, grooming: boolean): void {
    this.covered += Math.max(0, fresh - this.fresh);
    this.fresh = fresh;
    if (this.used === 0) {
      this.covered = 0;
      return;
    }
    if (this.covered < 1 && !grooming) return;
    const color = this.mesh.geometry.attributes.color as THREE.BufferAttribute;
    const left = Math.exp(-this.covered / 9);
    let any = false;
    for (let i = 0; i < this.used * 2; i++) {
      const w = grooming && this.slope[i >> 1] ? 0 : color.getW(i) * left;
      color.setW(i, w);
      any ||= w > 0.03;
    }
    this.covered = 0;
    if (!any && !this.last) this.used = 0;
    color.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, Math.max(0, this.used - 1) * 6);
  }

  end(): void {
    dispose(this.group);
  }
}

/** Sledges have their own runs, which are too narrow for skis. */
export const gearFor = (use: string): Gear[] => (use === 'sledge' ? ['sledge'] : ['skis', 'board']);
