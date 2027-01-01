import * as THREE from 'three';
import { CROWD } from '../data/guests';
import { LIFTS, type LiftType } from '../data/lifts';
import { type CablePoint, cableTowers, type LiftPlan } from '../sim/lift';
import type { LiftState } from '../sim/resort';
import type { Point, Terrain } from '../sim/terrain';
import { isClose, REAL } from './closeup';
import { BESIDE, CARRIERS, FAR_CARRIERS, GATES, HUT, REACH, SEAT, SEATS, SHARED, STATIONS, TOW, TOWERS, WHEEL } from './liftparts';
import { mark } from './solids';
import { bone, dispose, FAR, merged, SCALE, stillToy, toy } from './world';

/** Meters between chairs or cabins. */
const SPACING: Record<LiftType, number> = { button: 32, chair: 44, fast: 60, gondola: 110 };
/** Meters from the middle to each cable. */
const SIDE = REACH / SCALE;
/** From far away chairs and the people on them are drawn larger, but not so large that they touch the ground. */
const LARGEST = 1.45;
/** How far the plate of a tow lift hangs below the cable, and how high above the snow it pulls people. */
const [HANGS, HIPS] = [0.1, 0.0105];

export class LiftModel {
  readonly group = new THREE.Group();
  readonly towers: CablePoint[];
  private readonly carriers: THREE.InstancedMesh;
  private readonly wheels: THREE.Mesh[] = [];
  /** The huts and the gates at both ends. */
  private readonly small: { mesh: THREE.Mesh; real: number }[] = [];
  private readonly perSide: number;
  private size = 1;
  /** The cables, thick enough to be seen from above, and as thin as they are for someone below them. */
  private readonly ropes: { thick: THREE.Mesh; thin: THREE.Mesh }[] = [];
  /** Seconds for the swaying, which goes on when the lift stands still, and how strong the wind is. */
  private clock = 0;
  private wind = 0;
  private readonly turn: THREE.Quaternion;
  private readonly back: THREE.Quaternion;
  /** Unit vector pointing right when looking up the lift. */
  private readonly right: Point;
  private readonly angle: number;

  constructor(
    private readonly terrain: Terrain,
    private readonly plan: LiftPlan,
    private readonly id = 0,
  ) {
    const { bottom, top, length, type } = plan;
    this.towers = cableTowers(terrain, plan);
    const forward = { x: (top.x - bottom.x) / length, z: (top.z - bottom.z) / length };
    this.right = { x: -forward.z, z: forward.x };
    const angle = (this.angle = Math.atan2(forward.x, forward.z));
    const up = new THREE.Vector3(0, 1, 0);
    this.turn = new THREE.Quaternion().setFromAxisAngle(up, angle);
    this.back = new THREE.Quaternion().setFromAxisAngle(up, angle + Math.PI);

    this.towers.forEach((tower, i) => {
      const end = i === 0 || i === this.towers.length - 1;
      const mesh = new THREE.Mesh(end ? STATIONS[type] : TOWERS[type], stillToy);
      mesh.position.set(tower.x * SCALE, (tower.y - 14) * SCALE, tower.z * SCALE);
      mesh.quaternion.copy(this.turn);
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
      if (!end) return;
      const { hut, gates } = BESIDE[type];
      for (const [geometry, at, real] of [[HUT, hut, REAL.house], [GATES, gates, REAL.thing]] as const) {
        if (!at) continue;
        const thing = new THREE.Mesh(geometry, stillToy);
        thing.position.set(...at).applyQuaternion(this.turn).add(mesh.position);
        thing.quaternion.copy(this.turn);
        thing.castShadow = thing.receiveShadow = true;
        this.small.push({ mesh: thing, real });
        this.group.add(thing);
      }
      const wheel = new THREE.Mesh(WHEEL, toy);
      wheel.position.set(tower.x * SCALE, tower.y * SCALE, tower.z * SCALE);
      this.wheels.push(wheel);
      this.group.add(mark(wheel, 'soft'));
    });
    for (const side of [-1, 1]) {
      const points: THREE.Vector3[] = [];
      for (let i = 1; i < this.towers.length; i++) for (let k = i === 1 ? 0 : 1; k <= 8; k++) points.push(this.hang(i - 1, k / 8, side));
      // The line keeps it visible from far away, the rope gives it body close up.
      const [thick, thin] = [0.0022, 0.0005].map(r => new THREE.Mesh(merged(...points.slice(1).map((p, i) => bone(points[i].toArray(), p.toArray(), r, r, 0x2b3140, 4))), toy));
      this.ropes.push({ thick, thin });
      this.group.add(mark(thick, 'soft'), mark(thin, 'soft'), new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color: 0x2b3140 })));
    }
    this.perSide = Math.max(1, Math.floor(length / SPACING[type]));
    this.carriers = new THREE.InstancedMesh(CARRIERS[type], toy, this.perSide * 2);
    this.carriers.frustumCulled = false;
    this.carriers.castShadow = false;
    this.group.add(mark(this.carriers, 'moving'));
    this.update(0, 1);
  }

  private spot(p: CablePoint, side: number): THREE.Vector3 {
    return new THREE.Vector3((p.x + this.right.x * SIDE * side) * SCALE, p.y * SCALE, (p.z + this.right.z * SIDE * side) * SCALE);
  }

  /** The cable between tower `i` and the next one. It hangs down a bit in the middle. */
  private hang(i: number, part: number, side: number): THREE.Vector3 {
    const [a, b] = [this.towers[i], this.towers[i + 1]];
    const sag = Math.min(1.6, Math.hypot(b.x - a.x, b.z - a.z) * 0.012);
    return this.spot({ x: a.x + (b.x - a.x) * part, z: a.z + (b.z - a.z) * part, y: a.y + (b.y - a.y) * part - sag * 4 * part * (1 - part) }, side);
  }

  /** The cable `done` meters along; side 1 goes up and side -1 comes down. */
  private cable(done: number, side: number): THREE.Vector3 {
    const { bottom } = this.plan;
    const covered = (t: CablePoint) => Math.hypot(t.x - bottom.x, t.z - bottom.z);
    let i = 0;
    while (i < this.towers.length - 2 && covered(this.towers[i + 1]) < done) i++;
    const [a, b] = [this.towers[i], this.towers[i + 1]];
    const span = Math.min(1, Math.max(0, (done - covered(a)) / (covered(b) - covered(a) || 1)));
    return this.hang(i, span, side);
  }

  private phase(time: number): number {
    const { type } = this.plan;
    const gap = this.plan.length / this.perSide;
    return (time * LIFTS[type].speed * CROWD.timeScale) % gap;
  }

  /** Meters from the bottom to the first chair that is on its way up, at a moment. */
  first(time: number): number {
    return this.phase(time);
  }

  /** Meters from one chair to the next. */
  get spacing(): number {
    return this.plan.length / this.perSide;
  }

  /** Where a guest sits: on the nearest chair, and how large to draw them. `taken` counts who sits on each, and on a `full` one they share a place with somebody. `down` riders come back on the other side. */
  seat(done: number, down: boolean, time: number, taken: Map<string, number>): { at: THREE.Vector3; turn: number; size: number; sits: boolean; sway: number; full: boolean } {
    const { type, length } = this.plan;
    const gap = length / this.perSide;
    const phase = this.phase(time);
    const chair = Math.round((done - phase) / gap);
    const at = this.cable(down ? length - chair * gap - phase : chair * gap + phase, down ? -1 : 1);
    const seats = SEATS[type];
    const turn = this.angle + (down ? Math.PI : 0);
    const key = `${this.id}|${chair}|${down}`;
    const before = taken.get(key) ?? 0;
    taken.set(key, before + 1);
    if (!seats) {
      at.y -= type === 'gondola' ? 0.15 : 0.14;
      return { at, turn, size: 1, sits: false, sway: 0, full: before > 0 };
    }
    // From the middle outward.
    const place = before % seats.count;
    const offset = ((seats.count % 2 ? Math.ceil(place / 2) : Math.floor(place / 2) + 0.5) * (place % 2 ? -1 : 1)) * seats.gap * this.size;
    // They swing with the chair around the cable.
    const sway = this.sway(chair, time, down ? 1 : 0);
    const side = down ? -1 : 1;
    const [across, below] = [offset * Math.cos(sway) - side * Math.sin(sway) * SEAT * this.size, SEAT * this.size * Math.cos(sway) + side * offset * Math.sin(sway)];
    at.x += this.right.x * across;
    at.z += this.right.z * across;
    at.y -= below;
    return { at, turn, size: this.size, sits: true, sway, full: before >= seats.count };
  }

  /** How far a chair leans to its side, as an angle. */
  private sway(i: number, time: number, side: number): number {
    // Chairs move up one place when the first one has gone; this number stays with each of them.
    const gap = this.plan.length / this.perSide;
    const own = i - Math.floor((time * LIFTS[this.plan.type].speed * CROWD.timeScale) / gap) + side * 0.37;
    const strong = 0.022 + Math.min(1, this.wind) * 0.075;
    return (Math.sin(this.clock * 1.5 + own * 2.4) * 0.7 + Math.sin(this.clock * 0.9 + own * 1.1) * 0.3) * strong;
  }

  update(time: number, size: number, clock = 0, wind = 0): void {
    [this.clock, this.wind] = [clock, wind];
    this.carriers.geometry = (size > FAR ? FAR_CARRIERS : CARRIERS)[this.plan.type];
    for (const { thick, thin } of this.ropes) [thick.visible, thin.visible] = [size >= 0.5, size < 0.5];
    this.size = this.plan.type === 'button' ? 1 : Math.min(LARGEST, size);
    for (const { mesh, real } of this.small) mesh.scale.setScalar(isClose(size) ? real : 1);
    const gap = this.plan.length / this.perSide;
    const phase = this.phase(time);
    const matrix = new THREE.Matrix4();
    const scale = new THREE.Vector3().setScalar(this.size);
    // From close by, the plates of a tow lift on their way up are pulled down to the hips of people.
    const tow = this.plan.type === 'button' && size < 0.5;
    const slim = tow ? new THREE.Vector3(1, 0.6, 1) : scale;
    if (tow) this.carriers.geometry = TOW;
    const lean = new THREE.Quaternion();
    const forward = new THREE.Vector3(0, 0, 1);
    for (const wheel of this.wheels) wheel.rotation.y = -(time * LIFTS[this.plan.type].speed * CROWD.timeScale * SCALE) / REACH;
    for (let i = 0; i < this.perSide; i++) {
      const done = i * gap + phase;
      const at = this.cable(done, 1);
      if (tow) scale.y = Math.max(0.2, (at.y - this.terrain.height(at.x / SCALE, at.z / SCALE) * SCALE - HIPS) / HANGS);
      this.carriers.setMatrixAt(i, matrix.compose(at, lean.setFromAxisAngle(forward, tow ? 0 : this.sway(i, time, 0)).premultiply(this.turn), scale));
      this.carriers.setMatrixAt(this.perSide + i, matrix.compose(this.cable(this.plan.length - done, -1), lean.setFromAxisAngle(forward, this.sway(i, time, 1)).premultiply(this.back), slim));
    }
    this.carriers.instanceMatrix.needsUpdate = true;
  }
}

export class LiftViews {
  readonly group = new THREE.Group();
  readonly models = new Map<number, LiftModel>();
  private readonly types = new Map<number, LiftType>();

  constructor(private readonly terrain: Terrain) {}

  sync(lifts: readonly LiftState[]): void {
    for (const [id, model] of this.models) {
      // Another kind of lift gets a new model.
      if (lifts.some(l => l.id === id && l.type === this.types.get(id))) continue;
      dispose(model.group, ...SHARED);
      this.models.delete(id);
    }
    for (const lift of lifts) {
      if (this.models.has(lift.id)) continue;
      const model = new LiftModel(this.terrain, lift, lift.id);
      this.types.set(lift.id, lift.type);
      this.models.set(lift.id, model);
      this.group.add(model.group);
    }
  }

  /** `clockOf` tells how far each lift has turned. */
  update(lifts: readonly LiftState[], size: number, time: number, wind: number, clockOf = (lift: LiftState) => lift.clock): void {
    for (const lift of lifts) this.models.get(lift.id)?.update(clockOf(lift), size, time, wind);
  }
}
