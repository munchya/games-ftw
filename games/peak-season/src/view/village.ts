import * as THREE from 'three';
import { seeded } from '../../../shared/random';
import { BUILDINGS, type BuildingType } from '../data/buildings';
import { closest } from '../sim/network';
import type { Resort } from '../sim/resort';
import { along, smoothPath } from '../sim/slope';
import { distance, type Point, type Terrain } from '../sim/terrain';
import { isClose, LAMPS, REAL } from './closeup';
import { car, church, cottage, HOUSES, lamp, nearby, PROPS } from './houses';
import { grained } from './grain';
import { mark } from './solids';
import { onGround, strip } from './strips';
import { dispose, SCALE, snowyToy, toy } from './world';

const CARS = 14;
const SMOKES = 24;
const PUFFS = 9;
const CAR_COLORS = [0xd8392b, 0x2f7de1, 0xf4f4f4, 0x30343f, 0xe2a72e, 0x7a8b99];
const ground = grained(new THREE.MeshStandardMaterial({ ...onGround, roughness: 0.95 }), { name: 'paths', look: 'snow', amount: 1.3 });

const models = new Map<string, THREE.BufferGeometry>();
/** The model of a building, facing +z, for the map or for someone on skis. Shared, so it must not be thrown away. */
export function houseModel(type: BuildingType, style: number, close = false): THREE.BufferGeometry {
  const look = style % HOUSES[type].length;
  const key = `${type}${look}${close ? 'close' : ''}`;
  let geometry = models.get(key);
  if (!geometry) models.set(key, (geometry = close ? nearby(HOUSES[type][look]) : HOUSES[type][look]()));
  return geometry;
}

/** The old village, its road, and everything the player builds. */
export class VillageView {
  readonly group = new THREE.Group();
  /** What stood here before, and how much room each needs. */
  private readonly old: { mesh: THREE.Mesh; at: Point; room: number; size: number; real: number }[] = [];
  /** Chimneys that smoke. */
  private chimneys: THREE.Vector3[] = [];
  private readonly smoke: THREE.InstancedMesh;
  private readonly glow = new THREE.PointLight(0xffb866, 0, 9);
  private readonly built = new Map<number, THREE.Mesh>();
  private streets = new THREE.Group();
  /** What lies on the ground, and how high above it. */
  private readonly paved: { mesh: THREE.Object3D; above: number }[] = [];
  private close = false;
  private readonly cars: THREE.InstancedMesh;

  constructor(
    private readonly terrain: Terrain,
    private readonly resort: Resort,
  ) {
    const { village, road } = resort;
    const random = seeded(3);
    const { land } = resort;
    const put = (geometry: THREE.BufferGeometry, at: Point, turn: number, size = 1, room = 14) => {
      // Real houses, roads and lakes come first.
      if (land && (land.houseNear(at, room + 2) || land.at(at) === 'water' || (room > 2 && land.roadNear(at, room * 0.6 + 4)))) return geometry.dispose();
      const mesh = this.stand(geometry, at, turn);
      mesh.scale.setScalar(size);
      // Everything with much room is a house or a car park.
      this.old.push({ mesh, at, room, size, real: room > 12 ? REAL.house : REAL.thing });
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
    for (let i = 0; i < 6; i++) put(lamp(), around(main + 0.5 + i * 1.05, 27), 0, 1.1, 2);
    // The square: a tree with lights, a small market and places to sit.
    const facing = (at: Point) => Math.atan2(village.x - at.x, village.z - at.z);
    put(PROPS.festiveTree(), around(main + 2.2, 17), 0, 1.1, 5);
    for (let i = 0; i < 4; i++) {
      const at = around(main + 1.05 + i * 0.36, 31);
      put(PROPS.stall(i), at, facing(at), 1.1, 5);
    }
    for (const angle of [-1.1, -1.7, -2.3]) {
      const at = around(main + angle, 21);
      put(PROPS.bench(), at, facing(at), 1.2, 3);
    }
    put(PROPS.snowman(), around(main - 2, 32), main - 2 + Math.PI, 1.3, 3);
    for (const { mesh, at } of this.old.filter(o => distance(o.at, village) > 55)) {
      const out = mesh.rotation.y;
      const side = { x: at.x + Math.cos(out) * 21, z: at.z - Math.sin(out) * 21 };
      put(PROPS.fence(), side, out + Math.PI / 2, 1, 3);
    }
    // Along the road: lamps, a bus stop and parked cars.
    const beside = (at: number, side: number): [Point, number] => {
      const [p, a, b] = [along(road, at), along(road, at - 8), along(road, at + 8)];
      const run = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      return [{ x: p.x - ((b.z - a.z) / run) * side, z: p.z + ((b.x - a.x) / run) * side }, Math.atan2(-(b.z - a.z) * -side, (b.x - a.x) * -side)];
    };
    for (let i = 0; i < 9; i++) put(lamp(), beside(60 + i * 45, i % 2 ? 11 : -11)[0], 0, 1.3, 2);
    put(PROPS.busStop(), ...beside(88, 15), 1.2, 6);
    put(PROPS.parking(), ...beside(150, -21), 1.1, 13);
    put(PROPS.parking(), ...beside(190, -21), 1.1, 13);

    const gray = new THREE.Color(0x6d7480);
    const bank = new THREE.Color(0xe9f0f8);
    const rails = [-12, -7.5, -7, 7, 7.5, 12].map((offset, i) => ({ offset: () => offset, color: i === 2 || i === 3 ? gray : bank, opacity: i === 0 || i === 5 ? 0 : 1 }));
    const surface = new THREE.Mesh(strip(terrain, road, { rails, above: 1.2, fadeEnd: 400 }), ground);
    surface.receiveShadow = true;
    surface.renderOrder = 1;
    const square = this.square(village);
    this.paved.push({ mesh: surface, above: 1.2 }, { mesh: square, above: 1.1 });
    this.group.add(surface, square, this.streets);

    this.cars = new THREE.InstancedMesh(car(), toy, CARS);
    this.cars.frustumCulled = false;
    for (let i = 0; i < CARS; i++) this.cars.setColorAt(i, new THREE.Color(CAR_COLORS[i % CAR_COLORS.length]));
    this.group.add(mark(this.cars, 'moving'));
    this.smoke = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.026, 2),
      new THREE.MeshStandardMaterial({ color: 0xdfe5ee, transparent: true, opacity: 0.2, depthWrite: false }),
      SMOKES * PUFFS,
    );
    this.smoke.frustumCulled = false;
    this.glow.position.set(village.x * SCALE, (terrain.height(village.x, village.z) + 55) * SCALE, village.z * SCALE);
    this.group.add(this.smoke, this.glow);
  }

  /** What still stands of the old village, with the room it needs, and the houses people live in. */
  get standing(): { at: Point; room: number }[] {
    return this.old.filter(o => o.mesh.visible).map(({ at, room }) => ({ at, room }));
  }
  get homes(): Point[] {
    return [...(this.resort.land?.houses ?? []), ...this.cottages];
  }
  /** The old houses around the square. */
  get cottages(): Point[] {
    return this.standing.filter(o => o.room === 14).map(o => o.at);
  }

  /** The paved square in the middle of the village. */
  private square({ x, z }: Point): THREE.Mesh {
    const position: number[] = [];
    const color: number[] = [];
    const index: number[] = [];
    const [rings, around] = [6, 40];
    const paving = new THREE.Color(0xb7b2ad);
    for (let ring = 0; ring <= rings; ring++) {
      for (let i = 0; i < around; i++) {
        const [a, r] = [(i / around) * Math.PI * 2, (ring / rings) * 38];
        const [px, pz] = [x + Math.cos(a) * r, z + Math.sin(a) * r];
        position.push(px * SCALE, (this.terrain.height(px, pz) + 1.1) * SCALE, pz * SCALE);
        const shade = 1 - (((ring * 7 + i * 3) % 5) / 5) * 0.14;
        color.push(paving.r * shade, paving.g * shade, paving.b * shade, ring === rings ? 0 : 0.95);
        if (ring === 0) continue;
        const [k, next] = [ring * around + i, ring * around + ((i + 1) % around)];
        index.push(k, k - around, next, next, k - around, next - around);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 4));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, ground);
    mesh.receiveShadow = true;
    return mesh;
  }

  /** A car park is flat, so it stands on its highest corner instead of sinking into the hill. */
  private floor(at: Point, flat: boolean, size = 1): number {
    const reach = flat ? [-21 * size, 0, 21 * size] : [0];
    return Math.max(...reach.flatMap(dx => reach.map(dz => this.terrain.height(at.x + dx, at.z + dz))));
  }

  private stand(geometry: THREE.BufferGeometry, at: Point, turn: number, flat = false): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, snowyToy);
    mesh.position.set(at.x * SCALE, this.floor(at, flat) * SCALE, at.z * SCALE);
    mesh.rotation.y = turn;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    return mesh;
  }

  /** For someone on skis everything has its real size, and lies on the snow instead of above it. */
  closeUp(on: boolean): void {
    this.close = on;
    this.fit();
  }

  private fit(): void {
    const { close, resort } = this;
    for (const { mesh, size, real } of this.old) mesh.scale.setScalar(close ? size * real : size);
    for (const b of resort.buildings) {
      const mesh = this.built.get(b.id);
      if (!mesh) continue;
      const size = close ? REAL.house : 1;
      mesh.geometry = houseModel(b.type, b.style, close);
      mesh.scale.setScalar(size);
      mesh.position.y = this.floor(b.at, b.type === 'parking', size) * SCALE;
    }
    for (const { mesh, above } of [...this.paved, { mesh: this.streets, above: 0.9 }]) mesh.position.y = close ? (0.2 - above) * SCALE : 0;

    const smoking = [...this.old.filter(o => o.room === 14 && o.mesh.visible && distance(o.at, resort.village) < 140).map(o => o.mesh), ...resort.buildings.flatMap(b => (b.type === 'parking' ? [] : this.built.get(b.id) ?? []))];
    this.chimneys = smoking.slice(-SMOKES).map(mesh => {
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      return new THREE.Vector3(0.03, mesh.geometry.boundingBox!.max.y * 0.95, -0.03).multiply(mesh.scale).applyEuler(mesh.rotation).add(mesh.position);
    });
  }

  /** Follows what was built. Old houses give way to new things. */
  sync(): void {
    const { lifts, slopes, buildings, village, road } = this.resort;
    for (const [id, mesh] of this.built) {
      if (buildings.some(b => b.id === id)) continue;
      mesh.removeFromParent();
      this.built.delete(id);
    }
    for (const b of buildings) if (!this.built.has(b.id)) this.built.set(b.id, this.stand(houseModel(b.type, b.style), b.at, b.turn, b.type === 'parking'));
    const paths = [...slopes.map(s => s.path), ...lifts.map(l => [{ ...l.bottom, at: 0 }, { ...l.top, at: l.length }]), road.filter(p => p.at > 40)];
    for (const { mesh, at, room } of this.old) {
      mesh.visible = paths.every(path => closest(path, at).away > (room < 13 ? 4 + room : 28)) && buildings.every(b => distance(b.at, at) > BUILDINGS[b.type].radius + room);
    }

    // Trodden paths from the square to every door.
    dispose(this.streets);
    this.streets = new THREE.Group();
    this.group.add(this.streets);
    const snow = new THREE.Color(0xcfd6df);
    const rails = [-6, -3.5, 3.5, 6].map((offset, i) => ({ offset: () => offset, color: snow, opacity: i === 0 || i === 3 ? 0 : 0.9 }));
    const doors = [
      ...buildings.filter(b => BUILDINGS[b.type].where === 'village' && distance(b.at, village) < 350).map(b => b.at),
      ...this.old.filter(o => o.room === 14 && o.mesh.visible && distance(o.at, village) > 40).map(o => o.at),
    ];
    for (const at of doors) {
      const path = smoothPath([village, { x: (village.x + at.x) / 2 + (at.z - village.z) * 0.08, z: (village.z + at.z) / 2 - (at.x - village.x) * 0.08 }, at]);
      const street = new THREE.Mesh(strip(this.terrain, path, { rails, above: 0.9 }), ground);
      street.receiveShadow = true;
      this.streets.add(street);
    }
    this.fit();
  }

  /** Cars go up on one side of the road and down on the other. */
  update(time: number, size: number, dark: number): void {
    this.glow.intensity = dark * 7 * (isClose(size) ? LAMPS.light : 1);
    this.updateSmoke(time);
    const { road } = this.resort;
    const length = road[road.length - 1].at;
    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    // Fewer cars while there is nothing to come for.
    const busy = Math.min(CARS, 2 + Math.floor(this.resort.guests.length / 8));
    const s = isClose(size) ? REAL.car : Math.min(1.8, size);
    const above = isClose(size) ? 0.25 : 1.4;
    for (let i = 0; i < CARS; i++) {
      const climbing = i % 2 === 0;
      const covered = (time * 68 + (i * length) / CARS + ((i * 97) % 60)) % length;
      const at = climbing ? length - covered : covered;
      const p = along(road, at);
      const [a, b] = [along(road, at - 12), along(road, at + 12)];
      const run = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const way = climbing ? -1 : 1;
      const [fx, fz] = [((b.x - a.x) / run) * way, ((b.z - a.z) / run) * way];
      const [x, z] = [p.x - fz * 3.4, p.z + fx * 3.4];
      matrix.compose(
        new THREE.Vector3(x * SCALE, (this.terrain.height(x, z) + above) * SCALE, z * SCALE),
        turn.setFromAxisAngle(up, Math.atan2(fx, fz)),
        new THREE.Vector3(s, s, s).multiplyScalar(i < busy ? 1 : 0),
      );
      this.cars.setMatrixAt(i, matrix);
    }
    this.cars.instanceMatrix.needsUpdate = true;
  }

  private updateSmoke(time: number): void {
    const matrix = new THREE.Matrix4();
    this.smoke.count = this.chimneys.length * PUFFS;
    this.chimneys.forEach(({ x, y, z }, i) => {
      for (let k = 0; k < PUFFS; k++) {
        const age = (time * 0.22 + k / PUFFS + i * 0.37) % 1;
        const s = Math.sin(age * Math.PI) * (0.4 + age);
        matrix.makeScale(s, s, s).setPosition(x + age * age * 0.12, y + age * 0.24, z + age * 0.05);
        this.smoke.setMatrixAt(i * PUFFS + k, matrix);
      }
    });
    this.smoke.instanceMatrix.needsUpdate = true;
  }
}
