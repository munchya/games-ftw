import * as THREE from 'three';
import { ribbon } from './ceremony';

const GRAVITY = 9.81;
const STEP = 1 / 240;
/** Where the ribbon leaves the collar, and the ring of the medal at rest. Both as seen from the medal at rest, in front of the chest. */
const COLLAR = new THREE.Vector3(0, 0.235, -0.04);
const RING = new THREE.Vector3(0, 0.053, 0);
const LONG = COLLAR.distanceTo(RING);
/** From the edge of the medal to its middle. */
const WIDE = 0.046;
/** A slack ribbon bends away from the chest and takes the medal along: how fast, for each meter it is too long. */
const STIFF = 260;
/** How much of its speed the medal keeps when it hits the chest, and when the ribbon stops it. */
const BOUNCE = { chest: 0.35, ribbon: 0.45 };
/** Slower than this, in meters per second, the ribbon only gets tight. At few pictures a second, every movement is a small pull. */
const SNAP = 0.45;
/** The most it can move next to its owner, in meters per second, however long a picture took. */
const FASTEST = 0.8;

/** A medal that hangs loose on its ribbon: it stays behind when its owner jumps, flies up, swings, and falls back onto the chest. */
export class Hanging {
  readonly group = new THREE.Group();
  private readonly cloth = ribbon();
  private readonly flat: Float32Array;
  private readonly disc: THREE.Mesh;
  /** Where the ring is and how fast it moves, not as seen from the chest but from the ground. */
  private readonly at = new THREE.Vector3();
  private readonly speed = new THREE.Vector3();
  private readonly last = new THREE.Matrix4();
  private started = false;
  private twist = 0;
  private spin = 0;
  private hits = 0;

  constructor(disc: THREE.BufferGeometry, cloth: THREE.Material, metal: THREE.Material) {
    this.flat = Float32Array.from(this.cloth.attributes.position.array);
    this.disc = new THREE.Mesh(disc, metal);
    const strap = new THREE.Mesh(this.cloth, cloth);
    strap.frustumCulled = false;
    this.group.add(strap, this.disc);
    this.group.matrixAutoUpdate = this.disc.matrixAutoUpdate = false;
  }

  /** Where the ring is, as seen from the chest. */
  get ring(): THREE.Vector3 {
    return this.at.clone().applyMatrix4(this.last.clone().invert());
  }
  /** How far the ring is from the collar, as a part of the length of the ribbon. */
  get taut(): number {
    return this.ring.distanceTo(COLLAR) / LONG;
  }

  /** `chest` is where the medal would be if it did not move, in meters, with +y up. */
  update(seconds: number, chest: THREE.Matrix4): void {
    const size = chest.getMaxScaleOnAxis();
    const collar = COLLAR.clone().applyMatrix4(chest);
    const from = COLLAR.clone().applyMatrix4(this.last);
    if (!this.started || from.distanceTo(collar) > 0.5) {
      this.started = true;
      this.at.copy(RING).applyMatrix4(chest);
      this.speed.set(0, 0, 0);
    } else if (seconds > 0) {
      const time = Math.min(seconds, 0.1);
      const steps = Math.ceil(time / STEP);
      const dt = time / steps;
      const moves = collar.clone().sub(from).divideScalar(time);
      const front = new THREE.Vector3(0, 0, 1).transformDirection(chest);
      const across = new THREE.Vector3(1, 0, 0).transformDirection(chest);
      const [way, rest] = [new THREE.Vector3(), new THREE.Vector3()];
      for (let i = 1; i <= steps; i++) {
        way.copy(from).addScaledVector(moves, time * (i / steps));
        this.speed.y -= GRAVITY * dt;
        this.speed.sub(moves).multiplyScalar(Math.exp(-dt * 1.6)).clampLength(0, FASTEST).add(moves);
        this.at.addScaledVector(this.speed, dt);
        // The ribbon can be slack, but not longer.
        rest.copy(this.at).sub(way);
        const far = rest.length();
        if (far < LONG * size) this.speed.addScaledVector(front, (LONG * size - far) * STIFF * dt);
        if (far > LONG * size) {
          rest.divideScalar(far);
          this.at.copy(way).addScaledVector(rest, LONG * size);
          const out = this.speed.clone().sub(moves).dot(rest);
          if (out > 0) this.speed.addScaledVector(rest, -out * (1 + (out > SNAP ? BOUNCE.ribbon : 0)));
        }
        // The chest is in the way.
        const deep = this.at.clone().sub(way).dot(front) + COLLAR.z * size;
        if (deep < 0) {
          this.at.addScaledVector(front, -deep);
          const into = this.speed.clone().sub(moves).dot(front);
          if (into < 0) {
            this.speed.addScaledVector(front, -into * (1 + (into < -0.1 ? BOUNCE.chest : 0)));
            // Nobody jumps quite straight, so it comes off to one side and turns.
            if (into < -0.15) {
              const aside = ++this.hits % 2 ? 1 : -1;
              this.spin += aside * Math.min(7, -into * 12);
              this.speed.addScaledVector(across, aside * Math.min(0.16, -into * 0.3));
            }
          }
          // It rubs on the bib.
          this.speed.sub(moves).multiplyScalar(Math.exp(-dt * 5)).add(moves);
        }
        this.spin += (-this.twist * 140 - this.spin * 5) * dt;
        this.twist += this.spin * dt;
      }
    }
    this.last.copy(chest);
    this.hang(chest);
  }

  private hang(chest: THREE.Matrix4): void {
    const ring = this.ring;
    // Close to the chest there is no room to turn.
    const room = Math.asin(Math.min(0.9, Math.max(0, ring.z + 0.006) / WIDE));
    const turn = new THREE.Quaternion().setFromUnitVectors(RING.clone().sub(COLLAR).normalize(), ring.clone().sub(COLLAR).normalize());
    turn.multiply(new THREE.Quaternion().setFromAxisAngle(THREE.Object3D.DEFAULT_UP, Math.min(room, Math.max(-room, this.twist))));
    this.disc.matrix.compose(ring, turn, new THREE.Vector3(1, 1, 1)).multiply(new THREE.Matrix4().makeTranslation(-RING.x, -RING.y, -RING.z));
    // The ends of the ribbon follow the ring, and a slack one bends away from the chest.
    const moved = ring.clone().sub(RING);
    const slack = Math.sqrt(Math.max(0, 1 - this.taut)) * 0.07;
    const position = this.cloth.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < position.count; i++) {
      const [x, y, z] = [this.flat[i * 3], this.flat[i * 3 + 1], this.flat[i * 3 + 2]];
      const part = Math.min(1, Math.max(0, (0.285 - y) / 0.25));
      position.setXYZ(i, x + moved.x * part, y + moved.y * part, z + Math.max(0, moved.z) * part + slack * part * (1 - part) * 4);
    }
    position.needsUpdate = true;
    this.cloth.computeVertexNormals();
    this.group.matrix.copy(chest);
    this.group.matrixWorldNeedsUpdate = true;
  }

  dispose(): void {
    this.cloth.dispose();
  }
}

/** Seconds on the ground and in the air for each small jump, and how many someone makes in a row. */
const HOP = { ground: 0.32, air: 0.22, most: 5 };
const LEAVE = (GRAVITY * HOP.air) / 2;
const BEND = (LEAVE * HOP.ground) / Math.PI;
/** Small jumps for joy, each time `glad` gets close to 1: how high the feet are, and how far the knees let the hips down, in meters. */
export function hop(time: number, glad: (time: number) => number): { up: number; down: number } {
  const all = HOP.ground + HOP.air;
  const k = Math.floor(time / all);
  const jumps = (n: number) => glad(n * all) > 0.9 && glad((n - HOP.most) * all) <= 0.9;
  const t = time - k * all;
  const [before, now] = [jumps(k - 1), jumps(k)];
  if (t >= HOP.ground) return { up: now ? LEAVE * (t - HOP.ground) - (GRAVITY * (t - HOP.ground) ** 2) / 2 : 0, down: 0 };
  const part = t / HOP.ground;
  // The knees catch a landing and push for the next jump. The first and the last time they take it slowly.
  const quick = part < 0.5 ? before : now;
  if (!before && !now) return { up: 0, down: 0 };
  return { up: 0, down: BEND * (quick ? Math.sin(part * Math.PI) : Math.sin(part * Math.PI) ** 2) };
}
