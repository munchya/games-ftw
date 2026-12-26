import * as THREE from 'three';
import { CAKE } from '../data/map';
import type { GameEvent } from '../sim/game';
import type { EnemyKind, Point, TowerKind } from '../sim/types';

export const MAX_PARTICLES = 300;
const GRAVITY = 9;
const SHAKE_SECONDS = 0.35;
const SHAKE_SIZE = 0.16;

interface Particle {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  color: THREE.Color;
  size: number;
  age: number;
  life: number;
}

/** Something that lives for a while; `t` runs from 0 to 1. */
interface Timed {
  object: THREE.Object3D;
  age: number;
  life: number;
  move(t: number): void;
  done?(): void;
}

interface Options {
  /** Leaves out screen shake. */
  calm?: boolean;
  /** Makes the floating text for a kill. */
  label?: (text: string) => THREE.Sprite;
}

const BUG_COLORS: Record<EnemyKind, number> = {
  normal: 0x6b3a62,
  fast: 0xa8442c,
  armored: 0x22b886,
  swarm: 0xf2b632,
  boss: 0xb9bdc9,
};
const CRUMB = 0xffd58a;

const basic = (color: number) => new THREE.MeshBasicMaterial({ color });
const SHOTS: Record<TowerKind, { geometry: THREE.BufferGeometry; material: THREE.Material; seconds: number; arc: number }> = {
  arrow: { geometry: new THREE.CylinderGeometry(0.03, 0.03, 0.6, 6).rotateX(Math.PI / 2), material: basic(0xffe9b8), seconds: 0.1, arc: 0 },
  cannon: { geometry: new THREE.IcosahedronGeometry(0.2, 0), material: basic(0xfff3cf), seconds: 0.22, arc: 1.1 },
  frost: { geometry: new THREE.OctahedronGeometry(0.17).scale(0.6, 0.6, 1.8), material: basic(0xaeeaff), seconds: 0.13, arc: 0 },
  sniper: { geometry: new THREE.ConeGeometry(0.09, 0.8, 10).rotateX(Math.PI / 2), material: basic(0xff4a26), seconds: 0.09, arc: 0 },
};
const RING = new THREE.RingGeometry(0.82, 1, 40).rotateX(-Math.PI / 2);

const labels = new Map<string, THREE.SpriteMaterial>();

function textLabel(text: string): THREE.Sprite {
  let material = labels.get(text);
  if (!material) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.font = '800 84px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 16;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#2b1605';
    ctx.fillStyle = '#ffd24a';
    ctx.strokeText(text, 128, 64);
    ctx.fillText(text, 128, 64);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    material = new THREE.SpriteMaterial({ map, depthTest: false });
    labels.set(text, material);
  }
  const sprite = new THREE.Sprite(material);
  sprite.renderOrder = 20;
  return sprite;
}

/** Short-lived feedback. Never changes the game. */
export class Effects {
  private particles: Particle[] = [];
  private timed: Timed[] = [];
  private shake = 0;
  private readonly calm: boolean;
  private readonly label: (text: string) => THREE.Sprite;
  private readonly mesh = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1), new THREE.MeshBasicMaterial(), MAX_PARTICLES);

  constructor(
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.Camera,
    { calm = false, label = textLabel }: Options = {},
  ) {
    this.calm = calm;
    this.label = label;
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.setColorAt(0, new THREE.Color());
    scene.add(this.mesh);
  }

  get liveParticles(): number {
    return this.particles.length;
  }

  add(events: GameEvent[]): void {
    for (const event of events) {
      if (event.type === 'shot') {
        this.shot(event.kind, event.from, event.to);
      } else if (event.type === 'killed') {
        const boss = event.enemy === 'boss';
        this.burst(event.at, BUG_COLORS[event.enemy], boss ? 40 : 6, boss ? 1.6 : 1);
        this.burst(event.at, CRUMB, boss ? 40 : 5, boss ? 1.6 : 1);
        this.floatText(event.at, `+${event.amount}`, boss ? 1.8 : 1);
        if (boss) this.startShake();
      } else if (event.type === 'leaked') {
        // A bite of cake is gone.
        this.burst(CAKE, CRUMB, 4 + event.cost * 3, 1);
        if (event.cost > 1) this.startShake();
      }
    }
  }

  update(dt: number): void {
    this.updateTimed(dt);
    this.updateParticles(dt);
    this.shake = Math.max(0, this.shake - dt);
    const size = (this.shake / SHAKE_SECONDS) * SHAKE_SIZE;
    this.scene.position.set((Math.random() - 0.5) * 2 * size, 0, (Math.random() - 0.5) * 2 * size);
    if (size === 0) this.scene.position.set(0, 0, 0);
  }

  clear(): void {
    for (const { object } of this.timed) this.scene.remove(object);
    this.timed = [];
    this.particles = [];
    this.shake = 0;
    this.update(0);
  }

  private startShake(): void {
    if (!this.calm) this.shake = SHAKE_SECONDS;
  }

  private shot(kind: TowerKind, from: Point, to: Point): void {
    const { geometry, material, seconds, arc } = SHOTS[kind];
    const object = new THREE.Mesh(geometry, material);
    const start = new THREE.Vector3(from.x, 0.8, from.y);
    const end = new THREE.Vector3(to.x, 0.3, to.y);
    this.play({
      object,
      age: 0,
      life: seconds,
      move(t) {
        object.position.lerpVectors(start, end, t);
        object.position.y += Math.sin(t * Math.PI) * arc;
        object.lookAt(end);
      },
      done: () => this.impact(kind, to),
    });
  }

  private impact(kind: TowerKind, at: Point): void {
    if (kind === 'cannon') {
      this.burst(at, 0xfff6dc, 9, 1.1);
      this.ring(at, 0xffe08a, 1.1);
    } else if (kind === 'frost') {
      this.burst(at, 0xaeeaff, 5, 0.6);
    } else if (kind === 'sniper') {
      this.burst(at, 0xff6a2e, 7, 0.9);
    }
  }

  private ring(at: Point, color: number, radius: number): void {
    const material = new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false });
    const object = new THREE.Mesh(RING, material);
    object.position.set(at.x, 0.12, at.y);
    this.play({
      object,
      age: 0,
      life: 0.28,
      move(t) {
        object.scale.setScalar(0.2 + radius * t);
        material.opacity = 0.9 * (1 - t);
      },
      done: () => material.dispose(),
    });
  }

  private floatText(at: Point, text: string, size: number): void {
    const object = this.label(text);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    this.play({
      object,
      age: 0,
      life: 0.8,
      move(t) {
        object.position.set(at.x, 0.8, at.y).addScaledVector(up, t * 0.9);
        const pop = Math.min(1, t * 8) * (t > 0.7 ? (1 - t) / 0.3 : 1) * size;
        object.scale.set(1.1 * pop + 0.001, 0.55 * pop + 0.001, 1);
      },
    });
  }

  private play(item: Timed): void {
    item.move(0);
    this.scene.add(item.object);
    this.timed.push(item);
  }

  private updateTimed(dt: number): void {
    const current = this.timed;
    // Finished items may add new ones, so those go into a fresh list.
    this.timed = [];
    for (const item of current) {
      item.age += dt;
      if (item.age < item.life) {
        item.move(item.age / item.life);
        this.timed.push(item);
      } else {
        this.scene.remove(item.object);
        item.done?.();
      }
    }
  }

  private burst(at: Point, color: number, count: number, power: number): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = (0.8 + Math.random() * 1.8) * power;
      this.particles.push({
        position: new THREE.Vector3(at.x, 0.3, at.y),
        velocity: new THREE.Vector3(Math.cos(angle) * speed, (1.5 + Math.random() * 2) * power, Math.sin(angle) * speed),
        color: new THREE.Color(color),
        size: 0.05 + Math.random() * 0.06,
        age: 0,
        life: 0.35 + Math.random() * 0.35,
      });
    }
    const extra = this.particles.length - MAX_PARTICLES;
    if (extra > 0) this.particles.splice(0, extra);
  }

  private updateParticles(dt: number): void {
    const matrix = new THREE.Matrix4();
    this.particles = this.particles.filter(p => (p.age += dt) < p.life);
    this.particles.forEach((p, i) => {
      p.velocity.y -= GRAVITY * dt;
      p.position.addScaledVector(p.velocity, dt);
      p.position.y = Math.max(0.06, p.position.y);
      const size = p.size * (1 - p.age / p.life);
      matrix.makeRotationY(p.age * 12 + i).scale(new THREE.Vector3(size, size, size)).setPosition(p.position);
      this.mesh.setMatrixAt(i, matrix);
      this.mesh.setColorAt(i, p.color);
    });
    this.mesh.count = this.particles.length;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }
}
