import * as THREE from 'three';
import type { Resort } from '../sim/resort';
import { along, type PathPoint } from '../sim/slope';
import type { Terrain } from '../sim/terrain';
import { isClose, REAL } from './closeup';
import { onGround, strip } from './strips';
import { box, dispose, GLASS, merged, painted, SCALE, toy } from './world';
import { mark } from './solids';

const COACHES = 4;
const BUSES = 6;
const SKI_BUSES = 24;

const coach = (front: boolean): THREE.BufferGeometry =>
  merged(
    box(0.05, 0.055, 0.22, 0, 0.042, 0, 0xc8323c),
    box(0.051, 0.018, 0.19, 0, 0.052, 0, GLASS),
    box(0.046, 0.008, 0.21, 0, 0.073, 0, 0xf4f6fa),
    box(0.04, 0.012, 0.05, 0, 0.01, 0.07, 0x20242e),
    box(0.04, 0.012, 0.05, 0, 0.01, -0.07, 0x20242e),
    ...(front ? [box(0.044, 0.024, 0.004, 0, 0.052, 0.111, 0x26324f), box(0.03, 0.008, 0.004, 0, 0.026, 0.112, GLASS)] : []),
  );

const bus = (): THREE.BufferGeometry =>
  merged(
    box(0.042, 0.045, 0.13, 0, 0.034, 0, 0x2f7de1),
    box(0.043, 0.016, 0.115, 0, 0.042, 0, GLASS),
    box(0.038, 0.004, 0.12, 0, 0.0585, 0, 0xf4f6fa),
    ...[-0.04, 0.04].map(z => box(0.044, 0.014, 0.018, 0, 0.008, z, 0x20242e)),
  );

/** A short yellow bus with skis on its back. */
const skiBus = (): THREE.BufferGeometry =>
  merged(
    box(0.04, 0.044, 0.1, 0, 0.034, 0, 0xffb703),
    box(0.041, 0.016, 0.086, 0, 0.042, 0, GLASS),
    box(0.036, 0.004, 0.092, 0, 0.058, 0, 0xf4f6fa),
    ...[-0.012, -0.004, 0.004, 0.012].map((x, i) => box(0.004, 0.05, 0.004, x, 0.038, -0.053, [0xe0402f, 0x2f7de1, 0x35a853, 0x23232e][i])),
    ...[-0.03, 0.03].map(z => box(0.042, 0.014, 0.018, 0, 0.008, z, 0x20242e)),
  );

const plane = (): THREE.BufferGeometry =>
  merged(
    painted(new THREE.CylinderGeometry(0.05, 0.05, 0.62, 12).rotateX(Math.PI / 2), 0xf6f8fb),
    painted(new THREE.ConeGeometry(0.05, 0.12, 12).rotateX(Math.PI / 2).translate(0, 0, 0.37), 0xf6f8fb),
    painted(new THREE.ConeGeometry(0.05, 0.16, 12).rotateX(-Math.PI / 2).translate(0, 0, -0.39), 0xf6f8fb),
    box(0.74, 0.012, 0.11, 0, -0.01, 0.03, 0xdfe5ee),
    box(0.26, 0.01, 0.06, 0, 0.02, -0.38, 0xdfe5ee),
    box(0.012, 0.13, 0.08, 0, 0.08, -0.38, 0xe0402f),
    ...[-0.18, 0.18].map(x => painted(new THREE.CylinderGeometry(0.022, 0.022, 0.09, 10).rotateX(Math.PI / 2).translate(x, -0.035, 0.06), 0x4c5568)),
  );

/** Buses on the road, trains on their railway, and planes high above. */
export class TravelView {
  readonly group = new THREE.Group();
  /** How high planes fly. */
  private readonly sky: number;
  private track: THREE.Group | null = null;
  private shown: PathPoint[] | null = null;
  private readonly coaches = Array.from({ length: COACHES }, (_, i) => new THREE.Mesh(coach(i === 0), toy));
  private readonly buses = Array.from({ length: BUSES }, () => new THREE.Mesh(bus(), toy));
  private readonly skiBuses = ((shape) => Array.from({ length: SKI_BUSES }, () => new THREE.Mesh(shape, toy)))(skiBus());
  private readonly plane = new THREE.Mesh(plane(), toy);
  private readonly rail = new THREE.MeshStandardMaterial({ ...onGround, roughness: 0.9 });
  private readonly sleepers = new THREE.MeshStandardMaterial({ color: 0x5a4636, roughness: 0.9 });

  constructor(
    private readonly terrain: Terrain,
    private readonly resort: Resort,
  ) {
    this.sky = Math.max(...terrain.heights) * SCALE + 9;
    this.group.add(...[...this.coaches, ...this.buses, ...this.skiBuses, this.plane].map(m => mark(m, 'moving')));
  }

  sync(): void {
    const { rail } = this.resort;
    if (rail === this.shown) return;
    this.shown = rail;
    if (this.track) dispose(this.track);
    this.track = null;
    if (!rail) return;
    const track = new THREE.Group();
    const [gravel, bank] = [new THREE.Color(0x8d8a86), new THREE.Color(0xe9f0f8)];
    const steel = new THREE.Color(0x3a4150);
    const bed = [-9, -5, 5, 9].map((offset, i) => ({ offset: () => offset, color: i === 0 || i === 3 ? bank : gravel, opacity: i === 0 || i === 3 ? 0 : 1 }));
    const surface = new THREE.Mesh(strip(this.terrain, rail, { rails: bed, above: 1.3, fadeEnd: 300 }), this.rail);
    surface.receiveShadow = true;
    surface.renderOrder = 1;
    track.add(surface);
    for (const side of [-1.8, 1.8]) {
      const line = [side - 0.5, side + 0.5].map(offset => ({ offset: () => offset, color: steel, opacity: 1 }));
      const mesh = new THREE.Mesh(strip(this.terrain, rail, { rails: line, above: 2.2, fadeEnd: 300 }), this.rail);
      mesh.renderOrder = 2;
      track.add(mesh);
    }
    const length = rail[rail.length - 1].at;
    const count = Math.floor((length - 200) / 11);
    const ties = new THREE.InstancedMesh(new THREE.BoxGeometry(0.062, 0.006, 0.018), this.sleepers, Math.max(1, count));
    const marker = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      this.place(marker, rail, 6 + i * 11, 1, 0, 1.4);
      marker.updateMatrix();
      ties.setMatrixAt(i, marker.matrix);
    }
    track.add(mark(ties, 'soft'));
    this.track = track;
    this.group.add(track);
  }

  /** Puts something on a path, facing along it (`way` 1) or back (-1), `side` meters to its right. */
  private place(thing: THREE.Object3D, path: PathPoint[], at: number, way: number, side: number, above: number): void {
    const p = along(path, at);
    const [a, b] = [along(path, at - 9), along(path, at + 9)];
    const run = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const [fx, fz] = [((b.x - a.x) / run) * way, ((b.z - a.z) / run) * way];
    const [x, z] = [p.x - fz * side, p.z + fx * side];
    const { terrain } = this;
    const climb = (terrain.height(b.x, b.z) - terrain.height(a.x, a.z)) * way;
    thing.position.set(x * SCALE, (terrain.height(x, z) + above) * SCALE, z * SCALE);
    thing.rotation.set(-Math.atan2(climb, run), Math.atan2(fx, fz), 0, 'YXZ');
  }

  update(time: number, size: number): void {
    const { resort } = this;
    const { road, rail, contracts } = resort;
    const big = isClose(size) ? REAL.car : Math.min(1.8, size);
    const above = isClose(size) ? 0.25 : 1.5;

    const length = road[road.length - 1].at;
    const running = contracts.bus * 2;
    this.buses.forEach((mesh, i) => {
      mesh.visible = i < running;
      if (!mesh.visible) return;
      const climbing = i % 2 === 0;
      const covered = (time * 52 + (i * length) / BUSES) % length;
      this.place(mesh, road, climbing ? length - covered : covered, climbing ? -1 : 1, 3.6, above);
      mesh.scale.setScalar(big);
    });

    const driving = resort.skiBuses;
    this.skiBuses.forEach((mesh, i) => {
      mesh.visible = i < driving.length;
      if (!mesh.visible) return;
      this.place(mesh, driving[i].path, driving[i].at, 1, 2.6, above);
      mesh.scale.setScalar(big * 1.15);
    });

    const trains = rail !== null && resort.trainRuns;
    for (const mesh of this.coaches) mesh.visible = trains;
    if (trains) {
      // Up to the station, a stop, and down again.
      const far = rail[rail.length - 1].at;
      const travel = far / 72;
      const t = time % (travel * 2 + 16);
      const front = t < travel ? far - t * 72 : t < travel + 8 ? 0 : t < travel * 2 + 8 ? (t - travel - 8) * 72 : far + 500;
      this.coaches.forEach((mesh, i) => {
        const at = 14 + front + i * 23.5 * big;
        mesh.visible = at < far - 60;
        this.place(mesh, rail, Math.min(at, far), -1, 0, 2.3);
        mesh.scale.setScalar(big);
      });
    }

    this.plane.visible = contracts.plane > 0;
    if (this.plane.visible) {
      const f = (time % 60) / 18;
      this.plane.visible = f < 1;
      const across = this.terrain.size * SCALE;
      this.plane.position.set(-20 + f * (across + 40), this.sky - f * 3, across * 0.25 + f * across * 0.4);
      this.plane.rotation.set(0.02, Math.atan2(across + 40, across * 0.4), 0, 'YXZ');
      this.plane.scale.setScalar(2.4);
    }
  }
}
