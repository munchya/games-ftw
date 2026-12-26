import * as THREE from 'three';
import { seeded } from '../../../shared/random';
import { BUILDINGS, type BuildingType } from '../data/buildings';
import { closest } from '../sim/network';
import type { Resort } from '../sim/resort';
import { along, smoothPath } from '../sim/slope';
import { distance, type Point, type Terrain } from '../sim/terrain';
import { car, church, cottage, HOUSES, lamp } from './houses';
import { onGround, strip } from './strips';
import { dispose, SCALE, toy } from './world';

const CARS = 14;
const CAR_COLORS = [0xd8392b, 0x2f7de1, 0xf4f4f4, 0x30343f, 0xe2a72e, 0x7a8b99];
const ground = new THREE.MeshStandardMaterial({ ...onGround, roughness: 0.95 });

const models = new Map<BuildingType, THREE.BufferGeometry>();
/** The model of a building, facing +z. Shared, so it must not be thrown away. */
export function houseModel(type: BuildingType): THREE.BufferGeometry {
  let geometry = models.get(type);
  if (!geometry) models.set(type, (geometry = HOUSES[type]()));
  return geometry;
}

/** The old village, its road, and everything the player builds. */
export class VillageView {
  readonly group = new THREE.Group();
  private readonly old: { mesh: THREE.Mesh; at: Point }[] = [];
  private readonly built = new Map<number, THREE.Mesh>();
  private streets = new THREE.Group();
  private readonly cars: THREE.InstancedMesh;

  constructor(
    private readonly terrain: Terrain,
    private readonly resort: Resort,
  ) {
    const { village, road } = resort;
    const random = seeded(3);
    const put = (geometry: THREE.BufferGeometry, at: Point, turn: number, size = 1) => {
      const mesh = this.stand(geometry, at, turn);
      mesh.scale.setScalar(size);
      this.old.push({ mesh, at });
    };
    const start = road[Math.min(3, road.length - 1)];
    const main = Math.atan2(start.x - village.x, start.z - village.z);
    const around = (angle: number, away: number): Point => ({ x: village.x + Math.sin(angle) * away, z: village.z + Math.cos(angle) * away });
    // The church stands across the square from the road.
    const churchAt = around(main + Math.PI, 46);
    put(church(), churchAt, main, 1.15);
    for (let i = 0; i < 9; i++) {
      const at = around(main + 0.55 + (i / 9) * Math.PI * 2 * 0.86, 62 + (i % 3) * 30 + random() * 10);
      if (distance(at, churchAt) < 42) continue;
      put(cottage(i), at, Math.atan2(village.x - at.x, village.z - at.z) + (random() - 0.5) * 0.4, 1 + random() * 0.2);
    }
    for (let i = 0; i < 6; i++) put(lamp(), around(main + 0.5 + i * 1.05, 25), 0, 1.1);

    const gray = new THREE.Color(0x6d7480);
    const bank = new THREE.Color(0xe9f0f8);
    const rails = [-12, -7.5, -7, 7, 7.5, 12].map((offset, i) => ({ offset: () => offset, color: i === 2 || i === 3 ? gray : bank, opacity: i === 0 || i === 5 ? 0 : 1 }));
    const surface = new THREE.Mesh(strip(terrain, road, { rails, above: 1.2, fadeEnd: 400 }), ground);
    surface.receiveShadow = true;
    surface.renderOrder = 1;
    this.group.add(surface, this.streets);

    this.cars = new THREE.InstancedMesh(car(), toy, CARS);
    this.cars.frustumCulled = false;
    for (let i = 0; i < CARS; i++) this.cars.setColorAt(i, new THREE.Color(CAR_COLORS[i % CAR_COLORS.length]));
    this.group.add(this.cars);
  }

  private stand(geometry: THREE.BufferGeometry, at: Point, turn: number): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, toy);
    mesh.position.set(at.x * SCALE, this.terrain.height(at.x, at.z) * SCALE, at.z * SCALE);
    mesh.rotation.y = turn;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    return mesh;
  }

  /** Follows what was built. Old houses give way to new things. */
  sync(): void {
    const { lifts, slopes, buildings, village, road } = this.resort;
    for (const [id, mesh] of this.built) {
      if (buildings.some(b => b.id === id)) continue;
      mesh.removeFromParent();
      this.built.delete(id);
    }
    for (const b of buildings) if (!this.built.has(b.id)) this.built.set(b.id, this.stand(houseModel(b.type), b.at, b.turn));
    const paths = [...slopes.map(s => s.path), ...lifts.map(l => [{ ...l.bottom, at: 0 }, { ...l.top, at: l.length }]), road.filter(p => p.at > 40)];
    for (const { mesh, at } of this.old) {
      mesh.visible = paths.every(path => closest(path, at).away > 28) && buildings.every(b => distance(b.at, at) > BUILDINGS[b.type].radius + 14);
    }

    // Trodden paths from the square to every door.
    dispose(this.streets);
    this.streets = new THREE.Group();
    this.group.add(this.streets);
    const snow = new THREE.Color(0xcfd6df);
    const rails = [-6, -3.5, 3.5, 6].map((offset, i) => ({ offset: () => offset, color: snow, opacity: i === 0 || i === 3 ? 0 : 0.9 }));
    const doors = [
      ...buildings.filter(b => BUILDINGS[b.type].where === 'village').map(b => b.at),
      ...this.old.filter(o => o.mesh.visible && distance(o.at, village) > 40).map(o => o.at),
    ];
    for (const at of doors) {
      const path = smoothPath([village, { x: (village.x + at.x) / 2 + (at.z - village.z) * 0.08, z: (village.z + at.z) / 2 - (at.x - village.x) * 0.08 }, at]);
      const street = new THREE.Mesh(strip(this.terrain, path, { rails, above: 0.9 }), ground);
      street.receiveShadow = true;
      this.streets.add(street);
    }
  }

  /** Cars go up on one side of the road and down on the other. */
  update(time: number, size: number): void {
    const { road } = this.resort;
    const length = road[road.length - 1].at;
    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    // Fewer cars while there is nothing to come for.
    const busy = Math.min(CARS, 2 + Math.floor(this.resort.guests.length / 8));
    const s = Math.min(1.8, size);
    for (let i = 0; i < CARS; i++) {
      const climbing = i % 2 === 0;
      const covered = (time * 95 + (i * length) / CARS + ((i * 97) % 60)) % length;
      const at = climbing ? length - covered : covered;
      const p = along(road, at);
      const [a, b] = [along(road, at - 12), along(road, at + 12)];
      const run = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const way = climbing ? -1 : 1;
      const [fx, fz] = [((b.x - a.x) / run) * way, ((b.z - a.z) / run) * way];
      const [x, z] = [p.x - fz * 3.4, p.z + fx * 3.4];
      matrix.compose(
        new THREE.Vector3(x * SCALE, (this.terrain.height(x, z) + 1.4) * SCALE, z * SCALE),
        turn.setFromAxisAngle(up, Math.atan2(fx, fz)),
        new THREE.Vector3(s, s, s).multiplyScalar(i < busy ? 1 : 0),
      );
      this.cars.setMatrixAt(i, matrix);
    }
    this.cars.instanceMatrix.needsUpdate = true;
  }
}
