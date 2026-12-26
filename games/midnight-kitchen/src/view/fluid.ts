import * as THREE from 'three';
import type { Point } from '../sim/types';

const GOO = 0x2a0c26;
const GOO_GLOW = 0x5c1550;
const BUBBLE = 0x7a2d68;
const DROP = 0x8a3680;
const SPLASH = 0xa04a8e;
const GRAVITY = 7;
const RIPPLE_SECONDS = 0.55;
const DROPS = 7;

/** One shared sphere, squashed into every pool lobe, bubble and droplet. */
const SPHERE = new THREE.SphereGeometry(1, 18, 12);
const RIPPLE = new THREE.RingGeometry(0.82, 1, 40).rotateX(-Math.PI / 2);
const DROP_MATERIAL = new THREE.MeshStandardMaterial({ color: DROP, roughness: 0.2 });

/** Something that lives for a while; `t` runs from 0 to 1. */
interface Timed {
  object: THREE.Object3D;
  age: number;
  life: number;
  move(t: number): void;
  done?(): void;
}

interface Bubble {
  mesh: THREE.Mesh;
  /** Where it sits in the pool, relative to its middle. */
  x: number;
  z: number;
  radius: number;
  /** Seconds for one swell. */
  period: number;
  phase: number;
}

/** A pool of goo at the mouth of a trail; bugs climb out of it. */
export class FluidSource {
  readonly group = new THREE.Group();
  private readonly bubbles: Bubble[] = [];
  /** Swapped for a fresh list as items finish, so it is not readonly. */
  private timed: Timed[] = [];
  /** Raised when a bug crawls out, so the pool churns for a moment. */
  private surge = 0;

  constructor(at: Point) {
    this.group.position.set(at.x, 0, at.y);

    const goo = new THREE.MeshPhysicalMaterial({
      color: GOO,
      roughness: 0.16,
      clearcoat: 1,
      emissive: GOO_GLOW,
      emissiveIntensity: 0.45,
    });
    // A round middle with a few lobes, so the edge looks spilled and not drawn.
    const pool: [number, number, number][] = [
      [0, 0, 1.3], [0.85, 0.45, 0.66], [-0.75, -0.5, 0.7], [-0.45, 0.85, 0.58], [0.55, -0.85, 0.62],
    ];
    for (const [x, z, radius] of pool) {
      const lobe = new THREE.Mesh(SPHERE, goo);
      lobe.position.set(x, 0.015, z);
      lobe.scale.set(radius, 0.06, radius);
      lobe.receiveShadow = true;
      this.group.add(lobe);
    }

    const skin = new THREE.MeshPhysicalMaterial({
      color: BUBBLE,
      roughness: 0.1,
      clearcoat: 1,
      emissive: GOO_GLOW,
      emissiveIntensity: 0.7,
      transparent: true,
      opacity: 0.88,
    });
    const spots: [number, number, number][] = [
      [0.3, 0.4, 0.3], [-0.55, 0.2, 0.22], [0.05, -0.6, 0.32],
      [0.72, -0.3, 0.19], [-0.35, -0.55, 0.2], [-0.15, 0.7, 0.17],
    ];
    spots.forEach(([x, z, radius], i) => {
      const mesh = new THREE.Mesh(SPHERE, skin);
      mesh.position.set(x, 0.02, z);
      this.group.add(mesh);
      this.bubbles.push({ mesh, x, z, radius, period: 1.6 + (i % 3) * 0.55, phase: (i * 0.37) % 1 });
    });
  }

  /** `time` is game seconds, `dt` the game seconds since the last call. */
  update(time: number, dt: number): void {
    this.surge = Math.max(0, this.surge - dt * 2.4);
    for (const { mesh, x, z, radius, period, phase } of this.bubbles) {
      const swell = Math.max(0, Math.sin(((time / period + phase) % 1) * Math.PI)) ** 1.5;
      const churn = 1 + this.surge * 1.5;
      // The bottom half stays under the surface, so a bubble is a dome that
      // swells up out of the goo and sinks back in.
      mesh.scale.set(radius, radius * (0.3 + 0.95 * swell) * churn, radius);
      mesh.position.set(x + Math.sin(time * 1.3 + phase * 6) * 0.04, 0.03, z);
    }
    this.updateTimed(dt);
  }

  /** A bug just climbed out here. */
  splash(): void {
    this.surge = 1;

    const ripple = new THREE.Mesh(RIPPLE, new THREE.MeshBasicMaterial({ color: SPLASH, transparent: true, depthWrite: false }));
    ripple.position.y = 0.08;
    const fade = ripple.material as THREE.MeshBasicMaterial;
    this.play({
      object: ripple,
      age: 0,
      life: RIPPLE_SECONDS,
      move: t => {
        ripple.scale.setScalar(0.35 + 1.2 * t);
        fade.opacity = 0.7 * (1 - t);
      },
      done: () => fade.dispose(),
    });

    for (let i = 0; i < DROPS; i++) {
      const angle = Math.random() * Math.PI * 2;
      const out = 0.5 + Math.random() * 0.9;
      const drop = new THREE.Mesh(SPHERE, DROP_MATERIAL);
      drop.scale.setScalar(0.05 + Math.random() * 0.05);
      const vx = Math.cos(angle) * out;
      const vz = Math.sin(angle) * out;
      const up = 2 + Math.random() * 1.6;
      this.play({
        object: drop,
        age: 0,
        life: 0.55,
        move: t => {
          const s = t * 0.55;
          drop.position.set(vx * s, Math.max(0.03, 0.1 + up * s - 0.5 * GRAVITY * s * s), vz * s);
        },
      });
    }
  }

  private play(item: Timed): void {
    item.move(0);
    this.group.add(item.object);
    this.timed.push(item);
  }

  private updateTimed(dt: number): void {
    const current = this.timed;
    this.timed = [];
    for (const item of current) {
      item.age += dt;
      if (item.age < item.life) {
        item.move(item.age / item.life);
        this.timed.push(item);
      } else {
        this.group.remove(item.object);
        item.done?.();
      }
    }
  }
}
