import * as THREE from 'three';
import { CROWD, type GuestKind, GUESTS } from '../data/guests';
import type { Guest, LiftState, Resort } from '../sim/resort';
import { along } from '../sim/slope';
import type { Terrain } from '../sim/terrain';
import type { LiftViews } from './lifts';
import { parkSpots } from './slopes';
import { box, merged, painted, SCALE, toy } from './world';

/** A box tilted forward (positive) or back around a joint. */
const limb = (w: number, h: number, d: number, x: number, y: number, z: number, tilt: number, hex = 0xffffff): THREE.BufferGeometry =>
  painted(new THREE.BoxGeometry(w, h, d).rotateX(tilt).translate(x, y, z), hex);

const PANTS = 0x2b3247;
const DARK = 0x1a1f2e;

/** Torso and arms, colored by the kind of guest. */
export const jacket = merged(
  limb(0.036, 0.04, 0.024, 0, 0.056, 0.006, 0.35),
  limb(0.01, 0.03, 0.011, -0.023, 0.056, 0.013, -0.75),
  limb(0.01, 0.03, 0.011, 0.023, 0.056, 0.013, -0.75),
);
jacket.deleteAttribute('color');

export const rest = merged(
  // Bent knees: shins forward, thighs back.
  ...[-0.0095, 0.0095].flatMap(x => [
    limb(0.012, 0.022, 0.014, x, 0.014, 0.003, 0.35, PANTS),
    limb(0.014, 0.024, 0.016, x, 0.031, 0, -0.5, PANTS),
    limb(0.012, 0.01, 0.022, x, 0.006, 0.002, 0, DARK),
    box(0.0085, 0.003, 0.118, x, 0.0015, 0.008, DARK),
    limb(0.0085, 0.003, 0.014, x, 0.0045, 0.071, -0.5, DARK),
  ]),
  painted(new THREE.SphereGeometry(0.0145, 10, 8).translate(0, 0.087, 0.016), 0xeab98f),
  painted(new THREE.SphereGeometry(0.0168, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55).rotateX(-0.3).translate(0, 0.09, 0.014), 0xf4f6fa),
  box(0.022, 0.008, 0.008, 0, 0.088, 0.029, 0x26324f),
  // Hands and poles, pointing back.
  ...[-0.027, 0.027].flatMap(x => [box(0.009, 0.009, 0.009, x, 0.048, 0.026, DARK), limb(0.0025, 0.062, 0.0025, x * 1.12, 0.026, 0.006, 0.75, 0x8b93a5)]),
);

/** Someone sitting on a wooden sledge, facing +z; the torso takes the color of the guest. */
const sitter = merged(limb(0.034, 0.036, 0.024, 0, 0.046, -0.012, -0.25), ...[-0.022, 0.022].map(x => limb(0.01, 0.01, 0.034, x, 0.045, 0.006, 0.3)));
sitter.deleteAttribute('color');
const sledge = merged(
  ...[-0.016, 0.016].flatMap(x => [box(0.004, 0.005, 0.085, x, 0.004, 0, 0x7a4a26), limb(0.004, 0.02, 0.004, x, 0.012, 0.044, 0.5, 0x7a4a26)]), box(0.038, 0.004, 0.07, 0, 0.018, -0.004, 0xc98a4b),
  ...[-0.009, 0.009].flatMap(x => [limb(0.012, 0.012, 0.034, x, 0.028, 0.018, 0.1, PANTS), limb(0.012, 0.016, 0.014, x, 0.024, 0.042, 0, DARK)]),
  painted(new THREE.SphereGeometry(0.0145, 10, 8).translate(0, 0.077, -0.012), 0xeab98f), painted(new THREE.SphereGeometry(0.0168, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55).rotateX(-0.2).translate(0, 0.08, -0.014), 0xe0402f),
);

/** How high a jump in the snow park is, and how long, in meters. */
const JUMP = { high: 9, long: 34 };

/** How each kind turns: meters to each side, and meters for a left and a right turn together. */
const TURNS: Record<GuestKind, { wide: number; long: number; lean: number }> = {
  beginner: { wide: 11, long: 85, lean: 0.12 },
  regular: { wide: 10, long: 130, lean: 0.38 },
  expert: { wide: 8.5, long: 165, lean: 0.6 },
};

interface Puff {
  at: THREE.Vector3;
  drift: THREE.Vector3;
  age: number;
}
const PUFFS = 260;
const PUFF_LIFE = 0.55;

export class SkierViews {
  readonly group = new THREE.Group();
  private readonly jackets = new THREE.InstancedMesh(jacket, new THREE.MeshStandardMaterial({ roughness: 0.7 }), CROWD.max);
  private readonly rests = new THREE.InstancedMesh(rest, toy, CROWD.max);
  private readonly sitters = new THREE.InstancedMesh(sitter, new THREE.MeshStandardMaterial({ roughness: 0.7 }), CROWD.max);
  private readonly sledges = new THREE.InstancedMesh(sledge, toy, CROWD.max);
  private readonly puffs = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.02, 0),
    new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xdfeaff, emissiveIntensity: 0.35, transparent: true, opacity: 0.75, depthWrite: false }),
    PUFFS,
  );
  private readonly spray: Puff[] = [];
  private readonly last = new Map<number, { x: number; z: number; turn: number }>();
  private time = 0;
  /** Where each guest was drawn, for clicking on them. */
  readonly drawn = new Map<number, THREE.Vector3>();

  constructor(private readonly terrain: Terrain) {
    this.group.add(this.jackets, this.rests, this.sitters, this.sledges, this.puffs);
    for (const mesh of [this.jackets, this.rests, this.sitters, this.sledges, this.puffs]) {
      mesh.frustumCulled = false;
      mesh.count = 0;
    }
    for (const mesh of [this.jackets, this.sitters]) mesh.setColorAt(0, new THREE.Color());
  }

  /** How steeply the ground falls in the direction someone faces, as an angle. */
  private pitch(x: number, z: number, angle: number): number {
    const [dx, dz] = [Math.sin(angle) * 7, Math.cos(angle) * 7];
    return Math.atan2(this.terrain.height(x - dx, z - dz) - this.terrain.height(x + dx, z + dz), 14);
  }

  update(resort: Resort, lifts: LiftViews, time: number, size: number): void {
    const { terrain } = this;
    const { guests } = resort;
    const elapsed = Math.max(0, Math.min(0.1, time - this.time));
    this.time = time;
    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const euler = new THREE.Euler(0, 0, 0, 'YXZ');
    const scale = new THREE.Vector3();
    const color = new THREE.Color();
    const position = new THREE.Vector3();
    const inLine = new Map<Guest, number>();
    for (const lift of resort.lifts) lift.queue.forEach((g, i) => inLine.set(g, i));
    this.drawn.clear();
    let sitting = 0;

    guests.forEach((guest, i) => {
      let { x, z } = guest.at;
      const before = this.last.get(guest.id);
      let angle = before?.turn ?? 0;
      let roll = 0;
      let pitch = 0;
      let air = 0;
      let sits = false;
      const { edge } = guest;
      if (guest.doing === 'skiing' && edge?.kind === 'ski') {
        const { path, length } = edge.slope;
        const at = edge.start + guest.done;
        const [a, b] = [along(path, at - 16), along(path, at + 16)];
        const run = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const [fx, fz] = [(b.x - a.x) / run, (b.z - a.z) / run];
        const { use } = edge.slope;
        sits = use === 'sledge';
        const lean = sits ? 0.15 : TURNS[guest.kind].lean;
        // Long, even turns in deep snow.
        const long = use === 'powder' ? 62 : sits ? 70 : TURNS[guest.kind].long;
        // Wider slopes leave room for wider turns.
        const wide = use === 'powder' ? 4.5 : sits ? 2 : use === 'park' ? 3 : TURNS[guest.kind].wide * Math.min(1.5, edge.slope.width / 36);
        const fade = Math.max(0, Math.min(1, at / 90, (length - at) / 90));
        const phase = (at / long) * Math.PI * 2 + guest.lane * 9;
        const side = (Math.sin(phase) * wide + guest.lane * (sits ? 1.5 : 4)) * fade;
        x -= fz * side;
        z += fx * side;
        // The skis point where the curve goes, turned a bit further as in a real carve.
        const across = Math.cos(phase) * ((wide * Math.PI * 2) / long) * fade * 1.5;
        angle = Math.atan2(fx - fz * across, fz + fx * across);
        roll = -Math.sin(phase) * lean * fade;
        pitch = this.pitch(x, z, angle);
        const hard = use === 'powder' ? 1 : Math.abs(Math.sin(phase));
        if (use === 'park' && guest.kind !== 'beginner') {
          // Off the jump, through the air, and some turn all the way around.
          const spots = parkSpots(length);
          const k = spots.findIndex(s => at > s + 5 && at < s + 5 + JUMP.long);
          if (k >= 0) {
            const f = (at - spots[k] - 5) / JUMP.long;
            const rail = k % 3 === 2;
            air = rail ? 3 : Math.sin(f * Math.PI) * JUMP.high * (0.7 + Math.abs(guest.lane) * 0.4) + 3 * (1 - f);
            if (!rail && guest.kind === 'expert') angle += f * Math.PI * 2 * Math.sign(guest.lane || 1);
            if (rail) angle += Math.PI / 2;
          }
        }
        if (elapsed > 0 && hard > 0.7 && guest.speed > 5 && fade > 0.5 && Math.random() < elapsed * 14) this.puff(x, z, -Math.sign(Math.sin(phase)) * fz, Math.sign(Math.sin(phase)) * fx, size);
      } else if (guest.doing === 'touring' && edge?.kind === 'ski') {
        // Beside the way down, one behind the other.
        const at = edge.slope.length - guest.done;
        const [a, b] = [along(edge.slope.path, at + 12), along(edge.slope.path, at - 12)];
        const run = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const [fx, fz] = [(b.x - a.x) / run, (b.z - a.z) / run];
        x += fz * 22;
        z -= fx * 22;
        angle = Math.atan2(fx, fz) + Math.sin(time * 9 + guest.lane * 5) * 0.12;
        pitch = this.pitch(x, z, angle) * 0.6;
      } else if (guest.doing === 'queuing' && edge?.kind === 'ride') {
        const { bottom, top, length } = edge.lift;
        const k = inLine.get(guest) ?? 0;
        const behind = 18 + Math.floor(k / 4) * 10;
        const side = ((k % 4) - 1.5) * 7;
        const [fx, fz] = [(top.x - bottom.x) / length, (top.z - bottom.z) / length];
        x = bottom.x - fx * behind - fz * side;
        z = bottom.z - fz * behind + fx * side;
        angle = Math.atan2(fx, fz);
      } else if (before && Math.hypot(x - before.x, z - before.z) > 0.05) {
        angle = Math.atan2(x - before.x, z - before.z);
      }
      const riding = guest.doing === 'riding' && edge && edge.kind !== 'ski' ? edge : null;
      if (riding) position.copy(lifts.models.get(riding.lift.id)?.seat(guest.done, riding.kind === 'down', (riding.lift as LiftState).clock) ?? position);
      else position.set(x * SCALE, (terrain.height(x, z) + 1.8 + air) * SCALE, z * SCALE);
      this.last.set(guest.id, { x, z, turn: angle });
      turn.setFromEuler(euler.set(pitch, angle, roll));
      // Inside a cabin, a bus or a restaurant.
      const hidden = guest.doing === 'eating' || guest.bus || riding?.lift.type === 'gondola';
      if (sits && !hidden) {
        this.sitters.setMatrixAt(sitting, matrix.compose(position, turn, scale.setScalar(size)));
        this.sledges.setMatrixAt(sitting, matrix);
        this.sitters.setColorAt(sitting++, color.set(GUESTS[guest.kind].color).offsetHSL(guest.lane * 0.04, 0, guest.lane * 0.07));
      }
      matrix.compose(position, turn, scale.setScalar(hidden || sits ? 0 : size));
      this.jackets.setMatrixAt(i, matrix);
      this.rests.setMatrixAt(i, matrix);
      // Small differences, so a crowd isn't made of copies.
      this.jackets.setColorAt(i, color.set(GUESTS[guest.kind].color).offsetHSL(guest.lane * 0.025, 0, guest.lane * 0.07));
      if (!hidden && size > 0.1) this.drawn.set(guest.id, position.clone());
    });
    if (this.last.size > guests.length + 200) {
      const here = new Set(guests.map(g => g.id));
      for (const id of this.last.keys()) if (!here.has(id)) this.last.delete(id);
    }
    for (const mesh of [this.jackets, this.rests]) {
      mesh.count = guests.length;
      mesh.instanceMatrix.needsUpdate = true;
    }
    for (const mesh of [this.sitters, this.sledges]) {
      mesh.count = sitting;
      mesh.instanceMatrix.needsUpdate = true;
    }
    for (const mesh of [this.jackets, this.sitters]) mesh.instanceColor!.needsUpdate = true;
    this.updateSpray(elapsed, size);
  }

  private puff(x: number, z: number, outX: number, outZ: number, size: number): void {
    if (this.spray.length >= PUFFS) return;
    const spread = () => (Math.random() - 0.5) * 0.1;
    this.spray.push({
      at: new THREE.Vector3(x * SCALE + spread() * size, (this.terrain.height(x, z) + 3) * SCALE, z * SCALE + spread() * size),
      drift: new THREE.Vector3(-outX * 0.12 + spread(), 0.1 + Math.random() * 0.08, -outZ * 0.12 + spread()).multiplyScalar(size),
      age: 0,
    });
  }

  private updateSpray(elapsed: number, size: number): void {
    const matrix = new THREE.Matrix4();
    for (const puff of this.spray) {
      puff.age += elapsed;
      puff.at.addScaledVector(puff.drift, elapsed);
      puff.drift.y -= 0.35 * size * elapsed;
    }
    for (let i = this.spray.length - 1; i >= 0; i--) if (this.spray[i].age > PUFF_LIFE) this.spray.splice(i, 1);
    this.spray.forEach((puff, i) => {
      const s = size * (0.35 + Math.sin((puff.age / PUFF_LIFE) * Math.PI) * 0.75);
      this.puffs.setMatrixAt(i, matrix.makeScale(s, s, s).setPosition(puff.at));
    });
    this.puffs.count = this.spray.length;
    this.puffs.instanceMatrix.needsUpdate = true;
  }
}
