import * as THREE from 'three';
import { REPAIR } from '../data/hazards';
import type { Resort, SlopeState } from '../sim/resort';
import { along, type PathPoint } from '../sim/slope';
import { distance, type Point } from '../sim/terrain';
import { Helicopter, snowmobile } from './machines';
import { box, dispose, merged, painted, SCALE, toy } from './world';
import { mark } from './solids';

const PUFFS = 420;
const SLIDE_SECONDS = 6;
const SLEDS = 8;

/** Poles with a striped net and a sign that says stop, across the top of a slope. */
const barrier = (width: number): THREE.BufferGeometry => {
  const wide = width * SCALE;
  const parts = Math.max(4, Math.round(wide / 0.05));
  return merged(
    ...Array.from({ length: parts }, (_, i) => box(wide / parts, 0.022, 0.006, ((i + 0.5) / parts - 0.5) * wide, 0.065, 0, i % 2 ? 0xffffff : 0xe0402f)),
    ...[-0.5, 0, 0.5].map(x => box(0.008, 0.1, 0.008, x * wide, 0.05, 0, 0x2b3247)),
    painted(new THREE.CylinderGeometry(0.05, 0.05, 0.01, 8).rotateX(Math.PI / 2).translate(0, 0.13, 0), 0xe0402f),
    box(0.06, 0.014, 0.014, 0, 0.13, 0, 0xffffff),
  );
};

/** The repair crew, ski patrol, closed slopes and sliding snow. */
export class HazardView {
  readonly group = new THREE.Group();
  private readonly crew = new THREE.InstancedMesh(snowmobile(0xf2a71b), toy, SLEDS);
  private readonly patrol = new THREE.InstancedMesh(snowmobile(0xe0402f), toy, SLEDS);
  private readonly copter = new Helicopter(0xe0402f, toy);
  private readonly puffs = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.05, 1),
    new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xdfeaff, emissiveIntensity: 0.3, transparent: true, opacity: 0.7, depthWrite: false }),
    PUFFS,
  );
  private readonly barriers = new Map<number, THREE.Mesh>();
  private readonly matrix = new THREE.Matrix4();
  private readonly turn = new THREE.Quaternion();
  private readonly euler = new THREE.Euler(0, 0, 0, 'YXZ');

  constructor(private readonly resort: Resort) {
    // Barriers come and go.
    mark(this.group, 'moving');
    this.group.add(this.crew, this.patrol, this.puffs, this.copter.group);
    for (const mesh of [this.crew, this.patrol, this.puffs]) {
      mesh.frustumCulled = false;
      mesh.count = 0;
    }
  }

  private place(mesh: THREE.InstancedMesh, at: Point, to: Point, size: number): void {
    if (mesh.count >= SLEDS) return;
    const { terrain } = this.resort;
    const run = distance(at, to) || 1;
    const [dx, dz] = [((to.x - at.x) / run) * 6, ((to.z - at.z) / run) * 6];
    const pitch = Math.atan2(terrain.height(at.x - dx, at.z - dz) - terrain.height(at.x + dx, at.z + dz), 12);
    this.turn.setFromEuler(this.euler.set(pitch, Math.atan2(dx, dz), 0));
    mesh.setMatrixAt(mesh.count++, this.matrix.compose(new THREE.Vector3(at.x * SCALE, (terrain.height(at.x, at.z) + 1.5) * SCALE, at.z * SCALE), this.turn, new THREE.Vector3(size, size, size)));
  }

  private closeOff(slope: SlopeState): THREE.Mesh {
    const { terrain } = this.resort;
    const mesh = new THREE.Mesh(barrier(slope.width), toy);
    const [p, a, b] = [along(slope.path, 14), along(slope.path, 4), along(slope.path, 24)];
    mesh.position.set(p.x * SCALE, terrain.height(p.x, p.z) * SCALE, p.z * SCALE);
    mesh.rotation.y = Math.atan2(a.x - b.x, a.z - b.z);
    this.group.add(mesh);
    return mesh;
  }

  /** `time` stands still while the game is paused. */
  update(time: number, size: number): void {
    const { resort } = this;
    const { terrain, lifts, slopes, village } = resort;
    this.crew.count = this.patrol.count = 0;
    for (const { bottom, top, crew, broken } of lifts) {
      if (!crew || broken === null) continue;
      const f = Math.min(1, (REPAIR.crew.seconds - broken) / REPAIR.crew.drive);
      const beside = { x: bottom.x + 24, z: bottom.z + 10 };
      // Those who start far away come from closer by.
      const from = distance(village, beside) > 60 ? village : { x: beside.x + 90, z: beside.z + 90 };
      const at = { x: from.x + (beside.x - from.x) * f, z: from.z + (beside.z - from.z) * f };
      this.place(this.crew, at, f < 1 ? beside : top, size);
    }
    const closed = slopes.filter(s => s.closed > 0);
    for (const slope of closed.slice(0, resort.patrolTeams)) {
      // Up and down the upper part, looking for loose snow.
      const reach = Math.min(500, slope.length * 0.6);
      const phase = (time * 45) % (reach * 2);
      const at = phase < reach ? phase : reach * 2 - phase;
      const p = along(slope.path, at);
      this.place(this.patrol, p, along(slope.path, phase < reach ? at + 15 : Math.max(0, at - 15)), size);
    }
    for (const mesh of [this.crew, this.patrol]) mesh.instanceMatrix.needsUpdate = true;

    for (const [id, mesh] of this.barriers) {
      if (closed.some(s => s.id === id)) continue;
      dispose(mesh);
      this.barriers.delete(id);
    }
    for (const slope of closed) if (!this.barriers.has(slope.id)) this.barriers.set(slope.id, this.closeOff(slope));
    for (const mesh of this.barriers.values()) mesh.scale.set(1, Math.min(2, size), 1);

    let n = 0;
    this.copter.group.visible = false;
    for (const { path, time: began, helicopter } of resort.slides) {
      const age = time - began;
      const [start] = path;
      if (helicopter && age < 5) {
        const a = age * 0.5;
        this.copter.fly(new THREE.Vector3((start.x + Math.cos(a) * 60) * SCALE, (terrain.height(start.x, start.z) + 70 + age ** 2 * 6) * SCALE, (start.z + Math.sin(a) * 60) * SCALE), -a, time, size);
      }
      if (age < 0 || age > SLIDE_SECONDS) continue;
      const spots: PathPoint[] = path.map((p, i) => ({ ...p, at: i * 12 }));
      const length = spots[spots.length - 1].at;
      const front = Math.min(length, age * 85);
      const fade = Math.min(1, (SLIDE_SECONDS - age) / 2);
      for (let i = 0; i < 130 && n < PUFFS; i++) {
        const luck = (i * 0.6180339) % 1;
        const back = luck * Math.min(front, 150);
        const p = along(spots, front - back);
        const side = (((i * 0.754877) % 1) - 0.5) * (22 + front * 0.12);
        const q = along(spots, Math.min(length, front - back + 10));
        const run = distance(p, q) || 1;
        const [x, z] = [p.x - ((q.z - p.z) / run) * side, p.z + ((q.x - p.x) / run) * side];
        const s = (0.8 + ((i * 0.37) % 1) * 1.5) * (0.5 + Math.min(1, age)) * fade * Math.min(1.7, size);
        const y = terrain.height(x, z) + 2 + Math.abs(Math.sin(i + age * 5)) * 7 * (1 - back / 200);
        this.puffs.setMatrixAt(n++, this.matrix.makeScale(s, s * 0.8, s).setPosition(x * SCALE, y * SCALE, z * SCALE));
      }
    }
    this.puffs.count = n;
    this.puffs.instanceMatrix.needsUpdate = true;
  }
}
