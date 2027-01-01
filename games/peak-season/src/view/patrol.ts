import * as THREE from 'three';
import { GUESTS } from '../data/guests';
import { closest } from '../sim/network';
import { type Accident, asideOf, keepClear, type Pair } from '../sim/patrol';
import type { Guest, LiftState, Resort, SlopeState } from '../sim/resort';
import { along } from '../sim/slope';
import type { Terrain } from '../sim/terrain';
import { carveAt } from '../people/carving';
import { SKINS } from '../people/looks';
import { type Joints, onBack, solve } from '../people/pose';
import { fallPose } from './falls';
import { dress, outfit } from './fame';
import { Crowd, FIGURES, MAP, SEAT } from './figures';
import type { LiftViews } from './lifts';
import { clothesFor, type Look, type Stance } from './riders';
import { aboard, type CloseUp, glide, LIFE } from './skiers';
import { ABOVE } from './slopes';
import { mark } from './solids';
import { ball, bone, merged, painted, SCALE, soft, toy } from './world';

const MOST = 80;
const [RED, WHITE, DARK, YELLOW] = [0xd8202c, 0xf7f9fc, 0x1c2029, 0xf2c200];
/** On the map trousers and helmet follow from a number. This one gives dark trousers and a white helmet. */
const DRESS = 31;
/** Meters within which patrollers have joints, next to the player. */
const JOINTED = 170;
/** Meters from side to side in their turns, and for a left and a right one together. */
const TURN = { map: { wide: 7, long: 120 }, close: { wide: 4.5, long: 46 } };

const cross = (size: number, x: number, y: number, z: number, hex: number): THREE.BufferGeometry[] => [
  painted(new THREE.BoxGeometry(size, size * 0.32, 0.012).translate(x, y, z), hex), painted(new THREE.BoxGeometry(size * 0.32, size, 0.012).translate(x, y, z), hex),
];
/** A red backpack with a white cross. In meters, with the back of its owner at z = 0. */
const backpack = (): THREE.BufferGeometry => merged(
  soft(0.3, 0.42, 0.13, 0, 0, -0.065, RED), soft(0.24, 0.16, 0.05, 0, -0.1, -0.145, 0xa8141f), ...cross(0.19, 0, 0.07, -0.137, WHITE),
  ...[-1, 1].map(x => bone([x * 0.1, 0.2, -0.02], [x * 0.1, 0.24, 0.05], 0.018, 0.018, DARK, 5)),
);
/** Two skis stuck into the snow as a cross, which tells everyone from above that somebody lies below. */
const crossedSkis = (): THREE.BufferGeometry => {
  const ski = (lean: number, z: number) => {
    const parts = [soft(0.1, 1.72, 0.022, 0, 0.7, z, RED), soft(0.1, 0.26, 0.026, 0, 1.38, z, WHITE), soft(0.07, 0.3, 0.07, 0, 0.66, z + 0.03, DARK), painted(new THREE.CylinderGeometry(0.05, 0.05, 0.022, 12).rotateX(Math.PI / 2).translate(0, 1.56, z), RED)];
    return parts.map(p => p.translate(0, -0.72, 0).rotateZ(lean).translate(0, 0.72, 0));
  };
  return merged(...ski(0.5, -0.02), ...ski(-0.5, 0.02));
};
/** A rescue sled with two handles in front, facing +z. */
const sled = (): THREE.BufferGeometry[] => [
  soft(0.62, 0.1, 1.9, 0, 0.11, 0, 0xe8641b), ...[-1, 1].flatMap(x => [soft(0.05, 0.16, 1.85, x * 0.31, 0.2, 0, 0xe8641b), bone([x * 0.24, 0.2, 0.9], [x * 0.2, 0.72, 2], 0.018, 0.018, 0xb4bcc9, 6)]),
  bone([-0.2, 0.72, 2], [0.2, 0.72, 2], 0.02, 0.02, DARK, 6), soft(0.6, 0.2, 0.06, 0, 0.22, 0.93, 0xe8641b),
];
/** The same with somebody in a warm blanket on it. */
const loaded = (): THREE.BufferGeometry => {
  const skin = SKINS[0].getHex();
  return merged(
    ...sled(), soft(0.5, 0.26, 1.35, 0, 0.3, 0.12, YELLOW, 0.5), ...[-0.25, 0.15, 0.5].map(z => soft(0.64, 0.03, 0.07, 0, 0.42, z, DARK)),
    ball(0.115, 0, 0.34, -0.7, skin, 12), painted(new THREE.SphereGeometry(0.135, 14, 10).scale(1, 0.95, 1.05).translate(0, 0.35, -0.75), 0x2f343f), ...cross(0.2, 0, 0, 0, WHITE).map(c => c.rotateX(-Math.PI / 2).translate(0, 0.437, 0.32)),
  );
};

/** What patrollers wear. */
const uniform = (id: number): Look => ({ ...clothesFor(7_000 + id * 11), jacket: new THREE.Color(RED), second: new THREE.Color(WHITE), style: 1, trousers: new THREE.Color(DARK), helmet: new THREE.Color(WHITE), boot: new THREE.Color(DARK), pole: new THREE.Color(RED) });

const smooth = (v: number): number => {
  const f = Math.min(1, Math.max(0, v));
  return f * f * (3 - 2 * f);
};

/** Ski patrol on the slopes and lifts, and whoever they help. Drawn by `SkierViews`. */
export class PatrolView {
  readonly group = new THREE.Group();
  /** Where the first of each pair was drawn, for clicking on them. */
  readonly drawn = new Map<number, THREE.Vector3>();
  private readonly skiing = new Crowd(FIGURES.ski, MOST);
  private readonly standing = new Crowd(FIGURES.stand, MOST);
  private readonly sitting = new Crowd(FIGURES.sit, MOST);
  private readonly packs = new THREE.InstancedMesh(backpack(), toy, MOST);
  private readonly skis = new THREE.InstancedMesh(crossedSkis(), toy, MOST);
  private readonly empty = new THREE.InstancedMesh(merged(...sled()), toy, MOST);
  private readonly full = new THREE.InstancedMesh(loaded(), toy, MOST);
  private readonly things = [this.packs, this.skis, this.empty, this.full];
  private readonly looks = new Map<number, Look>();
  private readonly last = new Map<number, { x: number; z: number; turn: number }>();
  /** The same poses the figures on the map have. */
  private readonly poses = { ski: solve({ gear: 'skis', low: 0.3, lean: 0 }), stand: solve({ gear: 'skis', low: 0, lean: 0 }), sit: solve({ gear: 'skis', low: 0.16, lean: 0, sit: 1 }) };
  private close: CloseUp | null = null;
  private size = 1;

  constructor(private readonly terrain: Terrain) {
    for (const mesh of this.things) {
      mesh.frustumCulled = false;
      mesh.count = 0;
    }
    mark(this.packs, 'soft');
    this.group.add(...[this.skiing, this.standing, this.sitting].flatMap(c => c.meshes), ...this.things);
  }

  /** Units to a meter of a person, and how many meters of the mountain that is. */
  private get unit(): number {
    return this.close ? LIFE : MAP * this.size;
  }
  private get large(): number {
    return this.unit / SCALE;
  }

  /** `taken` counts who sits on each chair. Whoever is hurt goes into `guests`, for clicking on them. */
  update(resort: Resort, lifts: LiftViews, size: number, close: CloseUp | null, taken: Map<string, number>, guests: Map<number, THREE.Vector3>): void {
    [this.close, this.size] = [close, size];
    this.drawn.clear();
    for (const crowd of [this.skiing, this.standing, this.sitting]) crowd.begin(size, close !== null);
    for (const mesh of this.things) mesh.count = 0;
    for (const pair of resort.patrol.pairs) if (pair.doing !== 'in' && !pair.car) this.pair(resort, pair, lifts, taken, guests);
    for (const accident of resort.patrol.accidents) {
      const slope = resort.slopes.find(s => s.id === accident.slope);
      const guest = resort.guests.find(g => g.id === accident.guest);
      if (slope && guest && accident.state !== 'sled') this.accident(accident, slope, guest, guests);
    }
    for (const crowd of [this.skiing, this.standing, this.sitting]) crowd.end();
    for (const mesh of this.things) {
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  private put(mesh: THREE.InstancedMesh, matrix: THREE.Matrix4): void {
    if (mesh.count < MOST) mesh.setMatrixAt(mesh.count++, matrix);
  }

  /** Nobody crosses a slope while there is a race on it. */
  private away(x: number, z: number): boolean {
    const { close } = this;
    return close?.alone === true && close.slope !== null && closest(close.slope.path, { x, z }).away < close.slope.width / 2 + 5;
  }

  private ground(x: number, z: number): number {
    return this.terrain.height(x, z) + (this.close ? ABOVE.close : 1.8);
  }

  /** Stands on the snow, facing `angle`, and tipped as the ground is. */
  private stand(x: number, z: number, angle: number, roll = 0, tipped = true): THREE.Matrix4 {
    const { terrain } = this;
    const [dx, dz] = [Math.sin(angle) * 4, Math.cos(angle) * 4];
    const pitch = tipped ? Math.atan2(terrain.height(x - dx, z - dz) - terrain.height(x + dx, z + dz), 8) : 0;
    return new THREE.Matrix4().compose(new THREE.Vector3(x, this.ground(x, z), z).multiplyScalar(SCALE), new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, angle, roll, 'YXZ')), new THREE.Vector3().setScalar(this.unit));
  }

  private lookOf(id: number): Look {
    let look = this.looks.get(id);
    if (!look) this.looks.set(id, (look = uniform(id)));
    return look;
  }

  /** A patroller. `root` turns meters into units; `pose` is for the map, `stance` or `joints` for close up. */
  private person(root: THREE.Matrix4, id: number, pose: 'ski' | 'stand' | 'sit', stance: Stance, change?: (joints: Joints) => void): void {
    const { close } = this;
    const { x, z } = new THREE.Vector3().setFromMatrixPosition(root).divideScalar(SCALE);
    const near = close && Math.hypot(x - close.at.x, z - close.at.z) < JOINTED;
    let [joints, whole] = [this.poses[pose], root];
    if (near) {
      const look = this.lookOf(id);
      joints = solve(stance);
      change?.(joints);
      close.riders.pose(root, joints, look);
      whole = root.clone().scale(new THREE.Vector3().setScalar(look.size));
      if (pose !== 'sit') close.people.push({ id: -1000 - id, x, z });
    } else {
      // The figures already have the size of the map in them.
      const figure = root.clone().scale(new THREE.Vector3().setScalar(1 / MAP));
      ({ ski: this.skiing, stand: this.standing, sit: this.sitting })[pose].add(figure, new THREE.Color(RED), DRESS);
      // Those who sit are placed by their seat.
      if (pose === 'sit') whole = root.clone().multiply(new THREE.Matrix4().makeTranslation(0, -SEAT, 0));
    }
    this.put(this.packs, whole.multiply(new THREE.Matrix4().compose(onBack(joints, 0, 0.25, -0.13), joints.body, new THREE.Vector3(1, 1, 1))));
  }

  private pair(resort: Resort, pair: Pair, lifts: LiftViews, taken: Map<string, number>, guests: Map<number, THREE.Vector3>): void {
    const { close, large } = this;
    const { edge } = pair;
    const call = resort.patrol.callOf(pair);
    let [{ x, z }, { done }] = [pair.at, pair];
    const old = close?.before.patrol.get(pair.id);
    if (close && old) {
      [x, z] = [old.x + (x - old.x) * close.part, old.z + (z - old.z) * close.part];
      if (old.edge === edge) done = old.done + (done - old.done) * close.part;
    }
    const time = (close?.clock ?? 0) + pair.id * 7;
    const show = (root: THREE.Matrix4, i: number) => {
      if (i > 0) return;
      const at = new THREE.Vector3().setFromMatrixPosition(root);
      this.drawn.set(pair.id, at);
      if (call?.state === 'sled') guests.set(call.guest, at);
    };

    if (pair.doing === 'helping') return show(this.stand(x, z, 0), 0);
    if (pair.doing === 'riding' && edge && edge.kind !== 'ski') {
      const { lift } = edge;
      const model = lifts.models.get(lift.id);
      for (const i of [0, 1]) {
        const seat = model?.seat(done, edge.kind === 'down', close ? glide(close, lift as LiftState) : (lift as LiftState).clock, taken);
        if (!seat || lift.type === 'gondola' || (close && seat.full)) return;
        const at = { x: seat.at.x / SCALE, z: seat.at.z / SCALE };
        const root = close
          ? aboard(seat, this.terrain.height(at.x, at.z), Math.atan2(lift.rise, lift.length))
          : new THREE.Matrix4().compose(seat.at, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, seat.turn, seat.sway, 'YXZ')), new THREE.Vector3().setScalar(MAP * Math.min(this.size, seat.sits ? seat.size : this.size)));
        this.person(root, pair.id * 2 + i, seat.sits ? 'sit' : 'stand', { gear: 'skis', low: 0.05, lean: 0, time, sit: seat.sits ? 1 : 0 });
        show(root, i);
      }
      return;
    }
    if (pair.doing === 'skiing' && edge?.kind === 'ski') {
      const slope = edge.slope as SlopeState;
      const { path, length, width } = slope;
      const { wide, long } = close ? TURN.close : TURN.map;
      const closures = resort.patrol.closuresOn(slope.id);
      const room = Math.max(0, width / 2 - wide - 4);
      const own = (((pair.id * 0.61803) % 1) * 2 - 1) * room * 0.7;
      const calm = call?.state === 'sled' ? 0.35 : 1;
      const phase = (at: number, i: number) => (at / long) * Math.PI * 2 + pair.id * 2.4 + i * 1.3;
      /** Where one of them is, `at` meters down the slope. */
      const spot = (at: number, i: number): { x: number; z: number } => {
        const fade = Math.max(0, Math.min(1, at / 40, (length - at) / 40));
        let side = (Math.sin(phase(at, i)) * wide * calm + own + i * 3) * fade;
        if (call && call.slope === slope.id) {
          // To whoever lies there, and from there back to the middle.
          const there = call.state === 'waiting' ? smooth((at - call.at + 70) / 55) : 1 - smooth((at - call.at) / 60);
          side = keepClear(closures.filter(c => c !== call), at, side, width);
          side += (asideOf(call, width) - side) * there;
        } else side = keepClear(closures, at, side, width);
        const [a, b, middle] = [along(path, at - 9), along(path, at + 9), along(path, at)];
        const run = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        return { x: middle.x - ((b.z - a.z) / run) * side, z: middle.z + ((b.x - a.x) / run) * side };
      };
      const gap = large * 1.9;
      const behind = Math.max(9, gap * (call ? 2.1 : 1.3));
      const rests = pair.rest > 0;
      const facing = (at: number, i: number) => {
        const [a, b] = [spot(at - 2, i), spot(at + 2, i)];
        return Math.atan2(b.x - a.x, b.z - a.z);
      };
      for (const i of [0, 1]) {
        const at = Math.max(3, edge.start + done - i * behind);
        const p = spot(at, i);
        if (this.away(p.x, p.z)) continue;
        // To look around they stand across the slope.
        const angle = facing(at, i) + (rests ? (own < 0 ? 1 : -1) * 1.3 : 0);
        const turning = rests ? 0 : Math.min(1, pair.speed / 4) * calm;
        const carve = carveAt(phase(at, i), turning * 0.8, 'expert');
        const root = this.stand(p.x, p.z, angle, close || rests ? 0 : -Math.sin(phase(at, i)) * 0.32 * turning, !rests);
        this.person(root, pair.id * 2 + i, rests ? 'stand' : 'ski', rests ? { gear: 'skis', low: 0.02, lean: 0, time } : { gear: 'skis', low: 0.24, lean: carve.lean, carve, time });
        show(root, i);
        if (i > 0 || !call) continue;
        const back = Math.max(1, at - gap);
        const s = spot(back, 0);
        this.put(call.state === 'sled' ? this.full : this.empty, this.stand(s.x, s.z, Math.atan2(p.x - s.x, p.z - s.z)));
      }
      return;
    }
    // On foot, or looking around at the top of a lift.
    const before = this.last.get(pair.id);
    const moved = before && Math.hypot(x - before.x, z - before.z) > 0.03;
    const angle = moved ? Math.atan2(x - before.x, z - before.z) : (before?.turn ?? 0);
    this.last.set(pair.id, { x, z, turn: angle });
    for (const i of [0, 1]) {
      const apart = i * Math.max(2, large * 1.1);
      const root = this.stand(x + Math.cos(angle) * apart - Math.sin(angle) * apart * 0.5, z - Math.sin(angle) * apart - Math.cos(angle) * apart * 0.5, angle + (moved ? 0 : i * 0.9), 0, false);
      this.person(root, pair.id * 2 + i, 'stand', { gear: 'skis', low: 0.05, lean: 0, time: time + i * 3 });
      show(root, i);
    }
  }

  /** Somebody in the snow, and once help is there the crossed skis above them and a patroller on each side. */
  private accident(accident: Accident, slope: SlopeState, guest: Guest, guests: Map<number, THREE.Vector3>): void {
    const { close, large, terrain } = this;
    const { path, width } = slope;
    const side = asideOf(accident, width);
    const at = (meters: number, more = 0) => {
      const [a, b, middle] = [along(path, meters - 9), along(path, meters + 9), along(path, meters)];
      const run = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const [fx, fz] = [(b.x - a.x) / run, (b.z - a.z) / run];
      return { x: middle.x - fz * (side + more), z: middle.z + fx * (side + more), down: Math.atan2(fx, fz) };
    };
    const lies = at(accident.at);
    if (this.away(lies.x, lies.z)) return;
    const across = lies.down + Math.PI / 2;
    const near = close && Math.hypot(lies.x - close.at.x, lies.z - close.at.z) < JOINTED;
    const middle = new THREE.Vector3(lies.x, this.ground(lies.x, lies.z), lies.z).multiplyScalar(SCALE);
    guests.set(guest.id, middle);
    if (near) {
      // Sitting in the snow, holding still.
      const normal = new THREE.Vector3(terrain.height(lies.x - 1, lies.z) - terrain.height(lies.x + 1, lies.z), 2, terrain.height(lies.x, lies.z - 1) - terrain.height(lies.x, lies.z + 1)).normalize();
      const { turn, offset, stance } = fallPose('sit', 0.6, 1, across, normal, LIFE / SCALE);
      const root = new THREE.Matrix4().compose(new THREE.Vector3(lies.x, terrain.height(lies.x, lies.z) + ABOVE.close, lies.z).add(offset).multiplyScalar(SCALE), turn, new THREE.Vector3().setScalar(LIFE));
      close.riders.add(root, { gear: 'skis', time: close.clock, ...stance, flail: 0, lost: [true, true] }, dress(guest));
      close.people.push({ id: guest.id, x: lies.x, z: lies.z });
    } else {
      const root = this.stand(lies.x, lies.z, across, 1.4);
      root.elements[13] += this.unit * 0.18;
      this.skiing.add(root.scale(new THREE.Vector3().setScalar(1 / MAP)), ...outfit(guest, GUESTS[guest.kind].color, new THREE.Color(), guest.id));
    }
    if (accident.state !== 'helped' || accident.pair === null) return;
    // People on the map are so large that everything around them needs more room.
    const up = Math.min(34, Math.max(13, large * 2.6));
    const sign = at(accident.at - up);
    this.put(this.skis, this.stand(sign.x, sign.z, sign.down, 0, false).scale(new THREE.Vector3().setScalar(close ? 1 : 1.35)));
    // Their skis are in the snow, and their hands free.
    const bare = (joints: Joints) => void (joints.grips = [null, null]);
    const lost = [true, true];
    const time = (close?.clock ?? 0) + accident.pair;
    const helper = at(accident.at - large * 0.75);
    this.person(this.stand(helper.x, helper.z, helper.down, 0, false), accident.pair * 2, 'stand', { gear: 'skis', low: 1, lean: Math.sin(time * 0.9) * 0.05, time, lost }, bare);
    const guard = at(accident.at - up + large * 0.5, large * 1.1);
    this.person(this.stand(guard.x, guard.z, guard.down + Math.PI, 0, false), accident.pair * 2 + 1, 'stand', { gear: 'skis', low: 0, lean: 0, time, lost }, bare);
    const waits = at(accident.at + large * 0.3, large * 1.5);
    this.put(this.empty, this.stand(waits.x, waits.z, waits.down));
  }
}
