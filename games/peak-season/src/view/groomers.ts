import * as THREE from 'three';
import type { Night } from '../sim/night';
import { along } from '../sim/slope';
import type { Terrain } from '../sim/terrain';
import { isClose, REAL } from './closeup';
import { groomer } from './houses';
import { SCALE, toy } from './world';
import { mark } from './solids';

const MOST = 24;

/** The light in front of a groomer: a patch that fades toward its far end. */
function beam(): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  const [near, far] = [[1, 0.85, 0.55, 0.45], [1, 0.85, 0.55, 0]];
  const corners: [number, number, number, number[]][] = [
    [-0.05, 0.02, 0.09, near], [0.05, 0.02, 0.09, near], [-0.3, 0.05, 0.85, far], [0.3, 0.05, 0.85, far],
  ];
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(corners.flatMap(([x, y, z]) => [x, y, z]), 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(corners.flatMap(c => c[3]), 4));
  geometry.setIndex([0, 2, 1, 1, 2, 3]);
  return geometry;
}

export class GroomerViews {
  readonly group = new THREE.Group();
  private readonly machines = new THREE.InstancedMesh(groomer(), toy, MOST);
  private readonly beams = new THREE.InstancedMesh(
    beam(),
    new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }),
    MOST,
  );

  constructor(private readonly terrain: Terrain) {
    mark(this.group, 'moving');
    for (const mesh of [this.machines, this.beams]) {
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.group.add(mesh);
    }
    this.beams.renderOrder = 4;
  }

  update(night: Night, size: number): void {
    const { terrain } = this;
    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const euler = new THREE.Euler(0, 0, 0, 'YXZ');
    const groomers = night.groomers.slice(0, MOST);
    groomers.forEach(({ slope, at, side }, i) => {
      const { path, length } = slope;
      const p = along(path, at);
      // Uphill is toward the start of the slope.
      const [a, b] = [along(path, Math.min(length, at + 12)), along(path, Math.max(0, at - 12))];
      const run = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const [fx, fz] = [(b.x - a.x) / run, (b.z - a.z) / run];
      const [x, z] = [p.x + fz * side, p.z - fx * side];
      const pitch = Math.atan2(terrain.height(a.x, a.z) - terrain.height(b.x, b.z), run);
      turn.setFromEuler(euler.set(pitch, Math.atan2(fx, fz), 0));
      matrix.compose(new THREE.Vector3(x * SCALE, (terrain.height(x, z) + (isClose(size) ? 0.25 : 1.6)) * SCALE, z * SCALE), turn, new THREE.Vector3(1, 1, 1).multiplyScalar(1.2 * (isClose(size) ? REAL.car : size)));
      this.machines.setMatrixAt(i, matrix);
      this.beams.setMatrixAt(i, matrix);
    });
    for (const mesh of [this.machines, this.beams]) {
      mesh.count = groomers.length;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
