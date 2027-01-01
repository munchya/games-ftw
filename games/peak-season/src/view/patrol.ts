import * as THREE from 'three';
import { boards, GUESTS } from '../data/guests';
import { FAVORS } from '../data/patrol';
import { closest } from '../sim/network';
import { type Accident, asideOf, type Favor, keepClear, type Left, type Pair, type Spot } from '../sim/patrol';
import type { Guest, LiftState, Resort, SlopeState } from '../sim/resort';
import { along } from '../sim/slope';
import type { Terrain } from '../sim/terrain';
import { carveAt } from '../people/carving';
import { SKINS } from '../people/looks';
import { type Joints, onBack, reach, solve } from '../people/pose';
import { fallPose } from './falls';
import { dress, outfit } from './fame';
import { Crowd, FIGURES, MAP, SEAT } from './figures';
import type { LiftViews } from './lifts';
import { clothesFor, type Look, type Stance } from './riders';
import { aboard, type CloseUp, glide, LIFE } from './skiers';
import { ABOVE } from './slopes';
import { mark } from './solids';
import { ball, bone, box, merged, painted, SCALE, SLOPE_COLORS, soft, toy } from './world';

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

/** One ski, flat on the snow. */
const ski = (): THREE.BufferGeometry => merged(soft(0.09, 0.022, 1.6, 0, 0.03, 0, 0x2f7de1), soft(0.085, 0.03, 0.2, 0, 0.05, 0.86, 0x2f7de1), soft(0.07, 0.06, 0.3, 0, 0.07, -0.05, DARK));
/** The stick and the top of a marker, the same as all others at a slope: thick on the map, thin for someone standing there. */
const MARKERS = {
  map: [box(0.012, 0.1, 0.012, 0, 0.05, 0, 0xffffff), box(0.014, 0.022, 0.014, 0, 0.108, 0, 0xff8a1f)],
  close: [painted(new THREE.CylinderGeometry(0.0032, 0.0032, 0.074, 8).translate(0, 0.037, 0), 0xffffff), painted(new THREE.CylinderGeometry(0.0032, 0.0034, 0.028, 8).translate(0, 0.088, 0), 0xff7a14)],
};

/** Seconds of the game in which somebody slides to the edge. */
const SLIDE = 0.7;

const smooth = (v: number): number => {
  const f = Math.min(1, Math.max(0, v));
  return f * f * (3 - 2 * f);
};

/** From the spot where somebody stopped, back to where they like to ski. */
export function back(left: Left | null | undefined, slope: { id: number; width: number }, at: number, side: number): number {
  if (!left || left.slope !== slope.id || at < left.at - 15) return side;
  return side + (asideOf(left, slope.width) - side) * (1 - smooth((at - left.at) / 60));
}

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
  private readonly ski = new THREE.InstancedMesh(ski(), toy, MOST);
  private readonly sticks = new THREE.InstancedMesh(MARKERS.map[0], toy, MOST);
  private readonly tops = new THREE.InstancedMesh(MARKERS.map[1], toy, MOST);
  private readonly things = [this.packs, this.skis, this.empty, this.full, this.ski, this.sticks, this.tops];
  /** Where those who stopped came from, and when. */
  private readonly came = new Map<number, { x: number; z: number; time: number }>();
  private time = 0;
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
  update(resort: Resort, lifts: LiftViews, size: number, close: CloseUp | null, taken: Map<string, number>, guests: Map<number, THREE.Vector3>, last: ReadonlyMap<number, { x: number; z: number }>): void {
    [this.close, this.size, this.time] = [close, size, close ? close.before.time + (resort.time - close.before.time) * close.part : resort.time];
    for (const guest of resort.guests) {
      if (!guest.hurt && !guest.stopped) this.came.delete(guest.id);
      else if (!this.came.has(guest.id)) {
        const since = resort.patrol.of(guest.id) ?? resort.patrol.favorFor(guest.id);
        const ago = since ? since.waited + since.helped : Infinity;
        this.came.set(guest.id, { ...(last.get(guest.id) ?? guest.at), time: this.time - ago });
      }
    }
    if (this.came.size > 50) this.came.clear();
    this.drawn.clear();
    for (const crowd of [this.skiing, this.standing, this.sitting]) crowd.begin(size, close !== null);
    for (const mesh of this.things) mesh.count = 0;
    [this.sticks.geometry, this.tops.geometry] = MARKERS[close ? 'close' : 'map'];
    for (const pair of resort.patrol.pairs) if (pair.doing !== 'in' && !pair.car) this.pair(resort, pair, lifts, taken, guests);
    for (const accident of resort.patrol.accidents) {
      const slope = resort.slopes.find(s => s.id === accident.slope);
      const guest = resort.guests.find(g => g.id === accident.guest);
      if (slope && guest && accident.state !== 'sled') this.accident(accident, slope, guest, guests);
    }
    for (const favor of resort.patrol.favors) {
      const slope = resort.slopes.find(s => s.id === favor.slope);
      if (slope && !favor.along) this.favor(favor, slope, resort.guests.find(g => g.id === favor.guest) ?? null, guests);
    }
    for (const pole of resort.patrol.poles) {
      const slope = resort.slopes.find(s => s.id === pole.slope);
      if (slope) this.marker(pole, slope, 0);
    }
    for (const crowd of [this.skiing, this.standing, this.sitting]) crowd.end();
    for (const mesh of this.things) {
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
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

    const favor = resort.patrol.favorOf(pair);
    // Whoever has stopped for somebody is drawn with them.
    if (favor && !favor.along) return show(this.stand(x, z, 0), 0);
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
      const closures = resort.patrol.spotsOn(slope.id);
      const next = resort.patrol.nextFavor(pair);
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
        } else side = keepClear(next ? closures.filter(c => c !== next) : closures, at, side, width);
        if (next) side += (asideOf(next, width) - side) * smooth((at - next.at + 60) / 50);
        side = back(pair.left, slope, at, side);
        if (favor) side = back(favor, slope, at, side);
        const [a, b, middle] = [along(path, at - 9), along(path, at + 9), along(path, at)];
        const run = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        return { x: middle.x - ((b.z - a.z) / run) * side, z: middle.z + ((b.x - a.x) / run) * side };
      };
      const gap = large * 1.9;
      const behind = Math.max(9, gap * (call || favor ? 2.1 : 1.3));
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
        const tired = favor && resort.guests.find(g => g.id === favor.guest);
        if (i === 0 && tired) {
          // Between the two of them, in a careful wedge.
          const own = Math.max(1, at - behind / 2);
          const s = spot(own, 0);
          const turns = facing(own, 0);
          this.guest(tired, this.stand(s.x, s.z, turns), 'ski', { gear: 'skis', low: 0.1, lean: 0, wedge: 1, time }, guests);
        }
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

  /** Somebody the pair looks after who can stand. */
  private guest(guest: Guest, root: THREE.Matrix4, pose: 'ski' | 'stand' | 'sit', stance: Stance, guests: Map<number, THREE.Vector3>, change?: (joints: Joints) => void): void {
    const { close } = this;
    const at = new THREE.Vector3().setFromMatrixPosition(root);
    guests.set(guest.id, at);
    const [x, z] = [at.x / SCALE, at.z / SCALE];
    if (close && Math.hypot(x - close.at.x, z - close.at.z) < JOINTED) {
      const joints = solve(stance);
      change?.(joints);
      close.riders.pose(root, joints, dress(guest));
      close.people.push({ id: guest.id, x, z });
    } else ({ ski: this.skiing, stand: this.standing, sit: this.sitting })[pose].add(root.clone().scale(new THREE.Vector3().setScalar(1 / MAP)), ...outfit(guest, GUESTS[guest.kind].color, new THREE.Color(), guest.id));
  }

  /** Nobody jumps to where they stop: they slide there. */
  private slid(guest: Guest | null, to: { x: number; z: number }): { x: number; z: number; part: number } {
    const from = guest && this.came.get(guest.id);
    const part = from ? smooth((this.time - from.time) / SLIDE) : 1;
    // Somebody who was far away a moment ago was only out of sight.
    if (!from || part === 1 || Math.hypot(from.x - to.x, from.z - to.z) > 60) return { ...to, part: 1 };
    return { x: from.x + (to.x - from.x) * part, z: from.z + (to.z - from.z) * part, part };
  }

  /** Spots around something on a slope: `meters` farther up (less than 0) or down, and `more` to the outside. */
  private around(spot: Spot, { path, width }: SlopeState): (meters: number, more?: number) => { x: number; z: number; down: number } {
    const side = asideOf(spot, width);
    return (meters, more = 0) => {
      const [a, b, middle] = [along(path, spot.at + meters - 9), along(path, spot.at + meters + 9), along(path, spot.at + meters)];
      const run = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const [fx, fz] = [(b.x - a.x) / run, (b.z - a.z) / run];
      const out = side + more * spot.side;
      return { x: middle.x - fz * out, z: middle.z + fx * out, down: Math.atan2(fx, fz) };
    };
  }

  /** A marker at the edge; `tilt` is how far it has fallen over. */
  private marker(spot: Left | Favor, slope: SlopeState, tilt: number): void {
    const { x, z, down } = this.around(spot, slope)(0, this.large * 0.5);
    if (this.away(x, z)) return;
    const root = this.stand(x, z, down, tilt * spot.side, false);
    root.scale(new THREE.Vector3().setScalar(this.size / this.unit));
    if (this.sticks.count < MOST) this.sticks.setColorAt(this.sticks.count, new THREE.Color(SLOPE_COLORS[slope.color]));
    this.put(this.sticks, root);
    this.put(this.tops, root);
  }

  /** Something small at the edge of a slope, and the pair that has stopped for it. */
  private favor(favor: Favor, slope: SlopeState, guest: Guest | null, guests: Map<number, THREE.Vector3>): void {
    const { close, large, terrain } = this;
    const at = this.around(favor, slope);
    const spot = at(0);
    if (this.away(spot.x, spot.z)) return;
    const { kind, helped, pair } = favor;
    const time = (close?.clock ?? 0) + favor.at;
    const done = Math.min(1, helped / FAVORS[kind].seconds);
    const { x, z, part } = this.slid(guest, spot);
    /** An angle for somebody who looks from one place to another. */
    const toward = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.atan2(b.x - a.x, b.z - a.z);
    // They stand across the slope, with their face to the middle.
    const across = spot.down + (favor.side * Math.PI) / 2;
    const helper = at(large * 0.95, kind === 'pole' ? -0.2 * large : 0);
    if (kind === 'pole') this.marker(favor, slope, 1.05 * (1 - smooth(done * 1.25)));
    if (guest) {
      const talks = pair !== null && (kind === 'way' || kind === 'fast');
      const angle = part < 1 ? spot.down : talks ? toward(spot, helper) : across;
      if (kind === 'tired') {
        if (close && Math.hypot(x - close.at.x, z - close.at.z) < JOINTED) {
          const normal = new THREE.Vector3(terrain.height(x - 1, z) - terrain.height(x + 1, z), 2, terrain.height(x, z - 1) - terrain.height(x, z + 1)).normalize();
          const { turn, offset, stance } = fallPose('sit', 0.6, 1, across, normal, LIFE / SCALE);
          const root = new THREE.Matrix4().compose(new THREE.Vector3(x, terrain.height(x, z) + ABOVE.close, z).add(offset).multiplyScalar(SCALE), turn, new THREE.Vector3().setScalar(LIFE));
          this.guest(guest, root, 'sit', { gear: 'skis', time, ...stance, flail: 0 }, guests);
        } else {
          const root = this.stand(x, z, across, 0, false);
          root.elements[13] += this.unit * 0.1;
          this.guest(guest, root, 'sit', { gear: 'skis', low: 0, lean: 0 }, guests);
        }
      } else this.guest(guest, this.stand(x, z, angle, 0, false), 'stand', { gear: boards(guest) ? 'board' : 'skis', low: 0.04, lean: 0, time, ...(kind === 'ski' ? { lost: [false, true] } : {}) }, guests);
      if (kind === 'ski') {
        // Down the slope, until a patroller has brought it back.
        const lies = at(pair === null ? Math.max(12, large * 2.4) : large * 0.45, -0.3 * large);
        this.put(this.ski, this.stand(lies.x, lies.z, pair === null ? lies.down + 0.5 : across));
      }
    }
    if (pair === null) return;
    const kneels = kind === 'binding' || kind === 'ski' || (kind === 'pole' && done < 0.8);
    const shows = (joints: Joints) => {
      // An arm out to show the way, or up for a word about speed.
      if (kind === 'way') reach(joints, 0, joints.shoulders[0].clone().add(new THREE.Vector3(-0.5, 0.05 + Math.sin(time * 1.5) * 0.04, 0.2)));
      if (kind === 'fast') reach(joints, 0, joints.shoulders[0].clone().add(new THREE.Vector3(-0.08, 0.28 + Math.sin(time * 4) * 0.05, 0.3)));
      joints.grips = [null, null];
    };
    const faces = kind === 'pole' ? toward(helper, at(0, large * 0.5)) : toward(helper, spot);
    this.person(this.stand(helper.x, helper.z, faces, 0, false), pair * 2, 'stand', { gear: 'skis', low: kneels ? 1 : 0.02, lean: kneels ? Math.sin(time * 1.1) * 0.05 : 0, time, lost: kneels ? [true, true] : undefined }, shows);
    const other = at(-large * 1.7, -0.3 * large);
    this.person(this.stand(other.x, other.z, across + 0.5 * favor.side, 0, false), pair * 2 + 1, 'stand', { gear: 'skis', low: 0.03, lean: 0, time: time + 3 });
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
    Object.assign(lies, this.slid(guest, lies));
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
