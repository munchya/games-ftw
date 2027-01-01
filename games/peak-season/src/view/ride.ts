import * as THREE from 'three';
import { RIDE } from '../data/ride';
import type { Ride } from '../sim/ride';
import type { Terrain } from '../sim/terrain';
import { Crowd, SLEDGER } from './figures';
import { FALLS, fallPose, type FallKind, pickFall } from './falls';
import { type Carve, Carver } from '../people/carving';
import { Legs } from '../people/legs';
import type { Strider } from '../sim/stride';
import { type Look, Riders, type Stance } from './riders';
import { LIFE } from './skiers';
import { ABOVE } from './slopes';
import { grained, sunlight } from './grain';
import { HIGH, TRACKS, trackPictures } from './snow';
import { onGround } from './strips';
import { standBehind, Steady } from './steady';
import { dot } from './weather';
import { dispose, SCALE } from './world';

export type Gear = 'skis' | 'board' | 'sledge' | 'nordic';

/** How large people, chairs and poles are while the player skis: about as large as in real life. Seen from above they are drawn much larger. */
export const CLOSE = 0.2;
/** Trees and rocks shrink to this, for the same reason. */
export const TREES = 0.5;

const JACKET = new THREE.Color(0xf4511e);
/** Where the pole tips go into the snow, in body lengths ahead of the feet: over the bar, and later next to the bindings. */
const PLANT = { first: 0.9, next: 0.62 };
/** Most people with joints at once. */
const CROWDED = 90;

const GRAINS = 3400;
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
        uniforms: { map: { value: dot() }, tall: { value: 800 }, light: { value: 1 }, sun: { value: sunlight.value } },
        vertexShader: `attribute vec2 look; uniform float tall; varying float vShow;
          void main() { vShow = look.y; vec4 seen = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * seen; gl_PointSize = min(look.x * tall * projectionMatrix[1][1] * 0.5 / max(0.001, -seen.z), 260.0); }`,
        fragmentShader: `uniform sampler2D map; uniform float light; uniform vec4 sun; varying float vShow;
          void main() { float a = texture2D(map, gl_PointCoord).a * vShow; if (a < 0.004) discard; 
            // Each grain is a little ball: the sun lights one side, the sky the other. A cloud thins out where it meets the ground.
            vec2 on = gl_PointCoord * 2.0 - 1.0;
            vec3 toSun = normalize((viewMatrix * vec4(sun.xyz, 0.0)).xyz);
            float lit = 0.5 + 0.5 * dot(normalize(vec3(on.x, -on.y, 0.8)), toSun);
            a *= 1.0 - 0.75 * smoothstep(0.1, 1.0, on.y);
            vec3 day = vec3(0.62, 0.76, 1.0) + vec3(1.05, 0.98, 0.86) * lit * sun.w;
            gl_FragColor = vec4(day * mix(vec3(0.16, 0.2, 0.34), vec3(1.0), light), a);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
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
    Object.assign(this.grains[this.next], { x, y, z, vx, vy, vz, age: 0, soft, life: soft ? 0.7 + Math.random() * 0.8 : 0.4 + Math.random() * 0.55, size: soft ? 0.5 + Math.random() * 0.7 : 0.025 + Math.random() ** 5 * 0.16 + Math.random() * 0.05 });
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

/** A ski that came off: it flies, slides, and comes back to the foot when its owner gets up. All in meters. */
interface Loose {
  at: THREE.Vector3;
  way: THREE.Vector3;
  turn: THREE.Quaternion;
  spin: THREE.Vector3;
  /** Some end up standing in the snow. */
  stuck: THREE.Quaternion | null;
  side: number;
}

/** Meters from the ground to the snow people stand on: groomed snow lies a bit above it, and skis sink into powder. */
export const snowAt = ({ onSlope, soft }: { onSlope: number; soft: number }): number => 0.01 + onSlope * (ABOVE.close - 0.008) - soft * 0.07;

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
  private carver = new Carver();
  private carve: Carve | null = null;
  /** Meters to the next gate of a course. */
  gate = Infinity;
  /** Who moves the skier on a cross-country trail, with their legs and with both arms. */
  strider: Strider | null = null;
  private readonly legs = new Legs();
  private readonly arms = new Legs();
  /** Pushes with both poles at the start of a race, before the strider took over. */
  private pushes = 0;
  /** How often both arms pushed, and how far they are in the pose for it. */
  private sent = 0;
  private armed = 0;
  private air = 0;
  /** How far the arms are in the pose for pushing, and how far back they are. */
  private poling = 0;
  private stroke = 0;
  /** How much they skate up a hill, 0 to 1, and how wide the tips are apart there. */
  private up = 0;
  private tipsOut = 0;
  /** Where the pole tips stick in the snow, in body lengths ahead of the feet, and in which push. */
  private tips = 0;
  private planted = 0;
  private yaw = 0;
  private grab = 0;
  /** 0 to 1: the camera stands back while there is something to see in the air. */
  private wideShot = 0;
  /** While somebody else has the stage. */
  hidden = false;
  private side = 1;
  private readonly eye = new THREE.Vector3();
  private readonly aim = new THREE.Vector3();
  private way = 0;
  private wide = 62;
  private started = false;
  private steady = new Steady();
  /** How far the skis point down. */
  private pitch = 0;
  /** How much the snow rises toward their left. */
  private bank = 0;
  /** How hard a carved turn presses, 0 to 1. */
  private press = 0;
  /** The fall that is going on, and how many there have been. */
  private fall: { kind: FallKind; side: number; count: number; loose: Loose[] } | null = null;
  private lastFall: FallKind | null = null;

  constructor(
    private readonly terrain: Terrain,
    private readonly gear: Gear,
    private readonly clothes: Look,
  ) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(STREAKS * 6), 3));
    // Each streak fades toward its end.
    geometry.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: STREAKS * 8 }, (_, i) => (i % 8 === 7 ? 0 : 1)), 4));
    this.streaks = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false }));
    this.streaks.frustumCulled = false;
    this.streaks.renderOrder = 7;
    for (const mesh of this.sledge.meshes) mesh.castShadow = true;
    this.group.add(...this.riders.all, ...this.sledge.meshes, this.spray.points, this.streaks);
  }

  private lift(ride: Ride): number {
    return snowAt(ride.ground);
  }

  /** How far the feet are from the line of travel, in meters to the left. */
  get aside(): number {
    return this.gear === 'sledge' || this.gear === 'nordic' ? 0 : ((this.carve?.feet ?? 0) * LIFE) / SCALE;
  }

  /** `others` draws everyone else, once the player is in place. */
  update(ride: Ride, seconds: number, dark: number, others: () => void): void {
    const { terrain } = this;
    const { x, z, heading, speed } = ride;
    const lift = this.lift(ride);
    // Bumps are for the snow to show and the knees to take: nobody bobs up and down.
    const y = ride.y + lift;
    // Stopping means turning the skis across.
    if (Math.abs(ride.edge) > 0.15) this.side = -Math.sign(ride.edge);
    const near = (rate: number) => 1 - Math.exp(-seconds * rate);
    const nordic = this.gear === 'nordic';
    // Without edges they brake in a plow.
    this.yaw += ((ride.braking && !nordic ? this.side * 1.05 : 0) - this.yaw) * near(9);
    this.low += ((nordic ? (ride.tucked ? 1 : ride.braking ? 0.2 : 0) : ride.tucked ? 1 : ride.braking ? 0.42 : 0.16 + Math.abs(ride.edge) * 0.2 + ride.ground.bumps * 0.15) - this.low) * near(7);
    this.air += ((ride.air && ride.y - terrain.height(x, z) - ride.ramp > 0.35 ? 1 : 0) - this.air) * near(8);
    this.poling += (((ride.poles ?? ride.climbing) === null || ride.air || ride.fallen > 0 ? 0 : 1) - this.poling) * near(ride.poles?.count === 0 ? 60 : 9);
    const poles = ride.poles ?? ride.climbing;
    this.up += ((ride.climbing ? 1 : 0) - this.up) * near(6);
    this.tipsOut += (Math.min(1, 0.3 + Math.max(0, ride.climb) * 1.9) - this.tipsOut) * near(5);
    const { phase } = poles ?? { phase: 2 };
    // A quick pull, and an even swing back to the front.
    this.stroke += ((phase < 1 ? 1 - (1 - phase) ** 1.7 : (1 + Math.cos(Math.min(1, phase - 1) * Math.PI)) / 2) - this.stroke) * near(40);
    if (!poles || poles.count === 0) [this.tips, this.planted] = [PLANT.first, 0];
    else if (poles.count !== this.planted) {
      // The tips go into the snow and stay there while the body moves past them.
      if (poles.count > 1) this.tips = PLANT.next;
      this.planted = poles.count;
      this.dig(ride, lift);
    }
    if (poles && poles.count > 0) this.tips -= (speed * seconds) / (LIFE / SCALE);
    const way = speed > 1 ? Math.atan2(ride.vx, ride.vz) : heading;
    const drift = Math.atan2(Math.sin(way - heading - this.yaw), Math.cos(way - heading - this.yaw));
    // Skis that brake stand on their upper edges, so the body leans away from where it is going.
    const carve = (this.carve = this.carver.step({ edge: ride.braking ? -this.side * 0.7 : ride.edge, speed, drift: speed > 1 ? drift : 0, air: ride.air || ride.fallen > 0 || ride.onRail, tucked: ride.tucked, gate: this.gate, cut: ride.cut * Math.min(1, 0.5 + ride.load) }, seconds));
    // Edges about to let go: the upper body struggles for balance.
    if (ride.slip > 0) carve.upright += (Math.sin(ride.time * 17) * 0.09 + Math.sin(ride.time * 29) * 0.05) * ride.slip;
    const angle = heading + this.yaw;
    // As far as skis reach, so that both ends follow the snow.
    const d = 1.1;
    const slant = (a: number) => Math.atan2(terrain.height(x - Math.sin(a) * d, z - Math.cos(a) * d) - terrain.height(x + Math.sin(a) * d, z + Math.cos(a) * d), 2 * d);
    const slope = ride.air ? Math.max(-0.2, Math.min(0.5, -ride.vy * 0.03)) : ride.ramp > 0.2 ? -Math.atan2(ride.vy, Math.max(4, speed)) : slant(angle);
    // The skis tip over an edge, they don't snap to another angle.
    this.pitch = this.started ? this.pitch + (slope - this.pitch) * near(12) : slope;
    const { pitch } = this;
    const aside = ride.air || ride.ramp > 0.2 || ride.onRail ? 0 : (terrain.height(x + Math.cos(angle), z - Math.sin(angle)) - terrain.height(x - Math.cos(angle), z + Math.sin(angle))) / 2;
    this.bank = this.started ? this.bank + (aside - this.bank) * near(14) : aside;
    const sledge = this.gear === 'sledge';
    const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, angle, sledge ? carve.lean * 0.4 : 0, 'YXZ'));
    const spot = new THREE.Vector3(x, y, z);
    let stance: Stance = { gear: this.gear === 'board' ? 'board' : 'skis', low: this.low, lean: carve.lean, carve, bank: this.bank, air: this.air, time: ride.time, stroke: this.stroke, poling: this.poling < 0.02 ? 0 : this.poling, push: { phase, count: poles?.count ?? 0, wind: poles?.wind ?? 0, tips: this.tips }, ...(this.up > 0.02 ? { climb: { wide: this.up * this.tipsOut, steep: this.up * Math.max(0, -this.pitch) } } : {}) };
    if (nordic) stance = this.stride(ride, carve.lean, seconds, lift);
    if (ride.fallen > 0) {
      const { crash } = ride;
      if (this.fall?.count !== ride.falls) {
        const kind = (this.lastFall = pickFall(crash.reason, crash.speed, this.gear !== 'skis' && !nordic, Math.random(), this.lastFall));
        this.fall = { kind, side: Math.random() < 0.5 ? -1 : 1, count: ride.falls, loose: this.gear === 'skis' || nordic ? this.shed(FALLS[kind].loses, ride, spot, turn) : [] };
        this.yaw = this.air = 0;
        this.carver = new Carver();
      }
      const { kind, side, loose } = this.fall;
      const at = 1 - ride.fallen / RIDE.fall;
      // Whoever hits a thing looks at it, and falls away from it.
      const off = crash.reason === 'thing' && crash.toward !== null ? Math.atan2(Math.sin(crash.toward - heading), Math.cos(crash.toward - heading)) : 0;
      const there = Math.min(1, at / 0.1) * Math.min(1, (1 - at) / 0.2);
      const [east, south] = [(terrain.height(x + 1, z) - terrain.height(x - 1, z)) / 2, (terrain.height(x, z + 1) - terrain.height(x, z - 1)) / 2];
      const pose = fallPose(kind, at, side, heading + off * there, new THREE.Vector3(-east, 1, -south).normalize(), LIFE / SCALE);
      const lying = Math.min(1, at / 0.06, (1 - at) / 0.08);
      turn.slerp(pose.turn, lying);
      spot.addScaledVector(pose.offset, lying);
      stance = { ...stance, ...pose.stance, carve: undefined, bank: 0, air: 0, poling: 0, lost: [-1, 1].map(s => loose.some(l => l.side === s)) };
    } else this.fall = null;
    const { stunt, twist } = ride;
    this.grab += ((stunt?.grabbing ? 1 : 0) - this.grab) * near(16);
    if (ride.fallen <= 0 && (stunt || Math.abs(twist) > 0.01)) {
      // Around the middle of the body, not around the feet.
      const middle = new THREE.Vector3(0, 0.95, 0);
      const flip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), stunt?.flip ?? 0);
      spot.add(middle.clone().sub(middle.clone().applyQuaternion(flip)).applyQuaternion(turn));
      turn.multiply(flip).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), twist));
      const busy = stunt ? Math.min(1, (Math.abs(stunt.spinning) + Math.abs(stunt.flipping)) / 6) : 0;
      stance = { ...stance, grab: this.grab, low: Math.max(stance.low, busy * 0.5, ride.onRail ? 0.4 : 0), poling: 0 };
    }
    const matrix = new THREE.Matrix4().compose(
      spot.clone().multiplyScalar(SCALE),
      turn,
      new THREE.Vector3().setScalar(sledge ? CLOSE : LIFE),
    );
    this.sledge.begin(CLOSE);
    this.riders.begin();
    if (this.hidden) this.fall = null;
    else if (this.gear === 'sledge') this.sledge.add(matrix, JACKET, 1);
    else this.riders.add(matrix, stance, this.clothes);
    if (this.fall) for (const ski of this.fall.loose) this.slide(ski, ride, spot, turn, seconds);
    others();
    this.sledge.end();
    this.riders.end();
    this.throwSnow(ride, seconds, lift);
    this.spray.update(seconds, dark);
  }

  /** On a trail: one leg after the other, both poles, or a tuck. */
  private stride(ride: Ride, lean: number, seconds: number, lift: number): Stance {
    const { strider, legs, arms } = this;
    const { poles } = ride;
    if (poles) this.pushes = poles.count;
    const both = this.pushes + (strider?.polings ?? 0);
    const poling = strider?.style === 'pole';
    legs.step(strider?.strokes ?? 0, poling || poles ? 2 : (strider?.phase ?? 2), seconds);
    arms.step(both, poles?.count ? poles.phase : poling ? strider!.phase : 2, seconds);
    this.armed += ((poles || poling ? 1 : 0) - this.armed) * (1 - Math.exp(-seconds * 9));
    if (both > this.sent && !poles) {
      this.tips = 0.2;
      this.dig(ride, lift);
    }
    this.sent = both;
    return {
      gear: 'nordic', low: Math.max(this.low, (poles?.wind ?? 0) * 0.25), lean: lean * 0.8, bank: this.bank, time: ride.time, wedge: ride.braking ? Math.min(1, this.low / 0.2) : 0,
      stride: { phase: legs.phase, side: legs.side, much: 1 - this.low }, poling: this.armed < 0.02 ? 0 : this.armed * (1 - this.low), push: { phase: arms.phase, count: both, wind: 0, tips: 0 },
    };
  }

  /** They come from somewhere else, so nothing goes on from where it was. */
  anew(): void {
    this.started = false;
    this.steady = new Steady();
    this.carver = new Carver();
  }

  /** Nobody skis: only `others` are there, and the player, if a place for them on a lift is given. */
  aboard(at: { matrix: THREE.Matrix4; stance: Stance } | null, seconds: number, dark: number, others: () => void): void {
    this.sledge.begin(CLOSE);
    this.riders.begin();
    if (at) this.riders.add(at.matrix, at.stance, this.clothes);
    others();
    this.sledge.end();
    this.riders.end();
    this.streaks.visible = false;
    this.spray.update(seconds, dark);
  }

  /** Skis open their bindings and fly off. */
  private shed(count: number, ride: Ride, at: THREE.Vector3, turn: THREE.Quaternion): Loose[] {
    const some = () => Math.random() * 2 - 1;
    const { speed } = ride.crash;
    return (count === 2 ? [-1, 1] : count === 1 ? [Math.random() < 0.5 ? -1 : 1] : []).map(side => ({
      at: new THREE.Vector3(side * 0.15, 0.1, 0).applyQuaternion(turn).add(at),
      // Off to the side, so that they never end up between the camera and whoever fell.
      way: new THREE.Vector3(side, 0, 0).applyQuaternion(turn).setY(0).normalize().multiplyScalar(3.5 + Math.random() * 2.5)
        .add(new THREE.Vector3(ride.vx * (1 + Math.random() * 0.4) + some(), 2.5 + Math.random() * 2.5 + speed * 0.05, ride.vz * (1 + Math.random() * 0.4) + some())),
      turn: turn.clone(),
      spin: new THREE.Vector3(some() * 9, some() * 7, some() * 5),
      stuck: Math.random() < 0.3 ? new THREE.Quaternion().setFromEuler(new THREE.Euler(1.25 + Math.random() * 0.3, Math.random() * 6.28, 0, 'YXZ')) : null,
      side,
    }));
  }

  private slide(ski: Loose, ride: Ride, owner: THREE.Vector3, facing: THREE.Quaternion, seconds: number): void {
    const { terrain } = this;
    const { at, way, turn, spin, stuck, side } = ski;
    way.y -= 11 * seconds;
    at.addScaledVector(way, seconds);
    const ground = terrain.height(at.x, at.z) + this.lift(ride) + (stuck ? 0.55 : 0.02);
    if (at.y <= ground) {
      at.y = ground;
      way.y = Math.max(0, -way.y * 0.25 - 0.4);
      way.multiplyScalar(Math.exp(-seconds * (stuck ? 30 : 3)));
      const flat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(terrain.height(at.x - 1, at.z) - terrain.height(at.x + 1, at.z), 2, terrain.height(at.x, at.z - 1) - terrain.height(at.x, at.z + 1)).normalize());
      const level = new THREE.Euler().setFromQuaternion(turn, 'YXZ').y;
      turn.slerp(stuck ?? flat.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), level)), 1 - Math.exp(-seconds * 14));
      spin.multiplyScalar(Math.exp(-seconds * 12));
    }
    if (spin.lengthSq() > 0.01) turn.multiply(new THREE.Quaternion().setFromAxisAngle(spin.clone().normalize(), spin.length() * seconds)).normalize();
    // Back to the foot, in a small bow.
    const back = Math.min(1, Math.max(0, 1 - ride.fallen / RIDE.rise));
    const f = back * back * (3 - 2 * back);
    const foot = new THREE.Vector3(side * 0.15, 0, 0).applyQuaternion(facing).add(owner);
    const spot = at.clone().lerp(foot, f);
    spot.y += Math.sin(f * Math.PI) * 0.35;
    this.riders.ski(new THREE.Matrix4().compose(spot.multiplyScalar(SCALE), turn.clone().slerp(facing, f), new THREE.Vector3().setScalar(LIFE)), this.clothes);
  }

  /** Snow from the poles, and from under the skis. */
  private dig({ x, y, z, vx, vz, heading }: Ride, lift: number): void {
    const [fx, fz] = [Math.sin(heading), Math.cos(heading)];
    const spread = () => Math.random() - 0.5;
    for (const side of [-1, 1]) {
      const [px, pz] = [x + fx * this.tips + fz * side * 0.42, z + fz * this.tips - fx * side * 0.42];
      for (let i = 0; i < 16; i++) this.spray.add(px + spread() * 0.2, y + lift + 0.04, pz + spread() * 0.2, vx * 0.3 - fx * Math.random() * 1.6 + spread(), 0.8 + Math.random() * 1.4, vz * 0.3 - fz * Math.random() * 1.6 + spread(), i === 0);
    }
  }

  private throwSnow(ride: Ride, seconds: number, lift: number): void {
    const { ground, speed, edge, heading } = ride;
    const down = ride.fallen > 0;
    let many = 0;
    if (!ride.air) {
      many = Math.min(9, ride.skid * 1.1 + Math.abs(edge) * speed * 0.17) + ground.soft * speed * 0.3 + (ride.braking ? Math.min(16, speed) : 0) + ride.cut * (2 + speed * 0.34) + ride.slip * 12 + speed * 0.02;
      // A burst where they come down, and a little for as long as they slide: the fall itself has to stay visible.
      if (down) many = ride.fallen > RIDE.fall * 0.88 ? 10 + Math.min(10, ride.crash.speed * 0.4) : Math.min(5, speed * 0.6);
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
    const [sx, sz] = [ride.x + fz * this.aside, ride.z - fx * this.aside];
    const wild = down ? 6 : 1.8;
    const count = Math.floor(many) + (Math.random() < many % 1 ? 1 : 0);
    for (let i = 0; i < count; i++) {
      const spread = () => Math.random() - 0.5;
      const back = Math.random() * 1.1;
      const push = 1 + Math.random() * (1.5 + speed * 0.2);
      this.spray.add(
        sx - fx * back + spread() * 0.7, ride.y + lift + 0.05 + Math.random() * 0.15, sz - fz * back + spread() * 0.7,
        ride.vx * 0.45 + fz * out * push + spread() * wild, 0.6 + Math.random() * (1.2 + speed * 0.1), ride.vz * 0.45 - fx * out * push + spread() * wild, Math.random() < (down ? 0.03 : 0.16),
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

  /** Behind the skier and a bit above, looking where they go: high enough to see the course over their head. */
  camera(ride: Ride, seconds: number): { eye: THREE.Vector3; aim: THREE.Vector3; roll: number; wide: number; who: THREE.Vector3 } {
    const { terrain } = this;
    const { speed } = ride;
    const going = speed > 3 && ride.fallen <= 0 ? Math.atan2(ride.vx, ride.vz) : ride.heading;
    if (!this.started) this.way = going;
    const turn = Math.atan2(Math.sin(going - this.way), Math.cos(going - this.way));
    this.way += turn * (1 - Math.exp(-seconds * 3.2));
    const [fx, fz] = [Math.sin(this.way), Math.cos(this.way)];
    const fast = Math.min(1, speed / 38);
    this.wideShot += ((ride.stunt && ride.air ? 1 : 0) - this.wideShot) * (1 - Math.exp(-seconds * 4));
    // A deep turn presses them down and pushes them on: the eye comes closer and a little lower, and the picture gets wider and tips.
    this.press += (ride.cut * Math.min(1, 0.35 + ride.load * 1.1) - this.press) * (1 - Math.exp(-seconds * 5));
    const { press } = this;
    const { back, above, clear, ahead } = standBehind(speed, press, this.wideShot);
    const from = { x: ride.x - fx * back, z: ride.z - fz * back };
    const lift = this.lift(ride);
    // Never inside the hill, not even with a ridge between the camera and the skier.
    const over = Math.max(...[0, 0.35, 0.7].map(f => terrain.height(from.x + fx * back * f, from.z + fz * back * f) + lift + clear - (f / 0.7) * (clear - 0.55)));
    const feet = ride.y + lift;
    const view = this.steady.step({ y: feet, vy: ride.vy, above: Math.max(above, over - feet) }, seconds);
    this.eye.set(from.x, view.eye, from.z).multiplyScalar(SCALE);
    // It looks a little into the turn, so the skier moves across the picture instead of the world around them.
    const into = ((this.carve?.lean ?? 0) / 0.8) * 1.2;
    this.aim.set(ride.x + fx * ahead - fz * into, feet + 1.15 - view.down, ride.z + fz * ahead + fx * into).multiplyScalar(SCALE);
    // The faster, the wider the view, and the more the wind shakes it.
    this.wide += (60 + fast ** 1.15 * 36 + press * 11 - this.wide) * (this.started ? 1 - Math.exp(-seconds * 3) : 1);
    this.started = true;
    const tremble = fast * fast * (ride.air ? 0.2 : 1) * 0.0003 * (1 + ride.ground.bumps);
    const shaken = this.aim.clone().add(new THREE.Vector3(Math.sin(ride.time * 41), Math.sin(ride.time * 53 + 1), Math.sin(ride.time * 47 + 2)).multiplyScalar(tremble));
    this.rush(ride, fast);
    return { eye: this.eye, aim: shaken, roll: ride.edge * Math.min(1, speed / 22) * (0.08 + press * 0.16), wide: this.wide, who: new THREE.Vector3(ride.x, feet, ride.z).multiplyScalar(SCALE) };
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

const POINTS = 24_000;
/** Meters between two points of a track. */
const STEP = 0.45;
/** Meters from the feet back to where the tracks begin, just behind the tails: a bit less than half of a ski is behind the boot. */
export const behind = (long: number): number => ((0.463 * long * LIFE) / SCALE) + 0.05;

/** The player's own tracks. They stay until new snow covers them or a groomer passes. */
export class TrailView {
  readonly group = new THREE.Group();
  private readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly slope = new Uint8Array(POINTS);
  /** Where each point is, which way it runs and how wide it is, to draw it again for another distance. */
  private readonly marks = new Float32Array(POINTS * 6);
  /** Whether the tracks are those of a snowboard. */
  board = false;
  /** Meters that the skis are long. */
  long = 1.72;
  /** How much the last bit was cut with the edge, and with which one. */
  private edge = 0;
  private flip = false;
  private close = false;
  private used = 0;
  private last: { x: number; z: number; at: { x: number; z: number } } | null = null;
  /** Whether the newest point still moves along with the skis, until it is far enough from the one before. */
  private loose = false;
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
    const pictures = trackPictures();
    this.mesh = new THREE.Mesh(geometry, grained(new THREE.MeshStandardMaterial({ ...onGround, polygonOffsetFactor: -5, polygonOffsetUnits: -5, map: pictures.color, bumpMap: pictures.high, bumpScale: HIGH * 1.5 * SCALE, roughness: 0.8 }), { name: 'trail', look: 'snow', patch: 0.75 }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.group.add(this.mesh);
  }

  /** Lifts the pen, so the next ride isn't joined to this one. */
  pause(): void {
    if (this.last) this.point(this.last.at, 0, 1, 0, 0);
    this.last = null;
    this.loose = false;
  }

  /** `aside` is how far the skis are from the line of travel, in meters to the left. Where tracks are already, they leave less: `depth` is 0 to 1. */
  draw(ride: Ride, aside = 0, depth = 1): void {
    if (ride.air || ride.fallen > 0) return this.pause();
    const far = !this.last || Math.hypot(ride.x - this.last.x, ride.z - this.last.z) >= STEP;
    if (this.loose && this.used > 0) this.used--;
    // Along the way they went, not where the skis point.
    const way = ride.speed > 2 ? Math.atan2(ride.vx, ride.vz) : ride.heading;
    const [fx, fz] = [Math.sin(way), Math.cos(way)];
    const { onSlope, soft } = ride.ground;
    // They begin behind the skis, not below them.
    const back = behind(this.long);
    const at = { x: ride.x + fz * aside - fx * back, z: ride.z - fx * aside - fz * back };
    // Which way they turn decides which side of the track is the deep one.
    const edge = Math.min(1, Math.abs(ride.edge) * 1.1 + ride.skid * 0.05);
    this.flip = ride.edge > 0.05 ? true : ride.edge < -0.05 ? false : this.flip;
    this.edge = edge;
    if (!this.last) this.point(at, fx, fz, 0, onSlope);
    this.last = far ? { x: ride.x, z: ride.z, at } : { ...this.last!, at };
    this.loose = !far;
    this.point(at, fx, fz, (0.75 + soft * 0.2) * depth, onSlope, 1 + soft * 0.35 + Math.min(0.8, ride.skid * 0.12));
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
    // The rows of the picture go from flat to on the edge.
    for (const k of [0, 1]) uv.setXY(i * 2 + k, this.flip ? 1 - k : k, (this.board ? 0 : 0.5) + (0.5 + this.edge * 15) / 32);
    uv.needsUpdate = true;
    this.slope[i] = onSlope > 0.5 ? 1 : 0;
    position.needsUpdate = color.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, Math.max(0, this.used - 1) * 6);
  }

  /** Close up tracks are as wide as skis; from above nobody could see that. */
  private place(i: number): void {
    const position = this.mesh.geometry.attributes.position as THREE.BufferAttribute;
    const [x, z, fx, fz, half, onSlope] = this.marks.subarray(i * 6, i * 6 + 6);
    const [wide, above] = this.close ? [half * TRACKS, 0.02 + onSlope * (ABOVE.close - 0.002)] : [half, 0.12 + onSlope * (ABOVE.far + 0.02)];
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

/** Sledges have their own runs, which are too narrow for skis, and trails have tracks for long, thin ones. */
export const gearFor = (use: string): Gear[] => (use === 'sledge' ? ['sledge'] : use === 'trail' ? ['nordic'] : ['skis', 'board']);
