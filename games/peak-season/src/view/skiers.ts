import * as THREE from 'three';
import { boards, CROWD, FALL, type GuestKind, GUESTS } from '../data/guests';
import type { Guest, LiftState, Resort } from '../sim/resort';
import { along } from '../sim/slope';
import type { Terrain } from '../sim/terrain';
import { BOARDERS, Crowd, FIGURES, SLEDGER } from './figures';
import type { LiftViews } from './lifts';
import { parkSpots } from './slopes';
import { SCALE } from './world';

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
const PUFFS = 620;
const PUFF_LIFE = 0.55;

export class SkierViews {
  readonly group = new THREE.Group();
  private readonly skiing = new Crowd(FIGURES.ski, CROWD.max);
  private readonly standing = new Crowd(FIGURES.stand, CROWD.max);
  private readonly sitting = new Crowd(FIGURES.sit, CROWD.max);
  private readonly sledging = new Crowd(SLEDGER, CROWD.max);
  private readonly boarding = { ride: new Crowd(BOARDERS.ride, CROWD.max), wait: new Crowd(BOARDERS.wait, CROWD.max), carry: new Crowd(BOARDERS.carry, CROWD.max), sit: new Crowd(BOARDERS.sit, CROWD.max) };
  private readonly crowds = [this.skiing, this.standing, this.sitting, this.sledging, ...Object.values(this.boarding)];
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
    this.puffs.frustumCulled = false;
    this.puffs.count = 0;
    this.group.add(...this.crowds.flatMap(c => c.meshes), this.puffs);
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
    /** How many already sit on each chair. */
    const taken = new Map<string, number>();
    for (const crowd of this.crowds) crowd.begin(size);

    for (const guest of guests) {
      let { x, z } = guest.at;
      const before = this.last.get(guest.id);
      let angle = before?.turn ?? 0;
      let roll = 0;
      let pitch = 0;
      let air = 0;
      let sits = false;
      const { edge } = guest;
      const board = boards(guest);
      if (guest.doing === 'skiing' && edge?.kind === 'ski') {
        const { path, length } = edge.slope;
        const at = edge.start + guest.done;
        const [a, b] = [along(path, at - 16), along(path, at + 16)];
        const run = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const [fx, fz] = [(b.x - a.x) / run, (b.z - a.z) / run];
        const { use } = edge.slope;
        sits = use === 'sledge';
        const lean = sits ? 0.15 : TURNS[guest.kind].lean * (board ? 1.25 : 1);
        // Long, even turns in deep snow.
        const long = use === 'powder' ? 62 : sits ? 70 : TURNS[guest.kind].long * (board ? 1.2 : 1);
        // Wider slopes leave room for wider turns, and people spread out more.
        const wide = use === 'powder' ? 4.5 : sits ? 2 : use === 'park' ? 3 : TURNS[guest.kind].wide * Math.min(1.5, edge.slope.width / 36);
        const fade = Math.max(0, Math.min(1, at / 90, (length - at) / 90));
        const phase = (at / long) * Math.PI * 2 + guest.lane * 9;
        const side = (Math.sin(phase) * wide + guest.lane * (sits ? 1.5 : use === 'powder' ? 4 : edge.slope.width / 6)) * fade;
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
            if (!rail && (guest.kind === 'expert' || (board && guest.lane > 0))) angle += f * Math.PI * 2 * Math.sign(guest.lane || 1);
            if (rail) angle += Math.PI / 2;
          }
        }
        if (guest.fallen) {
          // Over in a moment, some time in the snow, and slowly up again.
          const since = FALL.seconds - guest.fallen;
          const lying = Math.min(1, since / 0.3) * Math.min(1, guest.fallen / 0.7);
          const way = guest.lane < 0 ? -1 : 1;
          roll = way * lying * 1.4;
          angle += way * Math.min(1, since / 0.5) * lying * 1.3;
          air += lying * 1.3 * size;
          if (elapsed > 0 && since < 0.5) for (let k = 0; k < 2; k++) this.puff(x, z, Math.random() - 0.5, Math.random() - 0.5, size * 1.2);
        } else if (elapsed > 0 && hard > 0.45 && guest.speed > 4 && fade > 0.3 && Math.random() < elapsed * Math.min(3, guest.speed / 4) * 17 * hard) this.puff(x, z, -Math.sign(Math.sin(phase)) * fz, Math.sign(Math.sin(phase)) * fx, size);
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
      const seat = riding && lifts.models.get(riding.lift.id)?.seat(guest.done, riding.kind === 'down', (riding.lift as LiftState).clock, taken);
      if (seat) {
        position.copy(seat.at);
        [angle, pitch, roll] = [seat.turn, 0, seat.sway];
      } else position.set(x * SCALE, (terrain.height(x, z) + 1.8 + air) * SCALE, z * SCALE);
      this.last.set(guest.id, { x, z, turn: angle });
      // Inside a cabin, a bus or a restaurant.
      if (guest.doing === 'eating' || guest.bus || riding?.lift.type === 'gondola') continue;
      const drawn = seat ? Math.min(size, seat.sits ? seat.size : size) : size;
      matrix.compose(position, turn.setFromEuler(euler.set(pitch, angle, roll)), scale.setScalar(drawn));
      const crowd = sits ? this.sledging
        : board ? this.boarding[seat?.sits ? 'sit' : guest.doing === 'skiing' ? 'ride' : seat || guest.doing === 'queuing' ? 'wait' : 'carry']
        : seat?.sits ? this.sitting : guest.doing === 'skiing' ? this.skiing : this.standing;
      // Small differences, so a crowd isn't made of copies.
      crowd.add(matrix, color.set(GUESTS[guest.kind].color).offsetHSL(guest.lane * 0.045, 0, guest.lane * 0.09), guest.id);
      if (size > 0.1) this.drawn.set(guest.id, position.clone());
    }
    if (this.last.size > guests.length + 200) {
      const here = new Set(guests.map(g => g.id));
      for (const id of this.last.keys()) if (!here.has(id)) this.last.delete(id);
    }
    for (const crowd of this.crowds) crowd.end();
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
