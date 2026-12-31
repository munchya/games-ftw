import * as THREE from 'three';
import { BOSSES } from '../data/enemies';
import { POWERS } from '../data/powers';
import type { GameEvent, Shot } from '../sim/game';
import type { AimedPower, EnemyKind, Point, TowerKind } from '../sim/types';
import { bake, cached, hdr, iceMaterial, material } from './bake';
import { Chunks, Glows } from './particles';
import { kettle, SPOUT_HEIGHT } from './kettle';
import { chiliGeometry, muzzle, popcornGeometry } from './towers';

const SHAKE_SECONDS = 0.35;
const SHAKE_SIZE = 0.16;
/** The scene always has this many spare lights; adding one later would stall while shaders rebuild. */
const LIGHTS = 3;
/** Shots landing this close together in time and tiles share their light. */
const CROWD_SECONDS = 0.3;
const CROWD_TILES = 1.1;
/** Height on a bug that shots go for. */
const HIT_HEIGHT = 0.28;

/** Something that lives for a while; `t` runs from 0 to 1. */
interface Timed {
  object: THREE.Object3D;
  age: number;
  life: number;
  move(t: number, dt: number): void;
  done?(): void;
}

interface Options {
  /** Leaves out screen shake and softens flashes. */
  calm?: boolean;
  /** Makes the floating text for a kill. */
  label?: (text: string) => THREE.Sprite;
}

/** What is drawn for a shot in the air. The game says where it is and when it lands. */
interface Flying {
  object: THREE.Object3D;
  start: THREE.Vector3;
  /** Height of the lob. */
  arc: number;
  /** `t` runs from 0 to 1 on the way. */
  also?(t: number, dt: number): void;
  land(end: THREE.Vector3): void;
}

const BUG_COLORS: Record<EnemyKind, number> = {
  normal: 0x8a4a7e,
  fast: 0xa8442c,
  armored: 0x22b886,
  swarm: 0xf2b632,
  moth: 0xc9b0dc,
  snail: 0xe06a9c,
  spider: 0x5a4a80,
  boss: 0xb9bdc9,
  queen: 0xa8385c,
  raccoon: 0x7c7f8c,
};
const TOWER_COLORS: Record<TowerKind, number> = { arrow: 0xff6a4a, cannon: 0xffc23a, frost: 0x6fd0ff, sniper: 0xb4f04a, mill: 0xc9a8ff, coffee: 0xff9a4a };
const CRUMB = 0xffd58a;
const SPRINKLES = [0xff5fae, 0x5fd4ff, 0xffe14f, 0x8cf06a];

const FIRE = hdr(0xff7a18, 2.4);
const HOT = hdr(0xffb050, 2);
const EMBER = hdr(0xe02404, 0.9);
const FROST = hdr(0x3aa8ff, 1.9);
const PALE = hdr(0x9adcff, 1.5);
const STEAM = new THREE.Color(0.82, 0.84, 0.9);
const PEPPER = new THREE.Color(0.3, 0.24, 0.22);
const SMOKE = new THREE.Color(0.2, 0.17, 0.18);

/** Bright at the edge and fading inward, like a wave running out. */
const RING = (() => {
  const g = new THREE.RingGeometry(0.45, 1, 64, 6).rotateX(-Math.PI / 2);
  const at = g.getAttribute('position');
  const colors = new Float32Array(at.count * 3);
  for (let i = 0; i < at.count; i++) {
    const r = Math.hypot(at.getX(i), at.getZ(i));
    colors.fill(r > 0.99 ? 0 : Math.max(0, (r - 0.45) / 0.55) ** 2.2 * 1.4, i * 3, i * 3 + 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
})();

/** A streak of light along -z with its bright end at the origin; dark adds nothing, so it fades by itself. */
const STREAK = (() => {
  const planes = [0, Math.PI / 2].map(turn => new THREE.PlaneGeometry(1, 1, 2, 6).rotateX(-Math.PI / 2).translate(0, 0, -0.5).rotateZ(turn));
  for (const g of planes) {
    const at = g.getAttribute('position');
    const colors = new Float32Array(at.count * 3);
    for (let i = 0; i < at.count; i++) {
      const middle = 1 - Math.min(1, Math.hypot(at.getX(i), at.getY(i)) * 2);
      colors.fill(middle * Math.max(0, 1 + at.getZ(i)) ** 1.5, i * 3, i * 3 + 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  return planes;
})();

const light = (color: THREE.Color) =>
  new THREE.MeshBasicMaterial({ color, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
const STREAKS = { pick: light(hdr(0xffd890, 1.1)), frost: light(FROST), chili: light(hdr(0xff7a28, 4)), silk: light(hdr(0xdfe6ff, 1.3)) };

function streak(look: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  for (const g of STREAK) group.add(new THREE.Mesh(g, look));
  return group;
}

/** A blot with a ragged, see-through edge. */
const BLOT = (() => {
  const steps = 40;
  const spots = [0, 0, 0];
  const colors = [1, 1, 1, 1];
  const index: number[] = [];
  for (const [r, alpha] of [[0.62, 0.85], [1, 0]]) {
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const ragged = r * (1 + 0.1 * Math.sin(a * 5 + 1) + 0.07 * Math.sin(a * 11) + 0.05 * Math.sin(a * 17 + 2));
      spots.push(Math.cos(a) * ragged, 0, Math.sin(a) * ragged);
      colors.push(1, 1, 1, alpha);
    }
  }
  for (let i = 0; i < steps; i++) {
    const next = (i + 1) % steps;
    const [a, b, c, d] = [1 + i, 1 + next, 1 + steps + i, 1 + steps + next];
    index.push(0, b, a, a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(spots, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  g.setIndex(index);
  return g;
})();

/** Ice spikes leaning out of one spot, 1 tall. */
const spikes = () =>
  cached('ice spikes', () =>
    bake(
      Array.from({ length: 7 }, (_, i) => {
        const a = i * 2.4;
        const out = i === 0 ? 0 : 0.2 + (i % 3) * 0.07;
        const tall = i === 0 ? 1 : 0.55 + (i % 3) * 0.13;
        return {
          geometry: new THREE.ConeGeometry(0.12, tall, 5).translate(0, tall / 2, 0),
          color: 0xffffff,
          at: [Math.cos(a) * out, 0, Math.sin(a) * out] as [number, number, number],
          turn: [Math.sin(a) * out * 1.6, a, -Math.cos(a) * out * 1.6] as [number, number, number],
        };
      }),
    ),
  );

const labels = new Map<string, THREE.SpriteMaterial>();

function textLabel(text: string): THREE.Sprite {
  let look = labels.get(text);
  if (!look) {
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
    look = new THREE.SpriteMaterial({ map, depthTest: false });
    labels.set(text, look);
  }
  const sprite = new THREE.Sprite(look);
  sprite.renderOrder = 20;
  return sprite;
}

const spot = (at: Point, height: number) => new THREE.Vector3(at.x, height, at.y);
const between = (from: number, to: number) => from + Math.random() * (to - from);
/** A push in any direction, `up` and `out` tiles a second at most. */
const scatter = (out: number, up: number, least = 0.3) => {
  const a = Math.random() * Math.PI * 2;
  const speed = between(out * least, out);
  return new THREE.Vector3(Math.cos(a) * speed, between(up * 0.3, up), Math.sin(a) * speed);
};

/** Short-lived feedback. Never changes the game. */
export class Effects {
  private timed: Timed[] = [];
  private readonly flying = new Map<Shot, Flying>();
  private shake = 0;
  private shots = 0;
  /** Where shots just landed, to keep a pile-up from turning into one white blot. */
  private landed: { x: number; z: number; age: number }[] = [];
  private readonly calm: boolean;
  private readonly label: (text: string) => THREE.Sprite;
  private readonly glows = new Glows();
  private readonly crumbs = new Chunks(new THREE.TetrahedronGeometry(1), new THREE.MeshBasicMaterial(), 300);
  private readonly popcorn = new Chunks(popcornGeometry(), material, 220, 0.5);
  private readonly ice = new Chunks(new THREE.OctahedronGeometry(1).scale(0.6, 1.3, 0.6), iceMaterial, 160);
  private readonly lights = Array.from({ length: LIGHTS }, () => ({ lamp: new THREE.PointLight(0xffffff, 0, 5, 1.6), strength: 0, age: 0, life: 1 }));

  constructor(
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.Camera,
    { calm = false, label = textLabel }: Options = {},
  ) {
    this.calm = calm;
    this.label = label;
    scene.add(this.glows.object, this.crumbs.object, this.popcorn.object, this.ice.object, ...this.lights.map(l => l.lamp));
  }

  get liveParticles(): number {
    return this.glows.count + this.crumbs.count + this.popcorn.count + this.ice.count;
  }

  add(events: GameEvent[]): void {
    for (const event of events) {
      switch (event.type) {
        case 'shot':
          this.shot(event.shot);
          break;
        case 'landed':
          this.landShot(event.shot);
          break;
        case 'ground':
          this.pepper(event.at, event.radius, event.level);
          break;
        case 'patch':
          this.fire(event.at, event.radius, event.seconds);
          break;
        case 'split':
          this.splinter(event.from, event.at);
          break;
        case 'killed':
          this.kill(event.at, event.enemy, event.amount);
          break;
        case 'leaked':
          // A bite of cake is gone.
          this.crumbs.burst(spot(event.at, 0.3), 4 + event.cost * 3, { color: CRUMB });
          if (event.cost > 1) this.startShake();
          break;
        case 'healed':
          this.heal(event.at, event.radius);
          break;
        case 'webbed':
          this.spin(event.from, event.at);
          break;
        case 'built':
          this.dust(event.at);
          break;
        case 'upgraded':
          this.sparkle(event.at, TOWER_COLORS[event.kind]);
          break;
        case 'sold':
          this.dust(event.at);
          this.crumbs.burst(spot(event.at, 0.4), 12, { color: CRUMB });
          break;
        case 'power':
          if (event.power === 'rush') for (const at of event.towers) this.sugarRush(at);
          else this.power(event.power, event.at, event.radius);
          break;
      }
    }
  }

  update(dt: number): void {
    this.updateTimed(dt);
    for (const [shot, flying] of this.flying) this.poseShot(shot, flying, dt);
    this.landed = this.landed.filter(l => (l.age += dt) < CROWD_SECONDS);
    for (const set of [this.glows, this.crumbs, this.popcorn, this.ice]) set.update(dt);
    for (const l of this.lights) {
      l.age += dt;
      l.lamp.intensity = l.strength * Math.max(0, 1 - l.age / l.life) ** 2;
    }
    this.shake = Math.max(0, this.shake - dt);
    const size = (this.shake / SHAKE_SECONDS) * SHAKE_SIZE;
    this.scene.position.set((Math.random() - 0.5) * 2 * size, 0, (Math.random() - 0.5) * 2 * size);
    if (size === 0) this.scene.position.set(0, 0, 0);
  }

  clear(): void {
    for (const { object, done } of this.timed) {
      this.scene.remove(object);
      done?.();
    }
    this.timed = [];
    for (const { object } of this.flying.values()) this.scene.remove(object);
    this.flying.clear();
    for (const set of [this.glows, this.crumbs, this.popcorn, this.ice]) set.clear();
    for (const l of this.lights) l.strength = 0;
    this.shake = 0;
    this.landed = [];
    this.update(0);
  }

  private startShake(): void {
    if (!this.calm) this.shake = SHAKE_SECONDS;
  }

  // ---------- Shots ----------

  private shot(shot: Shot): void {
    const { kind, level, from, to } = shot;
    const { height, reach, sides } = muzzle(kind, level);
    const side = sides[this.shots++ % sides.length];
    const ahead = new THREE.Vector3(to.x - from.x, 0, to.y - from.y).normalize();
    const start = spot(from, height).addScaledVector(ahead, reach).add(new THREE.Vector3(ahead.z * side, 0, -ahead.x * side));
    const flying = {
      arrow: () => this.toothpick(start, ahead, level),
      cannon: () => this.popcornShot(start, ahead, level, shot.stats.splash!),
      frost: () => this.iceShard(start, ahead, level),
      sniper: () => this.chiliShot(start, ahead, level),
    }[kind]();
    this.flying.set(shot, flying);
    this.poseShot(shot, flying, 0);
    this.scene.add(flying.object);
  }

  private poseShot({ age, flight, to }: Shot, { object, start, arc, also }: Flying, dt: number): void {
    const end = spot(to, HIT_HEIGHT);
    const at = (t: number) => {
      const point = new THREE.Vector3().lerpVectors(start, end, t);
      point.y += Math.sin(t * Math.PI) * arc;
      return point;
    };
    const t = Math.min(1, age / flight);
    object.position.copy(at(t));
    object.lookAt(at(t + 0.05));
    also?.(t, dt);
  }

  private landShot(shot: Shot): void {
    const flying = this.flying.get(shot);
    if (!flying) return;
    this.flying.delete(shot);
    this.scene.remove(flying.object);
    flying.land(spot(shot.to, HIT_HEIGHT));
  }

  private toothpick(start: THREE.Vector3, ahead: THREE.Vector3, level: number): Flying {
    this.glows.add({ at: start, color: hdr(0xffc878, 2.4), size: [0.34 + level * 0.06, 0.1], life: 0.07 });
    for (let i = 0; i < 2; i++) this.glows.add({ at: start, velocity: ahead.clone().multiplyScalar(between(1, 3)).add(scatter(0.6, 0.8)), color: FIRE, toColor: EMBER, size: [0.07, 0.02], life: 0.16, gravity: 0.5 });
    const pick = new THREE.Mesh(
      cached('flying toothpick', () => bake([
        { geometry: new THREE.CylinderGeometry(0.026, 0.026, 0.42, 6).rotateX(Math.PI / 2), color: 0xffe2a8, glow: 0.5 },
        { geometry: new THREE.ConeGeometry(0.026, 0.14, 6).rotateX(Math.PI / 2).translate(0, 0, 0.28), color: 0xd88a3a, glow: 0.5 },
      ])),
      material,
    );
    const trail = streak(STREAKS.pick);
    trail.scale.set(0.07 + level * 0.02, 0.07 + level * 0.02, 0.9 + level * 0.25);
    const land = (end: THREE.Vector3) => {
      const share = this.land(end);
      this.crumbs.burst(end, 2 + level, { color: 0xf0cf94, size: 0.045, power: 0.7, life: 0.35 });
      this.glows.add({ at: end, color: hdr(0xffd890, 1.4), size: [0.3, 0.12], life: 0.08, alpha: share });
    };
    return { object: new THREE.Group().add(pick, trail), start, arc: 0, land };
  }

  private popcornShot(start: THREE.Vector3, ahead: THREE.Vector3, level: number, splash: number): Flying {
    this.flash(start, 0xffb040, 16, 0.14);
    this.glows.add({ at: start, color: hdr(0xffc860, 3), size: [0.7, 0.3], life: 0.1 });
    for (let i = 0; i < 6; i++) {
      this.glows.add({ at: start, velocity: ahead.clone().multiplyScalar(between(0.4, 1.4)).add(scatter(0.5, 1.4)), color: STEAM, size: [0.22, 0.65], life: between(0.35, 0.7), alpha: 0.32, solid: 1, drag: 2, gravity: -0.05 });
    }
    this.popcorn.burst(start, 3 + level, { size: 0.07, power: 0.6, life: 0.6 });
    const shell = new THREE.Mesh(cached('popcorn shell', () => popcornGeometry(0.19)), material);
    shell.castShadow = true;
    const spin = new THREE.Vector3().randomDirection();
    let owed = 0;
    return {
      object: shell,
      start,
      arc: 1.25,
      land: end => {
        const share = this.land(end);
        this.flash(end, 0xffb347, 26 * share, 0.22);
        this.glows.add({ at: end, color: HOT, size: [0.4, splash * 1.5], life: 0.12, alpha: 0.75 * share });
        this.popcorn.burst(end, 9 + level * 4, { size: 0.085, power: 0.85 + level * 0.12, life: 0.9 });
        this.ring(end, hdr(0xffd070, 1.1 * share), splash, 0.3);
        this.blot(end, 0xffc648, splash * 0.62, 0.42, 1.1);
        for (let i = 0; i < (7 + level * 2) * share; i++) {
          this.glows.add({ at: end, velocity: scatter(splash * 1.7, 1.1), color: STEAM, size: [0.3, 0.9], life: between(0.4, 0.8), alpha: 0.28, solid: 1, drag: 3, gravity: -0.06 });
          this.glows.add({ at: end, velocity: scatter(splash * 3.2, 3), color: FIRE, toColor: EMBER, size: [0.09, 0.03], life: between(0.2, 0.45), gravity: 0.8 });
        }
      },
      also: (t, dt) => {
        // A kernel leaves the tower and pops on its way.
        shell.scale.setScalar(0.55 + t * 0.9);
        shell.quaternion.setFromAxisAngle(spin, t * 9);
        for (owed += dt; owed > 0.018; owed -= 0.018) {
          this.glows.add({ at: shell.position, velocity: scatter(0.2, 0.2), color: hdr(0xffc040, 1.6), toColor: EMBER, size: [0.17, 0.05], life: 0.22 });
        }
      },
    };
  }

  private iceShard(start: THREE.Vector3, ahead: THREE.Vector3, level: number): Flying {
    this.flash(start, 0x66c8ff, 12, 0.16);
    this.glows.add({ at: start, color: PALE, size: [0.75, 0.2], life: 0.14 });
    const shard = new THREE.Mesh(cached('flying shard', () => new THREE.OctahedronGeometry(1).scale(0.09, 0.09, 0.32)), iceMaterial);
    const trail = streak(STREAKS.frost);
    trail.scale.set(0.24 + level * 0.05, 0.24 + level * 0.05, 1.3);
    const object = new THREE.Group().add(shard, trail);
    const across = new THREE.Vector3(ahead.z, 0, -ahead.x);
    let owed = 0;
    return {
      object,
      start,
      arc: 0.12,
      land: end => {
        const share = this.land(end);
        this.flash(end, 0x66c8ff, 20 * share, 0.28);
        this.glows.add({ at: end, color: PALE, size: [0.4, 1.1 + level * 0.15], life: 0.14, alpha: 0.7 * share });
        this.ring(end, FROST.clone().multiplyScalar(share), 0.75 + level * 0.12, 0.32);
        this.blot(end, 0x8fd0ff, 0.55 + level * 0.08, 0.38, 1.4);
        this.ice.burst(end, 5 + level * 2, { size: 0.05, power: 0.8, life: 0.5 });
        this.spike(end, 0.42 + level * 0.09, 0.7);
        for (let i = 0; i < 7 * share; i++) this.glows.add({ at: end, velocity: scatter(1.5, 0.7), color: new THREE.Color(0.6, 0.82, 1), size: [0.25, 0.75], life: between(0.4, 0.9), alpha: 0.24, solid: 0.85, drag: 3 });
      },
      also: (t, dt) => {
        shard.rotation.z = t * 14;
        // Two threads of frost wind around the path.
        for (owed += dt; owed > 0.008; owed -= 0.008) {
          for (const turn of [0, Math.PI]) {
            const a = t * 20 + turn;
            const at = object.position.clone().addScaledVector(across, Math.cos(a) * 0.13);
            at.y += Math.sin(a) * 0.13;
            this.glows.add({ at, velocity: scatter(0.15, 0.15), color: FROST, size: [0.12, 0.03], life: between(0.2, 0.4) });
          }
        }
      },
    };
  }

  private chiliShot(start: THREE.Vector3, ahead: THREE.Vector3, level: number): Flying {
    // Dragon's breath out of the muzzle.
    this.flash(start, 0xff7a28, 30, 0.2);
    this.glows.add({ at: start, color: HOT, size: [0.75, 0.3], life: 0.1, alpha: 0.8 });
    for (let i = 0; i < 14 + level * 4; i++) {
      this.glows.add({ at: start, velocity: ahead.clone().multiplyScalar(between(1.5, 6)).add(scatter(0.7, 0.8)), color: FIRE, toColor: EMBER, size: [0.18, between(0.22, 0.42)], life: between(0.14, 0.36), alpha: 0.75, drag: 5 });
    }
    for (let i = 0; i < 4; i++) this.glows.add({ at: start, velocity: ahead.clone().multiplyScalar(between(0.3, 1.2)).add(scatter(0.3, 0.7)), color: SMOKE, size: [0.2, 0.7], life: between(0.5, 0.9), alpha: 0.35, solid: 1, drag: 2, gravity: -0.05 });
    const trail = streak(STREAKS.chili);
    trail.scale.set(0.3, 0.3, 1.4);
    const object = new THREE.Group().add(new THREE.Mesh(chiliGeometry(), material), trail);
    const land = (end: THREE.Vector3) => {
      // The path stays lit for a moment.
      const beam = streak(STREAKS.chili);
      beam.position.copy(end);
      beam.lookAt(end.clone().multiplyScalar(2).sub(start));
      const length = start.distanceTo(end);
      this.play({ object: beam, age: 0, life: 0.24, move: t => beam.scale.set(0.3 * (1 - t) ** 2 + 0.001, 0.3 * (1 - t) ** 2 + 0.001, length * 1.05) });

      const share = this.land(end);
      this.flash(end, 0xff5a18, 40 * share, 0.32);
      this.glows.add({ at: end, color: HOT, toColor: FIRE, size: [0.45, 1.2 + level * 0.2], life: 0.16, alpha: 0.8 * share });
      this.ring(end, hdr(0xff8a30, 1.5 * share), 0.8 + level * 0.1, 0.26);
      this.blot(end, 0x140604, 0.5 + level * 0.08, 0.6, 1.6);
      for (let i = 0; i < (14 + level * 5) * share; i++) {
        this.glows.add({ at: end, velocity: scatter(1.9, 2.4), color: FIRE, toColor: EMBER, size: [0.55, 0.16], life: between(0.22, 0.55), alpha: 0.7, drag: 3, gravity: -0.12 });
        if (i % 2) this.glows.add({ at: end, velocity: scatter(3.4, 4.2), color: HOT, toColor: EMBER, size: [0.07, 0.03], life: between(0.4, 0.8), gravity: 0.9 });
      }
      for (let i = 0; i < 5; i++) this.glows.add({ at: end, velocity: scatter(0.6, 1.3), color: SMOKE, size: [0.35, 1], life: between(0.6, 1.1), alpha: 0.4, solid: 1, drag: 1.5, gravity: -0.05 });
    };
    let owed = 0;
    const also = (_t: number, dt: number) => {
      for (owed += dt; owed > 0.006; owed -= 0.006) {
        this.glows.add({ at: object.position, velocity: scatter(0.5, 0.5), color: FIRE, toColor: EMBER, size: [0.26, 0.08], life: between(0.12, 0.28), alpha: 0.7 });
      }
    };
    return { object, start, arc: 0, land, also };
  }

  /** A cloud of pepper that rolls out to the mill's reach. */
  private pepper(at: Point, radius: number, level: number): void {
    const middle = spot(at, 0.35);
    this.ring(middle, hdr(0xcbb4ff, 0.5 + level * 0.1), radius, 0.35);
    for (let i = 0; i < 10 + level * 3; i++) {
      this.glows.add({ at: middle, velocity: scatter(radius * 3.4, 0.7, 0.6), color: PEPPER, size: [0.16, 0.5], life: between(0.3, 0.55), alpha: 0.34, solid: 1, drag: 3 });
    }
    this.crumbs.burst(middle, 4 + level * 2, { color: 0x2a1d1a, size: 0.04, power: 0.9, life: 0.4 });
  }

  /** Butter burning low on the counter. */
  private fire(at: Point, radius: number, seconds: number): void {
    const middle = spot(at, 0.1);
    this.blot(middle, 0xff9a1f, radius, 0.4, seconds);
    let owed = 0;
    this.play({
      object: new THREE.Group(),
      age: 0,
      life: seconds,
      move: (_t, dt) => {
        for (owed += dt; owed > 0.05; owed -= 0.05) {
          const a = Math.random() * Math.PI * 2;
          const out = Math.sqrt(Math.random()) * radius * 0.85;
          const from = new THREE.Vector3(at.x + Math.cos(a) * out, 0.1, at.y + Math.sin(a) * out);
          this.glows.add({ at: from, velocity: scatter(0.15, 0.9), color: FIRE, toColor: EMBER, size: [0.24, 0.06], life: between(0.25, 0.5), alpha: 0.6, gravity: -0.05 });
        }
      },
    });
  }

  /** The half of a toothpick that flies on. */
  private splinter(from: Point, at: Point): void {
    const end = spot(at, HIT_HEIGHT);
    const start = spot(from, HIT_HEIGHT);
    const length = start.distanceTo(end);
    if (length < 0.01) return;
    const line = streak(STREAKS.pick);
    line.position.copy(end);
    line.lookAt(end.clone().multiplyScalar(2).sub(start));
    this.play({ object: line, age: 0, life: 0.12, move: t => line.scale.set(0.1 * (1 - t) + 0.001, 0.1 * (1 - t) + 0.001, length) });
  }

  // ---------- Powers ----------

  /** Sprinkles and a pink swirl over one tower. */
  private sugarRush(at: Point): void {
    this.sparkle(at, 0xff4fa8);
    for (const color of SPRINKLES) this.crumbs.burst(spot(at, 1), 2, { color, size: 0.06, power: 0.9, life: 0.9 });
  }

  private power(kind: AimedPower, at: Point, radius: number): void {
    this.startShake();
    if (kind === 'freeze') this.deepFreeze(at, radius);
    else this.boilingKettle(at, radius);
  }

  private deepFreeze(at: Point, radius: number): void {
    const { freeze } = POWERS.freeze;
    const middle = spot(at, 0.3);
    this.flash(spot(at, 1.2), 0x5cc4ff, 90, 0.7, radius * 4);
    this.glows.add({ at: middle, color: PALE, size: [1, radius * 3], life: 0.3 });
    this.ring(middle, FROST, radius, 0.45);
    this.ring(middle, PALE, radius * 0.7, 0.6);
    this.blot(middle, 0x8fd0ff, radius * 1.02, 0.5, freeze! + 0.4);
    this.ice.burst(middle, 34, { size: 0.09, power: 1.7, life: 0.9 });
    // A crown of ice around the edge for as long as the bugs stand still.
    const spots = 16;
    for (let i = 0; i < spots; i++) {
      const a = (i / spots) * Math.PI * 2 + between(-0.08, 0.08);
      this.spike(new THREE.Vector3(at.x + Math.cos(a) * radius, 0, at.y + Math.sin(a) * radius), between(0.4, 0.75), freeze!);
    }
    for (let i = 0; i < 46; i++) {
      const a = Math.random() * Math.PI * 2;
      const out = Math.sqrt(Math.random()) * radius;
      const from = new THREE.Vector3(at.x + Math.cos(a) * out, 0.15, at.y + Math.sin(a) * out);
      this.glows.add({ at: from, velocity: scatter(0.4, 0.25), color: new THREE.Color(0.6, 0.82, 1), size: [0.5, 1.5], life: between(1, freeze!), alpha: 0.13, solid: 0.9, drag: 1 });
      this.glows.add({ at: from, velocity: scatter(0.3, 1.1), color: PALE, size: [0.09, 0.02], life: between(0.6, 2), gravity: -0.01, drag: 1 });
    }
  }

  private boilingKettle(at: Point, radius: number): void {
    const middle = spot(at, 0.2);
    this.flash(spot(at, 1), 0xffc890, 90, 0.5, radius * 4);
    this.glows.add({ at: middle, color: hdr(0xfff0d8, 2.6), size: [1, radius * 2.6], life: 0.22 });
    this.ring(middle, hdr(0xfff2dc, 1.8), radius, 0.35);
    this.ring(middle, hdr(0xffb060, 1.4), radius * 1.12, 0.6);
    this.blot(middle, 0x7fb4d8, radius, 0.42, 2.4);
    const { object, pose } = kettle();
    const spout = spot(at, SPOUT_HEIGHT);
    object.position.set(at.x, 0, at.y);
    let owed = 0;
    this.play({
      object,
      age: 0,
      life: 1.5,
      move: (t, dt) => {
        const pouring = pose(t);
        if (!pouring) return;
        for (owed += dt; owed > 0.014; owed -= 0.014) {
          this.glows.add({ at: middle, velocity: scatter(radius * 3, 2.2), color: hdr(0xd8f0ff, 1.1), size: [0.12, 0.04], life: between(0.25, 0.5), gravity: 0.9 });
          this.glows.add({ at: middle, velocity: scatter(radius * 1.6, 1.8), color: STEAM, size: [0.5, 1.7], life: between(0.6, 1.4), alpha: 0.2, solid: 1, drag: 2.2, gravity: -0.12 });
        }
        this.glows.add({ at: spout, velocity: scatter(0.3, 0.8), color: STEAM, size: [0.2, 0.7], life: 0.6, alpha: 0.2, solid: 1, gravity: -0.1 });
      },
    });
    // The splash itself, all at once.
    for (let i = 0; i < 40; i++) {
      this.glows.add({ at: middle, velocity: scatter(radius * 4, 4.5, 0.5), color: hdr(0xe4f6ff, 1.4), size: [0.16, 0.05], life: between(0.3, 0.7), gravity: 1, drag: 1.5 });
      this.glows.add({ at: middle, velocity: scatter(radius * 2.6, 1.6, 0.2), color: STEAM, size: [0.6, 1.9], life: between(0.7, 1.6), alpha: 0.2, solid: 1, drag: 2.4, gravity: -0.1 });
    }
  }

  // ---------- Everything else ----------

  private kill(at: Point, enemy: EnemyKind, amount: number): void {
    const boss = BOSSES.has(enemy);
    const from = spot(at, 0.3);
    const burst = { power: boss ? 1.6 : 1, size: 0.08, life: 0.5 };
    this.crumbs.burst(from, boss ? 40 : 6, { ...burst, color: BUG_COLORS[enemy] });
    this.crumbs.burst(from, boss ? 40 : 5, { ...burst, color: CRUMB });
    if (enemy !== 'swarm') this.blot(from, BUG_COLORS[enemy], boss ? 1 : 0.32, 0.55, 1.5);
    this.glows.add({ at: from, color: hdr(CRUMB, 1.5), size: [0.3, boss ? 2.4 : 0.9], life: 0.16 });
    this.floatText(at, `+${amount}`, boss ? 1.8 : 1);
    if (boss) {
      this.ring(from, hdr(0xffe0a0, 2), 2, 0.5);
      this.startShake();
    }
  }

  /** A green breath from a snail. */
  private heal(at: Point, radius: number): void {
    this.ring(spot(at, 0.1), hdr(0x5fe08a, 1.1), radius, 0.6);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const from = new THREE.Vector3(at.x + Math.cos(a) * radius * 0.6, 0.15, at.y + Math.sin(a) * radius * 0.6);
      this.glows.add({ at: from, velocity: scatter(0.2, 1.3, 0.6), color: hdr(0x7dffa0, 1.4), size: [0.14, 0.04], life: between(0.5, 0.9), drag: 1 });
    }
  }

  /** A thread from a spider to the tower it ties up. */
  private spin(from: Point, at: Point): void {
    const start = spot(from, 0.4);
    const end = spot(at, 0.6);
    const thread = streak(STREAKS.silk);
    thread.position.copy(end);
    thread.lookAt(end.clone().multiplyScalar(2).sub(start));
    const length = start.distanceTo(end);
    this.play({ object: thread, age: 0, life: 0.45, move: t => thread.scale.set(0.16 * (1 - t) + 0.001, 0.16 * (1 - t) + 0.001, length) });
    for (let i = 0; i < 10; i++) this.glows.add({ at: end, velocity: scatter(1.2, 1), color: new THREE.Color(0.85, 0.88, 1), size: [0.12, 0.3], life: between(0.25, 0.5), alpha: 0.3, solid: 1, drag: 3 });
  }

  private dust(at: Point): void {
    for (let i = 0; i < 12; i++) this.glows.add({ at: spot(at, 0.1), velocity: scatter(2, 0.5, 0.7), color: new THREE.Color(0.75, 0.66, 0.56), size: [0.2, 0.6], life: between(0.35, 0.6), alpha: 0.28, solid: 1, drag: 4 });
  }

  private sparkle(at: Point, color: number): void {
    this.ring(spot(at, 0.1), hdr(color, 2.6), 0.95, 0.45);
    this.flash(spot(at, 1), color, 24, 0.4);
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 4;
      const from = new THREE.Vector3(at.x + Math.cos(a) * 0.45, 0.1 + (i / 26) * 0.5, at.y + Math.sin(a) * 0.45);
      this.glows.add({ at: from, velocity: new THREE.Vector3(-Math.sin(a) * 0.8, between(1, 2.2), Math.cos(a) * 0.8), color: i % 2 ? hdr(0xffd36a, 3) : hdr(color, 2.6), size: [0.13, 0.03], life: between(0.4, 0.9), drag: 1.5 });
    }
  }

  /** Notes that a shot landed; returns how bright it may be, less for each other one there. */
  private land({ x, z }: THREE.Vector3): number {
    const others = this.landed.filter(l => Math.hypot(l.x - x, l.z - z) < CROWD_TILES).length;
    this.landed.push({ x, z, age: 0 });
    return 1 / (1 + others * 0.7);
  }

  /** Borrows the spare light that is closest to going out. */
  private flash(at: THREE.Vector3, color: number, strength: number, life: number, reach = 4.5): void {
    const dimmest = this.lights.reduce((a, b) => (b.lamp.intensity < a.lamp.intensity ? b : a));
    if (dimmest.lamp.intensity > strength * 0.4) return;
    dimmest.lamp.color.set(color);
    dimmest.lamp.distance = reach;
    dimmest.lamp.position.set(at.x, at.y + 0.35, at.z);
    Object.assign(dimmest, { strength: strength * (this.calm ? 0.15 : 0.4), age: 0, life });
    dimmest.lamp.intensity = dimmest.strength;
  }

  private ring(at: THREE.Vector3, color: THREE.Color, radius: number, life: number): void {
    const look = new THREE.MeshBasicMaterial({ color, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const object = new THREE.Mesh(RING, look);
    object.position.set(at.x, 0.12, at.z);
    this.play({
      object,
      age: 0,
      life,
      move(t) {
        object.scale.setScalar(radius * (0.15 + 0.85 * (1 - (1 - t) ** 3)));
        look.opacity = (1 - t) ** 1.5;
      },
      done: () => look.dispose(),
    });
  }

  /** A stain on the counter that fades. */
  private blot(at: THREE.Vector3, color: number, radius: number, opacity: number, life: number): void {
    const look = new THREE.MeshBasicMaterial({ color, vertexColors: true, transparent: true, depthWrite: false });
    const object = new THREE.Mesh(BLOT, look);
    // Each a hair higher than the last, so two of them never flicker.
    object.position.set(at.x, 0.062 + (this.shots % 20) * 0.0006, at.z);
    object.rotation.y = Math.random() * Math.PI * 2;
    this.play({
      object,
      age: 0,
      life,
      move(t) {
        object.scale.setScalar(radius * Math.min(1, 0.4 + t * 14));
        look.opacity = opacity * Math.min(1, (1 - t) * 2.5);
      },
      done: () => look.dispose(),
    });
  }

  /** Ice that shoots up out of the counter, stands, and sinks back. */
  private spike(at: THREE.Vector3, size: number, life: number): void {
    const object = new THREE.Mesh(spikes(), iceMaterial);
    object.position.set(at.x, 0.04, at.z);
    object.rotation.y = Math.random() * Math.PI * 2;
    this.play({
      object,
      age: 0,
      life,
      move(t) {
        const up = Math.min(1, (t * life) / 0.09);
        const over = 1 + 0.25 * Math.sin(Math.min(1, (t * life) / 0.25) * Math.PI);
        const down = Math.min(1, ((1 - t) * life) / 0.25);
        object.scale.set(size, size * up * over * down + 0.001, size);
      },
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
    item.move(0, 0);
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
        item.move(item.age / item.life, dt);
        this.timed.push(item);
      } else {
        this.scene.remove(item.object);
        item.done?.();
      }
    }
  }
}
