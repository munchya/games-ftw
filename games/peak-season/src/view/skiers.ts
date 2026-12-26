import * as THREE from 'three';
import { CROWD, GUESTS } from '../data/guests';
import type { Guest, Resort } from '../sim/resort';
import type { LiftViews } from './lifts';
import { box, merged, painted, SCALE, toy } from './world';

const jacket = new THREE.BoxGeometry(0.036, 0.042, 0.028).translate(0, 0.048, 0);
const rest = merged(
  box(0.03, 0.03, 0.024, 0, 0.015, 0, 0x27304a),
  painted(new THREE.SphereGeometry(0.018, 8, 6).translate(0, 0.084, 0), 0xf2c9a5),
  box(0.009, 0.005, 0.12, -0.011, 0.002, 0.008, 0x1d2333),
  box(0.009, 0.005, 0.12, 0.011, 0.002, 0.008, 0x1d2333),
);

export class SkierViews {
  readonly group = new THREE.Group();
  private readonly jackets = new THREE.InstancedMesh(jacket, new THREE.MeshStandardMaterial({ roughness: 0.7 }), CROWD.max);
  private readonly rests = new THREE.InstancedMesh(rest, toy, CROWD.max);
  private readonly last = new Map<number, { x: number; z: number; turn: number }>();
  /** Where each guest was drawn, for clicking on them. */
  readonly drawn = new Map<number, THREE.Vector3>();

  constructor() {
    this.group.add(this.jackets, this.rests);
    for (const mesh of [this.jackets, this.rests]) {
      mesh.frustumCulled = false;
      mesh.count = 0;
    }
    this.jackets.setColorAt(0, new THREE.Color());
  }

  update(resort: Resort, lifts: LiftViews, time: number, size: number): void {
    const { terrain, guests } = resort;
    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const lean = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const forward = new THREE.Vector3(0, 0, 1);
    const scale = new THREE.Vector3(size, size, size);
    const color = new THREE.Color();
    const position = new THREE.Vector3();
    const inLine = new Map<Guest, number>();
    for (const lift of resort.lifts) lift.queue.forEach((g, i) => inLine.set(g, i));
    this.drawn.clear();

    guests.forEach((guest, i) => {
      let { x, z } = guest.at;
      let tilt = 0;
      const before = this.last.get(guest.id);
      let angle = before?.turn ?? 0;
      const edge = guest.edge;
      if (guest.doing === 'skiing' && edge?.kind === 'ski') {
        // Weaves from side to side; the turns fade out near both ends.
        const { path, length } = edge.slope;
        const at = edge.start + guest.done;
        const a = path[Math.max(0, Math.min(path.length - 2, Math.floor(at / path[1].at)))];
        const b = path[Math.min(path.length - 1, path.indexOf(a) + 1)];
        const run = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const fade = Math.min(1, at / 80, (length - at) / 80);
        const swing = Math.sin(at / 26 + guest.lane * 9);
        const side = (swing * 7 + guest.lane * 6) * Math.max(0, fade);
        x += (-(b.z - a.z) / run) * side;
        z += ((b.x - a.x) / run) * side;
        tilt = -Math.cos(at / 26 + guest.lane * 9) * 0.35;
      } else if (guest.doing === 'queuing' && edge?.kind === 'ride') {
        const { bottom, top, length } = edge.lift;
        const k = inLine.get(guest) ?? 0;
        const behind = 16 + Math.floor(k / 3) * 9;
        const side = ((k % 3) - 1) * 8;
        const [fx, fz] = [(top.x - bottom.x) / length, (top.z - bottom.z) / length];
        x = bottom.x - fx * behind - fz * side;
        z = bottom.z - fz * behind + fx * side;
        angle = Math.atan2(fx, fz);
      }
      if (guest.doing !== 'queuing' && before && Math.hypot(x - before.x, z - before.z) > 0.05) {
        angle = Math.atan2(x - before.x, z - before.z);
      }
      if (guest.doing === 'riding' && edge && edge.kind !== 'ski') {
        position.copy(lifts.models.get(edge.lift.id)?.seat(guest.done, edge.kind === 'down', time) ?? position);
      } else position.set(x * SCALE, (terrain.height(x, z) + 2) * SCALE, z * SCALE);
      this.last.set(guest.id, { x, z, turn: angle });
      turn.setFromAxisAngle(up, angle).multiply(lean.setFromAxisAngle(forward, tilt));
      // Gondola riders are inside the cabin.
      const hidden = guest.doing === 'riding' && edge && edge.kind !== 'ski' && edge.lift.type === 'gondola';
      matrix.compose(position, turn, scale.setScalar(hidden ? 0 : size));
      this.jackets.setMatrixAt(i, matrix);
      this.rests.setMatrixAt(i, matrix);
      this.jackets.setColorAt(i, color.set(GUESTS[guest.kind].color));
      if (!hidden) this.drawn.set(guest.id, position.clone());
    });
    if (this.last.size > guests.length + 200) {
      const here = new Set(guests.map(g => g.id));
      for (const id of this.last.keys()) if (!here.has(id)) this.last.delete(id);
    }
    for (const mesh of [this.jackets, this.rests]) {
      mesh.count = guests.length;
      mesh.instanceMatrix.needsUpdate = true;
    }
    this.jackets.instanceColor!.needsUpdate = true;
  }
}
