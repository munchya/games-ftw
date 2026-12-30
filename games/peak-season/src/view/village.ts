import * as THREE from 'three';
import { seeded } from '../../../shared/random';
import { BUILDINGS, type BuildingType } from '../data/buildings';
import { beside, ROAD_HOUSES, SQUARE } from '../sim/layout';
import { closest } from '../sim/network';
import type { Resort } from '../sim/resort';
import { along, type PathPoint, smoothPath } from '../sim/slope';
import { distance, type Point, type Terrain } from '../sim/terrain';
import { isClose, LAMPS, REAL } from './closeup';
import { puffs } from './air';
import { car, church, cottage, HOUSES, lamp, nearby, OVER, OVERHEAD, pagoda, PROPS } from './houses';
import { grained } from './grain';
import { cone, glowing, pool, tilt } from './nightlife';
import { mark } from './solids';
import { onGround, type Rail, strip } from './strips';
import { dispose, SCALE, snowyToy, toy } from './world';

const CARS = 14;
const SMOKES = 60;
const PUFFS = 9;
const CAR_COLORS = [0xd8392b, 0x2f7de1, 0xf4f4f4, 0x30343f, 0xe2a72e, 0x7a8b99];
/** Paving, trodden snow in the middle of a street, and the snow shoveled to its sides. */
const [STONES, TRODDEN, SHOVELED] = [0xa39c94, 0xd3cabf, 0xf1f5fa].map(hex => new THREE.Color(hex));
/** Meters between two lamps, and between two strings of lights over a street. */
const LAMP_GAP = 34;
/** Meters that small houses stand closer to the street for someone on skis. */
const CLOSER = 7;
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

/** Shapes of the old village, from far away and from close by. */
const shapes = new Map<string, THREE.BufferGeometry>();
function shape(name: string, close: boolean, build: () => THREE.BufferGeometry): THREE.BufferGeometry {
  const key = name + (close ? ' close' : '');
  let geometry = shapes.get(key);
  if (!geometry) shapes.set(key, (geometry = close ? nearby(build) : build()));
  return geometry;
}

/** A piece of a path as a path of its own. */
function part(path: PathPoint[], from: number, to: number): PathPoint[] {
  const pieces = Math.max(1, Math.round((to - from) / 6));
  return Array.from({ length: pieces + 1 }, (_, i) => ({ ...along(path, from + ((to - from) * i) / pieces), at: ((to - from) * i) / pieces }));
}

/** Something that stood here before the player came. */
interface Old {
  mesh: THREE.Mesh;
  shape: (close: boolean) => THREE.BufferGeometry;
  at: Point;
  turn: number;
  /** How much room it needs. */
  room: number;
  size: number;
  real: number;
  what: 'house' | 'hut' | 'lamp' | 'over' | 'thing';
  /** Stands on a street, so houses may be right next to it. */
  street: boolean;
}

/** The old village with its streets, its road, and everything the player builds. */
export class VillageView {
  readonly group = new THREE.Group();
  private readonly old: Old[] = [];
  /** Chimneys that smoke. */
  private chimneys: THREE.Vector3[] = [];
  private readonly smoke: THREE.InstancedMesh;
  private readonly glow = new THREE.PointLight(0xffb866, 0, 1.7);
  private readonly shine = glowing();
  /** Light under the lamps and in front of the houses. */
  private lights = new THREE.Group();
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
    const { village, road, land, layout } = resort;
    const japan = resort.mountain.id === 'niseko';
    const random = seeded(3);
    type Extra = Partial<Pick<Old, 'size' | 'room' | 'what' | 'street'>>;
    const add = (name: string, build: () => THREE.BufferGeometry, at: Point, turn: number, { size = 1, room = 3, what = 'thing', street = false }: Extra = {}) => {
      const look = (close: boolean) => shape(name, close, build);
      const mesh = this.stand(look(false), at, turn);
      mesh.scale.setScalar(size);
      this.old.push({ mesh, shape: look, at, turn, room, size, what, street, real: what === 'house' ? REAL.house : REAL.thing });
    };
    /** The same where the map may have something else already. */
    const put = (name: string, build: () => THREE.BufferGeometry, at: Point, turn: number, extra: Extra = {}) => {
      const room = extra.room ?? 3;
      if (land && (land.houseNear(at, room + 2) || land.at(at) === 'water' || (room > 2 && land.roadNear(at, room * 0.6 + 4)))) return;
      add(name, build, at, turn, extra);
    };
    const facing = (at: Point) => Math.atan2(village.x - at.x, village.z - at.z);

    add(japan ? 'pagoda' : 'church', japan ? pagoda : church, layout.church.at, layout.church.turn, { size: japan ? 1 : 1.2, room: 14.5 });
    layout.lots.forEach(({ at, turn }, i) => add(`cottage${i % 7}`, () => cottage(i % 7), at, turn + (random() - 0.5) * 0.07, { size: 1 + random() * 0.12, room: 14, what: 'house' }));

    // The square: everything goes where no street begins.
    const ways = [{ path: road, half: 8 }, ...layout.streets];
    const used: { at: Point; wide: number }[] = [];
    const onSquare = (from: number, away: number, wide: number, apart: number): Point | null => {
      for (let i = 0; i < 72; i++) {
        const a = from + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.0873;
        const at = { x: village.x + Math.sin(a) * away, z: village.z + Math.cos(a) * away };
        if (ways.some(w => closest(w.path, at).away < Math.min(w.half, 6) + wide) || used.some(u => distance(u.at, at) < u.wide + apart)) continue;
        used.push({ at, wide: apart });
        return at;
      }
      return null;
    };
    const main = Math.atan2(layout.church.at.x - village.x, layout.church.at.z - village.z);
    const set = (name: string, build: () => THREE.BufferGeometry, from: number, away: number, wide: number, extra: Extra = {}, apart = wide) => {
      const at = onSquare(main + from, away, wide, apart);
      if (at) put(name, build, at, facing(at), { room: wide, ...extra });
    };
    set('tree', PROPS.festiveTree, 0.5, 19, 8.5, { size: 1.35 });
    for (let i = 0; i < 5; i++) set(`stall${i % 4}`, () => PROPS.stall(i % 4), 1.4 + i * 0.4, 31.5, 5.2, { size: 1.15, what: 'hut' });
    for (let i = 0; i < 4; i++) set('bench', PROPS.bench, 1 + i * 1.5, 21, 3, { size: 1.2 });
    set('snowman', PROPS.snowman, -1, 32, 3, { size: 1.3 });
    for (let i = 0; i < 6; i++) set('lamp', lamp, 0.4 + i * 1.05, 28, 1.6, { size: 1.1, what: 'lamp' }, 5.5);
    for (let i = 0; i < 4; i++) set('potted', PROPS.potted, i * 1.6, 35, 2, { size: 1.2 }, 4);

    // Along the streets: lamps in turn on both sides, strings of lights above, and small things at the houses.
    for (const { path, half, main: first } of layout.streets) {
      const end = path[path.length - 1].at;
      const start = path[0].at + (distance(path[0], village) < 1 ? SQUARE : 14);
      const alone = (at: Point) => ways.every(w => w.path === path || closest(w.path, at).away > w.half + 2);
      const side = (name: string, build: () => THREE.BufferGeometry, at: number, away: number, extra: Extra) => {
        const spot = beside(path, at, away);
        if (alone(spot.at)) add(name, build, spot.at, spot.turn, { room: 1.5, street: true, ...extra });
      };
      const over = (name: string, build: () => THREE.BufferGeometry, at: number, size = 1) => {
        const spot = beside(path, at, 0.001);
        if ([-1, 1].every(k => alone(beside(path, at, k * half).at))) add(name, build, along(path, at), spot.turn + Math.PI / 2, { size, room: 2, what: 'over', street: true });
      };
      for (let at = start + 10, i = 0; at < end - 4; at += LAMP_GAP / 2, i++) {
        side('lamp', lamp, at, (i % 2 ? 1 : -1) * (half - 0.6), { size: 1.15, what: 'lamp' });
        if (i % 2 === 0) over(`garland${half}${japan}`, () => OVER.garland(half * 0.02, japan), at + LAMP_GAP / 4);
        side(i % 3 ? 'potted' : 'bench', i % 3 ? PROPS.potted : PROPS.bench, at + 7, (i % 2 ? -1 : 1) * (half - 1), { size: 1.1 });
      }
      if (!first) continue;
      if (japan) over('torii', () => OVER.torii(0.3), start + 3, 1.05);
      else over('gate', () => OVER.gate(0.3), start + 3, 1.05);
      // Where the main street ends skiers meet: racks, a map and a last hut.
      const plaza = path[path.length - 1];
      const heading = Math.atan2(plaza.x - along(path, end - 12).x, plaza.z - along(path, end - 12).z);
      const around = (a: number, away: number): Point => ({ x: plaza.x + Math.sin(heading + a) * away, z: plaza.z + Math.cos(heading + a) * away });
      this.paved.push({ mesh: this.paving(plaza, 21), above: 1.1 });
      for (const [name, build, a, size] of [['rack', PROPS.rack, -0.55, 1.2], ['board', PROPS.board, 0, 1.3], ['rack', PROPS.rack, 0.55, 1.2], ['stall1', () => PROPS.stall(1), 1.35, 1.2], ['rack', PROPS.rack, -1.35, 1.2]] as const) {
        const at = around(a, 17);
        put(name, build, at, heading + a + Math.PI, { size, room: 4, what: name.startsWith('stall') ? 'hut' : 'thing' });
      }
      for (const a of [-0.95, 0.95]) put('lamp', lamp, around(a, 18.5), 0, { size: 1.15, room: 2, what: 'lamp' });
    }

    // Along the road: lamps, a bus stop and parked cars behind the last houses.
    const roadside = (at: number, away: number): [Point, number] => {
      const { at: p, turn } = beside(road, at, away);
      return [p, turn];
    };
    for (let i = 0; i < 10; i++) put('lamp', lamp, roadside(58 + i * 45, i % 2 ? 11 : -11)[0], 0, { size: 1.3, room: 2, what: 'lamp' });
    put('busStop', PROPS.busStop, ...roadside(48, 13), { size: 1.2, room: 6, street: true });
    for (const at of [22, 62]) put('parking', PROPS.parking, ...roadside(ROAD_HOUSES.to + at, -21), { size: 1.1, room: 13 });

    const gray = new THREE.Color(0x6d7480);
    const rails = [-12, -7.5, -7, 7, 7.5, 12].map((offset, i) => ({ offset: () => offset, color: i === 2 || i === 3 ? gray : SHOVELED, opacity: i === 0 || i === 5 ? 0 : 1 }));
    const surface = new THREE.Mesh(strip(terrain, part(road, SQUARE - 8, road[road.length - 1].at), { rails, above: 1.2, fade: 6, fadeEnd: 400 }), ground);
    surface.receiveShadow = true;
    surface.renderOrder = 1;
    this.paved.push({ mesh: surface, above: 1.2 }, { mesh: this.paving(village, SQUARE), above: 1.1 });
    this.group.add(...this.paved.map(p => p.mesh), this.streets, this.lights);

    this.cars = new THREE.InstancedMesh(car(), toy, CARS);
    this.cars.frustumCulled = false;
    for (let i = 0; i < CARS; i++) this.cars.setColorAt(i, new THREE.Color(CAR_COLORS[i % CAR_COLORS.length]));
    this.group.add(mark(this.cars, 'moving'));
    this.smoke = puffs(0.04, 0xdfe5ee, 0.34, SMOKES * PUFFS);
    this.glow.position.set(village.x * SCALE, (terrain.height(village.x, village.z) + 34) * SCALE, village.z * SCALE);
    this.group.add(this.smoke, this.glow);
  }

  /** What still stands of the old village, with the room it needs, and the houses people live in. */
  get standing(): { at: Point; room: number }[] {
    return this.old.filter(o => o.mesh.visible).map(({ at, room }) => ({ at, room }));
  }
  get homes(): Point[] {
    return [...(this.resort.land?.houses ?? []), ...this.cottages];
  }
  /** The old houses along the streets. */
  get cottages(): Point[] {
    return this.old.filter(o => o.what === 'house' && o.mesh.visible).map(o => o.at);
  }

  /** A round place paved with rings of stones, with snow blown over its edge. */
  private paving({ x, z }: Point, wide: number): THREE.Mesh {
    const position: number[] = [];
    const color: number[] = [];
    const index: number[] = [];
    const [rings, around] = [Math.round(wide / 2.4), 56];
    for (let ring = 0; ring <= rings; ring++) {
      for (let i = 0; i < around; i++) {
        const [a, r] = [(i / around) * Math.PI * 2, (ring / rings) * wide];
        const [px, pz] = [x + Math.cos(a) * r, z + Math.sin(a) * r];
        position.push(px * SCALE, (this.terrain.height(px, pz) + 1.1) * SCALE, pz * SCALE);
        // Every fourth ring is darker, and people have carried snow everywhere.
        const mix = STONES.clone().lerp(TRODDEN, 0.35 + (((ring * 7 + i * 5) % 9) / 9) * 0.45).multiplyScalar(ring % 4 === 2 ? 0.82 : 1);
        color.push(mix.r, mix.g, mix.b, ring === rings ? 0 : 0.96);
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
    for (const { mesh, at, turn, size, real, what, shape: look } of this.old) {
      mesh.geometry = look(close);
      mesh.scale.setScalar(close ? size * real : size);
      // Streets keep their width, so what hangs over them only gets lower, and houses move up to them.
      if (what === 'over' && close) mesh.scale.set(size, size * OVERHEAD, size * OVERHEAD);
      if (what !== 'house') continue;
      const spot = close ? { x: at.x + Math.sin(turn) * CLOSER, z: at.z + Math.cos(turn) * CLOSER } : at;
      mesh.position.set(spot.x * SCALE, this.floor(spot, false) * SCALE, spot.z * SCALE);
    }
    for (const b of resort.buildings) {
      const mesh = this.built.get(b.id);
      if (!mesh) continue;
      const size = close ? REAL.house : 1;
      mesh.geometry = houseModel(b.type, b.style, close);
      mesh.scale.setScalar(size);
      mesh.position.y = this.floor(b.at, b.type === 'parking', size) * SCALE;
    }
    for (const { mesh, above } of [...this.paved, { mesh: this.streets, above: 0.9 }]) mesh.position.y = close ? (0.2 - above) * SCALE : 0;

    const smoking = [...this.old.filter(o => (o.what === 'house' || o.what === 'hut') && o.mesh.visible).map(o => o.mesh), ...resort.buildings.flatMap(b => (b.type === 'parking' ? [] : this.built.get(b.id) ?? []))];
    this.lightUp();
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
    const paths = [...slopes.map(s => ({ path: s.path, half: s.width / 2 })), ...lifts.map(l => ({ path: [{ ...l.bottom, at: 0 }, { ...l.top, at: l.length }], half: 6 }))];
    const asphalt = road.filter(p => p.at > 40);
    for (const { mesh, at, room, street } of this.old) {
      mesh.visible =
        paths.every(({ path, half }) => closest(path, at).away > half + room) &&
        (street || room > 13 || closest(asphalt, at).away > 4 + room) &&
        buildings.every(b => distance(b.at, at) > (street ? BUILDINGS[b.type].radius * 0.62 : BUILDINGS[b.type].radius + room - 3));
    }

    dispose(this.streets);
    this.streets = new THREE.Group();
    this.group.add(this.streets);
    const lay = (path: PathPoint[], rails: Rail[], fade: number) => {
      const street = new THREE.Mesh(strip(this.terrain, path, { rails, above: 0.9, fade, step: 6 }), ground);
      street.receiveShadow = true;
      this.streets.add(street);
    };
    const { layout } = this.resort;
    // Streets stop where a slope or an older building is.
    for (const { path, half } of layout.streets) {
      const rails = [[-half - 4, SHOVELED, 0], [-half - 1.2, SHOVELED, 0.95], [-half, STONES, 1], [-half + 1.6, STONES, 1], [-half + 2.2, TRODDEN, 1], [half - 2.2, TRODDEN, 1], [half - 1.6, STONES, 1], [half, STONES, 1], [half + 1.2, SHOVELED, 0.95], [half + 4, SHOVELED, 0]].map(([offset, color, opacity]) => ({ offset: () => offset as number, color: color as THREE.Color, opacity: opacity as number }));
      const end = path[path.length - 1].at;
      const open = (at: number) => {
        const p = along(path, at);
        return buildings.every(b => distance(b.at, p) > BUILDINGS[b.type].radius * 0.6 + half) && slopes.every(s => closest(s.path, p).away > s.width / 2 + half);
      };
      let from: number | null = null;
      for (let at = distance(path[0], village) < 1 ? SQUARE - 7 : 0; at <= end + 4; at += 4) {
        const free = at <= end && open(at);
        if (free) from ??= at;
        else {
          if (from !== null && at - 4 - from > 12) lay(part(path, from, Math.min(end, at - 4)), rails, 5);
          from = null;
        }
      }
    }
    // Trodden paths from the nearest street to every door.
    const trodden = [-5, -2.6, 2.6, 5].map((offset, i) => ({ offset: () => offset, color: TRODDEN, opacity: i === 0 || i === 3 ? 0 : 0.9 }));
    const ways = [{ path: road, half: 7 }, ...layout.streets];
    const doors = [
      ...buildings.filter(b => BUILDINGS[b.type].where === 'village' && distance(b.at, village) < 350).map(b => b.at),
      ...this.old.filter(o => o.what === 'house' && o.mesh.visible).map(o => o.at),
    ];
    for (const at of doors) {
      const { path, half, near } = ways.map(({ path, half }) => ({ path, half, near: closest(path, at) })).reduce((a, b) => (b.near.away < a.near.away ? b : a));
      if (near.away > 160) continue;
      // From the side of the street, or the edge of the square.
      const middle = along(path, near.at);
      const start = Math.max(half, distance(middle, village) < SQUARE ? SQUARE - 3 : 0) / near.away;
      if (start > 0.9) continue;
      const from = { x: middle.x + (at.x - middle.x) * start, z: middle.z + (at.z - middle.z) * start };
      const bend = near.away > 40 ? 0.08 : 0;
      lay(smoothPath([from, { x: (from.x + at.x) / 2 + (at.z - from.z) * bend, z: (from.z + at.z) / 2 - (at.x - from.x) * bend }, at]), trodden, 0);
    }
    this.fit();
  }

  /** Puts light under every lamp, and in front of the houses, where it falls out of their windows. */
  private lightUp(): void {
    const { terrain, close } = this;
    dispose(this.lights);
    this.lights = new THREE.Group();
    this.group.add(this.lights);
    const shown = this.old.filter(o => o.mesh.visible);
    const lamps = shown.filter(o => o.what === 'lamp');
    const front = (at: Point, turn: number, away: number): Point => ({ x: at.x + Math.sin(turn) * away, z: at.z + Math.cos(turn) * away });
    const pools = [
      ...lamps.map(({ at }) => ({ at, radius: 13 })),
      ...shown.filter(o => o.what === 'hut').map(o => ({ at: front(o.at, o.mesh.rotation.y, 4), radius: 12 })),
      ...shown.filter(o => o.what === 'house').map(o => ({ at: front(o.at, o.mesh.rotation.y, 14), radius: 13 })),
      ...this.resort.buildings.filter(b => BUILDINGS[b.type].where === 'village').map(b => ({ at: front(b.at, b.turn, BUILDINGS[b.type].radius * 0.62), radius: BUILDINGS[b.type].radius * 0.55 })),
    ];
    const matrix = new THREE.Matrix4();
    const many = (geometry: THREE.BufferGeometry, count: number, place: (i: number) => THREE.Matrix4) => {
      const mesh = new THREE.InstancedMesh(geometry, this.shine, Math.max(1, count));
      mesh.count = count;
      mesh.frustumCulled = false;
      mesh.renderOrder = 4;
      for (let i = 0; i < count; i++) mesh.setMatrixAt(i, place(i));
      this.lights.add(mesh);
    };
    many(pool(), pools.length, i => {
      const { at, radius } = pools[i];
      return matrix.compose(new THREE.Vector3(at.x, terrain.height(at.x, at.z) + (close ? 0.4 : 1.7), at.z).multiplyScalar(SCALE), tilt(terrain, at), new THREE.Vector3(1, 1, 1).multiplyScalar(radius * SCALE));
    });
    if (!close) many(cone(), lamps.length, i => matrix.makeScale(lamps[i].size, lamps[i].size, lamps[i].size).setPosition(lamps[i].mesh.position));
  }

  /** Cars go up on one side of the road and down on the other. */
  update(time: number, size: number, dark: number): void {
    this.glow.intensity = dark * 1.1 * (isClose(size) ? LAMPS.light : 1);
    this.shine.opacity = dark * 0.85 * (isClose(size) ? LAMPS.pool : 1);
    this.lights.visible = dark > 0.01;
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
