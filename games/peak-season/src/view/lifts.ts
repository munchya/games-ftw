import * as THREE from 'three';
import { CROWD } from '../data/guests';
import { LIFTS, type LiftType } from '../data/lifts';
import { type CablePoint, cableTowers, type LiftPlan } from '../sim/lift';
import type { LiftState } from '../sim/resort';
import type { Point, Terrain } from '../sim/terrain';
import { box, dispose, merged, SCALE, toy } from './world';

/** Meters between chairs or cabins. */
const SPACING: Record<LiftType, number> = { button: 32, chair: 44, fast: 60, gondola: 110 };
/** Meters from the middle to each cable. */
const SIDE = 9;
const COLORS: Record<LiftType, number> = { button: 0x6b7a90, chair: 0x1f8a70, fast: 0xe07a1f, gondola: 0xc8323c };

const CARRIERS: Record<LiftType, THREE.BufferGeometry> = {
  button: merged(box(0.008, 0.11, 0.008, 0, -0.055, 0, 0x333a48), box(0.04, 0.012, 0.012, 0, -0.11, 0, COLORS.button)),
  chair: merged(box(0.01, 0.07, 0.01, 0, -0.035, 0, 0x333a48), box(0.11, 0.012, 0.05, 0, -0.075, 0, COLORS.chair), box(0.11, 0.05, 0.01, 0, -0.05, -0.025, COLORS.chair)),
  fast: merged(box(0.01, 0.07, 0.01, 0, -0.035, 0, 0x333a48), box(0.15, 0.012, 0.05, 0, -0.075, 0, COLORS.fast), box(0.15, 0.05, 0.01, 0, -0.05, -0.025, COLORS.fast)),
  gondola: merged(box(0.012, 0.05, 0.012, 0, -0.025, 0, 0x333a48), box(0.14, 0.11, 0.16, 0, -0.1, 0, COLORS.gondola), box(0.145, 0.045, 0.165, 0, -0.09, 0, 0x2c3a55)),
};

export class LiftModel {
  readonly group = new THREE.Group();
  readonly towers: CablePoint[];
  private readonly carriers: THREE.InstancedMesh;
  private readonly perSide: number;
  private readonly turn: THREE.Quaternion;
  private readonly back: THREE.Quaternion;
  /** Unit vector pointing right when looking up the lift. */
  private readonly right: Point;

  constructor(
    terrain: Terrain,
    private readonly plan: LiftPlan,
  ) {
    const { bottom, top, length, type } = plan;
    this.towers = cableTowers(terrain, plan);
    const forward = { x: (top.x - bottom.x) / length, z: (top.z - bottom.z) / length };
    this.right = { x: -forward.z, z: forward.x };
    const angle = Math.atan2(forward.x, forward.z);
    const up = new THREE.Vector3(0, 1, 0);
    this.turn = new THREE.Quaternion().setFromAxisAngle(up, angle);
    this.back = new THREE.Quaternion().setFromAxisAngle(up, angle + Math.PI);

    const place = (geometry: THREE.BufferGeometry, p: Point, y: number) => {
      const m = new THREE.Mesh(geometry, toy);
      m.position.set(p.x * SCALE, y * SCALE, p.z * SCALE);
      m.quaternion.copy(this.turn);
      m.castShadow = true;
      this.group.add(m);
    };
    for (const [i, tower] of this.towers.entries()) {
      const end = i === 0 || i === this.towers.length - 1;
      const ground = tower.y - 14;
      if (end) {
        const roof = COLORS[type];
        place(
          merged(
            box(0.34, 0.07, 0.4, 0, 0.17, 0, roof),
            box(0.36, 0.025, 0.42, 0, 0.215, 0, 0xffffff),
            box(0.05, 0.2, 0.05, 0, 0.06, 0, 0x4c5568),
            box(0.13, 0.12, 0.12, 0.2, 0.03, -0.05, 0xb5713f),
          ),
          tower,
          ground,
        );
      } else place(merged(box(0.022, 0.18, 0.022, 0, 0.05, 0, 0x4c5568), box(0.22, 0.016, 0.022, 0, 0.14, 0, 0x4c5568)), tower, ground);
    }
    for (const side of [-1, 1]) {
      const points = this.towers.map(t => this.spot(t, side));
      const cable = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color: 0x2b3140 }));
      this.group.add(cable);
    }
    this.perSide = Math.max(1, Math.floor(length / SPACING[type]));
    this.carriers = new THREE.InstancedMesh(CARRIERS[type].clone(), toy, this.perSide * 2);
    this.carriers.frustumCulled = false;
    this.group.add(this.carriers);
    this.update(0);
  }

  private spot(p: CablePoint, side: number): THREE.Vector3 {
    return new THREE.Vector3((p.x + this.right.x * SIDE * side) * SCALE, p.y * SCALE, (p.z + this.right.z * SIDE * side) * SCALE);
  }

  /** The cable `done` meters along; side 1 goes up and side -1 comes down. */
  private cable(done: number, side: number): THREE.Vector3 {
    const { bottom, top, length } = this.plan;
    const f = Math.min(1, Math.max(0, done / length));
    const x = bottom.x + (top.x - bottom.x) * f;
    const z = bottom.z + (top.z - bottom.z) * f;
    const covered = (t: CablePoint) => Math.hypot(t.x - bottom.x, t.z - bottom.z);
    let i = 0;
    while (i < this.towers.length - 2 && covered(this.towers[i + 1]) < done) i++;
    const [a, b] = [this.towers[i], this.towers[i + 1]];
    const span = Math.min(1, Math.max(0, (done - covered(a)) / (covered(b) - covered(a) || 1)));
    return this.spot({ x, z, y: a.y + (b.y - a.y) * span }, side);
  }

  private phase(time: number): number {
    const { type } = this.plan;
    const gap = this.plan.length / this.perSide;
    return (time * LIFTS[type].speed * CROWD.timeScale) % gap;
  }

  /** Where a guest sits: on the nearest chair. `down` riders come back on the other side. */
  seat(done: number, down: boolean, time: number): THREE.Vector3 {
    const gap = this.plan.length / this.perSide;
    const phase = this.phase(time);
    const onChair = Math.round((done - phase) / gap) * gap + phase;
    const spot = this.cable(down ? this.plan.length - onChair : onChair, down ? -1 : 1);
    spot.y -= this.plan.type === 'gondola' ? 0.15 : this.plan.type === 'button' ? 0.14 : 0.09;
    return spot;
  }

  update(time: number): void {
    const gap = this.plan.length / this.perSide;
    const phase = this.phase(time);
    const matrix = new THREE.Matrix4();
    const one = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < this.perSide; i++) {
      const done = i * gap + phase;
      this.carriers.setMatrixAt(i, matrix.compose(this.cable(done, 1), this.turn, one));
      this.carriers.setMatrixAt(this.perSide + i, matrix.compose(this.cable(this.plan.length - done, -1), this.back, one));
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
      dispose(model.group);
      this.models.delete(id);
    }
    for (const lift of lifts) {
      if (this.models.has(lift.id)) continue;
      const model = new LiftModel(this.terrain, lift);
      this.types.set(lift.id, lift.type);
      this.models.set(lift.id, model);
      this.group.add(model.group);
    }
  }

  update(lifts: readonly LiftState[]): void {
    for (const { id, clock } of lifts) this.models.get(id)?.update(clock);
  }
}
