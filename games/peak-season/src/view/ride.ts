import * as THREE from 'three';
import type { Ride } from '../sim/ride';
import type { Terrain } from '../sim/terrain';
import { Crowd, SLEDGER } from './figures';
import { type Clothes, Riders } from './riders';
import { LIFE } from './skiers';
import { ABOVE } from './slopes';
import { onGround } from './strips';
import { dot } from './weather';
import { dispose, SCALE } from './world';

export type Gear = 'skis' | 'board' | 'sledge';

/** How large people, chairs and poles are while the player skis: about as large as in real life. Seen from above they are drawn much larger. */
export const CLOSE = 0.2;
/** Trees and rocks shrink to this, for the same reason. */
export const TREES = 0.5;

const JACKET = new THREE.Color(0xf4511e);
/** Most people with joints at once. */
const CROWDED = 90;

const GRAINS = 2600;
/** Snow in the air: hard grains that fall quickly, and soft clouds that hang behind. */
class Spray {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly grains = Array.from({ length: GRAINS }, () => ({ x: 0, y: -9999, z: 0, vx: 0, vy: 0, vz: 0, age: 9, life: 1, size: 0, soft: false }));
  private next = 0;

  constructor() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(GRAINS * 3), 3));
    geometry.setAttribute('look', new THREE.BufferAttribute(new Float32Array(GRAINS * 2), 2));
    this.points = new THREE.Points(
      geometry,
      new THREE.ShaderMaterial({
        uniforms: { map: { value: dot() }, tall: { value: 800 }, light: { value: 1 } },
        vertexShader: `attribute vec2 look; uniform float tall; varying float vShow;
          void main() { vShow = look.y; vec4 seen = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * seen; gl_PointSize = min(look.x * tall * projectionMatrix[1][1] * 0.5 / max(0.001, -seen.z), 260.0); }`,
        fragmentShader: `uniform sampler2D map; uniform float light; varying float vShow;
          void main() { float a = texture2D(map, gl_PointCoord).a * vShow; if (a < 0.004) discard; gl_FragColor = vec4(mix(vec3(0.80, 0.87, 0.97), vec3(1.0), 1.0 - gl_PointCoord.y) * mix(vec3(0.34, 0.42, 0.66), vec3(1.0), light), a); }`,
        transparent: true,
        depthWrite: false,
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    const size = new THREE.Vector2();
    this.points.onBeforeRender = renderer => {
      this.points.material.uniforms.tall.value = renderer.getDrawingBufferSize(size).y;
    };
  }

  /** Meters and meters per second. */
  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, soft: boolean): void {
    this.next = (this.next + 1) % GRAINS;
    Object.assign(this.grains[this.next], { x, y, z, vx, vy, vz, age: 0, soft, life: soft ? 0.7 + Math.random() * 0.8 : 0.4 + Math.random() * 0.55, size: soft ? 0.5 + Math.random() * 0.7 : 0.035 + Math.random() * 0.075 });
  }

  update(seconds: number, dark: number): void {
    const { position, look } = this.points.geometry.attributes as Record<string, THREE.BufferAttribute>;
    const drag = Math.exp(-seconds * 2.6);
    this.grains.forEach((g, i) => {
      if (g.age >= g.life) return void look.setXY(i, 0, 0);
      g.age += seconds;
      g.x += g.vx * seconds;
      g.y += g.vy * seconds;
      g.z += g.vz * seconds;
      g.vy -= (g.soft ? 1.2 : 9) * seconds;
      if (g.soft) [g.vx, g.vz] = [g.vx * drag, g.vz * drag];
      const f = Math.min(1, g.age / g.life);
      position.setXYZ(i, g.x * SCALE, g.y * SCALE, g.z * SCALE);
      look.setXY(i, g.size * (g.soft ? 0.6 + f * 1.7 : 1) * SCALE, g.soft ? 0.34 * (1 - f) * Math.min(1, f * 9) : 0.95 * (1 - f * f));
    });
    position.needsUpdate = look.needsUpdate = true;
    this.points.material.uniforms.light.value = 1 - dark;
  }
}

/** Ice in the air, which turns into streaks when someone is fast. */
const STREAKS = 260;
/** Meters along the box around the camera that it fills. */
const BOX = 26;

/** The player on the mountain, with the snow thrown up in turns. */
export class RideView {
  readonly group = new THREE.Group();
  /** Everyone close by, and the player, too. */
  readonly riders = new Riders(CROWDED);
  private readonly sledge = new Crowd(SLEDGER, 1);
  private readonly spray = new Spray();
  private readonly streaks: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  private readonly places = Float32Array.from({ length: STREAKS * 3 }, () => Math.random() * BOX);
  private low = 0;
  private lean = 0;
  private air = 0;
  /** How far the arms are in the pose for pushing, and how far back they are. */
  private poling = 0;
  private stroke = 0;
  private yaw = 0;
  private side = 1;
  private readonly eye = new THREE.Vector3();
  private readonly aim = new THREE.Vector3();
  private way = 0;
  private wide = 62;
  private started = false;

  constructor(
    private readonly terrain: Terrain,
    private readonly gear: Gear,
    private readonly clothes: Clothes,
  ) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(STREAKS * 6), 3));
    // Each streak fades toward its end.
    geometry.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: STREAKS * 8 }, (_, i) => (i % 8 === 7 ? 0 : 1)), 4));
    this.streaks = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false }));
    this.streaks.frustumCulled = false;
    this.streaks.renderOrder = 7;
    for (const mesh of this.sledge.meshes) mesh.castShadow = true;
    this.group.add(...this.riders.meshes, ...this.sledge.meshes, this.spray.points, this.streaks);
  }

  /** The surface people stand on: groomed snow lies a bit above the ground, and skis sink into powder. */
  private lift(ride: Ride): number {
    return 0.03 + ride.ground.onSlope * (ABOVE.close + 0.02) - ride.ground.soft * 0.07;
  }

  /** `others` draws everyone else, once the player is in place. */
  update(ride: Ride, seconds: number, dark: number, others: () => void): void {
    const { terrain } = this;
    const { x, z, heading, speed } = ride;
    const lift = this.lift(ride);
    const shake = ride.air || ride.fallen > 0 ? 0 : (ride.ground.bumps * 0.09 + 0.012) * Math.min(1, speed / 14);
    const y = ride.y + lift + Math.sin(ride.time * 37) * shake;
    // Stopping means turning the skis across.
    if (Math.abs(ride.edge) > 0.15) this.side = -Math.sign(ride.edge);
    const near = (rate: number) => 1 - Math.exp(-seconds * rate);
    this.yaw += ((ride.braking ? this.side * 1.05 : 0) - this.yaw) * near(9);
    this.low += ((ride.tucked ? 1 : ride.stroke !== null ? 0.12 + ride.stroke * 0.5 : ride.braking ? 0.42 : 0.16 + Math.abs(ride.edge) * 0.2 + ride.ground.bumps * 0.15) - this.low) * near(7);
    this.air += ((ride.air && ride.y - terrain.height(x, z) - ride.ramp > 0.35 ? 1 : 0) - this.air) * near(8);
    this.poling += ((ride.stroke === null || ride.air || ride.fallen > 0 ? 0 : 1) - this.poling) * near(8);
    this.stroke += ((ride.stroke ?? 0) - this.stroke) * near(30);
    this.lean += (ride.edge * Math.min(1, speed / 15) * 0.8 + (ride.braking ? this.side * 0.34 : 0) - this.lean) * near(14);
    const angle = heading + this.yaw;
    const d = 3;
    const slant = (a: number) => Math.atan2(terrain.height(x - Math.sin(a) * d, z - Math.cos(a) * d) - terrain.height(x + Math.sin(a) * d, z + Math.cos(a) * d), 2 * d);
    let turned = angle;
    let pitch = ride.air ? Math.max(-0.2, Math.min(0.5, -ride.vy * 0.03)) : ride.ramp > 0.2 ? -Math.atan2(ride.vy, Math.max(4, speed)) : slant(angle);
    let [roll, up] = [0, 0];
    if (ride.fallen > 0) {
      const lying = Math.min(1, ride.fallen / 0.6) * Math.min(1, (2.1 - ride.fallen) / 0.25);
      roll = lying * 1.45;
      turned += lying * 2;
      pitch *= 1 - lying;
      up = lying * 0.2;
    }
    const sledge = this.gear === 'sledge';
    if (sledge) roll += this.lean * 0.4;
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y + up, z).multiplyScalar(SCALE),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, turned, roll, 'YXZ')),
      new THREE.Vector3().setScalar(sledge ? CLOSE : LIFE),
    );
    this.sledge.begin(CLOSE);
    this.riders.begin();
    if (this.gear === 'sledge') this.sledge.add(matrix, JACKET, 1);
    else this.riders.add(matrix, { gear: this.gear, low: this.low, lean: ride.fallen > 0 ? 0 : this.lean, air: Math.max(this.air, ride.fallen > 0 ? 0.8 : 0), time: ride.time, stroke: this.stroke, poling: this.poling < 0.02 ? 0 : this.poling }, this.clothes);
    others();
    this.sledge.end();
    this.riders.end();
    this.throwSnow(ride, seconds, lift);
    this.spray.update(seconds, dark);
  }

  private throwSnow(ride: Ride, seconds: number, lift: number): void {
    const { ground, speed, edge, heading } = ride;
    let many = 0;
    if (!ride.air) {
      many = Math.min(9, ride.skid * 1.1 + Math.abs(edge) * speed * 0.17) + ground.soft * speed * 0.3 + (ride.braking ? Math.min(16, speed) : 0) + speed * 0.02;
      if (ride.fallen > 1.3) many += 14;
      if (ground.friction > 0.2) many = 0;
    }
    many *= seconds * 60;
    if (ride.thump > 3) {
      many += Math.min(110, ride.thump * 10);
      ride.thump = 0;
    }
    const [fx, fz] = [Math.sin(heading), Math.cos(heading)];
    // Snow flies to the outside of the turn, which is where the skis push.
    const out = Math.abs(edge) > 0.1 ? Math.sign(edge) : 0;
    const count = Math.floor(many) + (Math.random() < many % 1 ? 1 : 0);
    for (let i = 0; i < count; i++) {
      const spread = () => Math.random() - 0.5;
      const back = Math.random() * 1.1;
      const push = 1 + Math.random() * (1.5 + speed * 0.2);
      this.spray.add(
        ride.x - fx * back + spread() * 0.7, ride.y + lift + 0.05 + Math.random() * 0.15, ride.z - fz * back + spread() * 0.7,
        ride.vx * 0.45 + fz * out * push + spread() * 1.8, 0.6 + Math.random() * (1.2 + speed * 0.1), ride.vz * 0.45 - fx * out * push + spread() * 1.8, Math.random() < 0.16,
      );
    }
  }

  /** Snow from someone else's turn. */
  other(x: number, z: number, outX: number, outZ: number, strong: number, seconds: number): void {
    if (Math.random() > strong * seconds * 14) return;
    const spread = () => Math.random() - 0.5;
    const y = this.terrain.height(x, z) + ABOVE.close + 0.1;
    this.spray.add(x + spread() * 0.6, y, z + spread() * 0.6, -outX * 2.5 + spread() * 2, 0.8 + Math.random() * 1.6, -outZ * 2.5 + spread() * 2, Math.random() < 0.3);
  }

  /** Behind the skier and a bit above, looking where they go. Close to the ground, because that is where speed can be felt. */
  camera(ride: Ride, seconds: number): { eye: THREE.Vector3; aim: THREE.Vector3; roll: number; wide: number } {
    const { terrain } = this;
    const { speed } = ride;
    const going = speed > 3 && ride.fallen <= 0 ? Math.atan2(ride.vx, ride.vz) : ride.heading;
    if (!this.started) this.way = going;
    const turn = Math.atan2(Math.sin(going - this.way), Math.cos(going - this.way));
    this.way += turn * (1 - Math.exp(-seconds * 4.5));
    const [fx, fz] = [Math.sin(this.way), Math.cos(this.way)];
    const fast = Math.min(1, speed / 38);
    const back = 5.6 - fast * 0.7;
    const from = { x: ride.x - fx * back, z: ride.z - fz * back };
    const lift = this.lift(ride);
    // Never inside the hill, not even with a ridge between the camera and the skier.
    const over = Math.max(...[0, 0.35, 0.7].map(f => terrain.height(from.x + fx * back * f, from.z + fz * back * f) + lift + 1.25 - f));
    const eye = new THREE.Vector3(from.x, Math.max(ride.y + lift + 2.45 - fast * 0.4, over), from.z).multiplyScalar(SCALE);
    const aim = new THREE.Vector3(ride.x + fx * 7, ride.y + lift + 1.15 - Math.min(3.4, Math.max(-1.5, -ride.vy * 0.2)), ride.z + fz * 7).multiplyScalar(SCALE);
    const near = this.started ? 1 - Math.exp(-seconds * 13) : 1;
    // Sideways and ahead it stays with the skier; only bumps are smoothed away.
    this.eye.set(eye.x, this.eye.y + (eye.y - this.eye.y) * near, eye.z);
    this.aim.set(aim.x, this.aim.y + (aim.y - this.aim.y) * near, aim.z);
    // The faster, the wider the view, and the more the wind shakes it.
    this.wide += (60 + fast ** 1.15 * 36 - this.wide) * (this.started ? 1 - Math.exp(-seconds * 3) : 1);
    this.started = true;
    const tremble = fast * fast * (ride.air ? 0.2 : 1) * 0.0003 * (1 + ride.ground.bumps);
    const shaken = this.aim.clone().add(new THREE.Vector3(Math.sin(ride.time * 41), Math.sin(ride.time * 53 + 1), Math.sin(ride.time * 47 + 2)).multiplyScalar(tremble));
    this.rush(ride, fast);
    return { eye: this.eye, aim: shaken, roll: ride.edge * Math.min(1, speed / 22) * 0.12, wide: this.wide };
  }

  private rush(ride: Ride, fast: number): void {
    const { streaks, places, eye } = this;
    const show = Math.max(0, (fast - 0.3) / 0.7);
    streaks.visible = show > 0.01;
    if (!streaks.visible) return;
    streaks.material.opacity = show * 0.55;
    const position = streaks.geometry.attributes.position as THREE.BufferAttribute;
    const middle = [eye.x / SCALE + Math.sin(this.way) * BOX * 0.42, eye.y / SCALE + 1, eye.z / SCALE + Math.cos(this.way) * BOX * 0.42];
    const long = 0.02 + fast * 0.022;
    for (let i = 0; i < STREAKS; i++) {
      const [x, y, z] = middle.map((m, k) => m + ((((places[i * 3 + k] - m) % BOX) + BOX) % BOX) - BOX / 2);
      position.setXYZ(i * 2, x * SCALE, y * SCALE, z * SCALE);
      position.setXYZ(i * 2 + 1, (x + ride.vx * long) * SCALE, (y + ride.vy * long * 0.6) * SCALE, (z + ride.vz * long) * SCALE);
    }
    position.needsUpdate = true;
  }

  end(): void {
    this.group.removeFromParent();
    this.riders.dispose();
    for (const mesh of this.sledge.meshes) mesh.dispose();
    for (const part of [this.spray.points, this.streaks]) {
      part.geometry.dispose();
      part.material.dispose();
    }
  }
}

const POINTS = 12_000;
/** Meters between two points of a track. */
const STEP = 0.9;

/** What each gear leaves behind: two grooves with bright edges, or the single wide one of a snowboard. */
function grooves(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 32;
  const c = canvas.getContext('2d')!;
  for (const [x, wide, top] of [[30, 16, 0], [82, 16, 0], [38, 52, 16]]) {
    c.fillStyle = '#ffffff';
    c.fillRect(x - 5, top, wide + 10, 16);
    c.fillStyle = '#d0dcf0';
    c.fillRect(x, top, wide, 16);
    c.fillStyle = '#a9bde0';
    c.fillRect(x, top, 5, 16);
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
  /** Where each point is, which way it runs and how wide it is, to draw it again for another distance. */
  private readonly marks = new Float32Array(POINTS * 6);
  /** Whether the tracks are those of a snowboard. */
  board = false;
  private close = false;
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
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
    geometry.setIndex(index);
    geometry.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ ...onGround, polygonOffsetFactor: -5, polygonOffsetUnits: -5, map: grooves(), roughness: 0.9 }));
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
    this.point(ride, fx, fz, 0.75 + soft * 0.2, onSlope, 1 + soft * 0.35 + Math.min(0.8, ride.skid * 0.12));
  }

  private point({ x, z }: { x: number; z: number }, fx: number, fz: number, alpha: number, onSlope: number, half = 1): void {
    if (this.used >= POINTS) this.forget(POINTS / 4);
    const { position, color } = this.mesh.geometry.attributes as Record<string, THREE.BufferAttribute>;
    const i = this.used++;
    this.marks.set([x, z, fx, fz, half, onSlope], i * 6);
    this.place(i);
    color.setW(i * 2, alpha);
    color.setW(i * 2 + 1, alpha);
    const uv = this.mesh.geometry.attributes.uv as THREE.BufferAttribute;
    for (const k of [0, 1]) uv.setY(i * 2 + k, this.board ? 0.25 : 0.75);
    uv.needsUpdate = true;
    this.slope[i] = onSlope > 0.5 ? 1 : 0;
    position.needsUpdate = color.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, Math.max(0, this.used - 1) * 6);
  }

  /** Close up tracks are as wide as skis; from above nobody could see that. */
  private place(i: number): void {
    const position = this.mesh.geometry.attributes.position as THREE.BufferAttribute;
    const [x, z, fx, fz, half, onSlope] = this.marks.subarray(i * 6, i * 6 + 6);
    const [wide, above] = this.close ? [half * 0.36, 0.03 + onSlope * (ABOVE.close + 0.02)] : [half, 0.12 + onSlope * (ABOVE.far + 0.02)];
    [-1, 1].forEach((side, k) => {
      const [px, pz] = [x + fz * side * wide, z - fx * side * wide];
      position.setXYZ(i * 2 + k, px * SCALE, (this.terrain.height(px, pz) + above) * SCALE, pz * SCALE);
    });
  }

  /** The oldest part goes when there is no more room. */
  private forget(count: number): void {
    const { position, color } = this.mesh.geometry.attributes as Record<string, THREE.BufferAttribute>;
    position.array.copyWithin(0, count * 6);
    color.array.copyWithin(0, count * 8);
    this.mesh.geometry.attributes.uv.array.copyWithin(0, count * 4);
    this.slope.copyWithin(0, count);
    this.marks.copyWithin(0, count * 6);
    this.used -= count;
  }

  /** From high above only darker tracks can be seen. */
  closeUp(on: boolean): void {
    this.mesh.material.color.set(on ? 0xffffff : 0x8fa6d6);
    this.close = on;
    for (let i = 0; i < this.used; i++) this.place(i);
    this.mesh.geometry.attributes.position.needsUpdate = true;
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
