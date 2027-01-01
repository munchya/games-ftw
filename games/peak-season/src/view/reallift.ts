import * as THREE from 'three';
import { LIFTS, type LiftType } from '../data/lifts';
import { CROWD } from '../data/guests';
import type { LiftPlan } from '../sim/lift';
import { HOLD } from '../sim/boarding';
import { LiftLine } from '../sim/liftline';
import { distance, type Point, type Terrain } from '../sim/terrain';
import { near } from './grain';
import { TOW } from './liftparts';
import { bar, booth, cabin, chair, cover, door, doorPane, entrance, farCarrier, farStation, farTower, HINGE, panes, rack, station, tower, wheel } from './liftshapes';
import { type About, type Hall, hall, type Snow } from './liftway';
import { ABOVE } from './slopes';
import { makerSign, numberSign, SHEET } from './liftsigns';
import { pane, PAINT, sleek, stillSleek } from './sleek';
import { mark } from './solids';
import { bone, merged, SCALE, toy } from './world';

type Geometry = THREE.BufferGeometry;
type Vec3 = [number, number, number];

/** Built the first time somebody skis, and used by every lift of its kind. */
interface Parts {
  station: Geometry;
  stationGlass: Geometry;
  booth: Geometry;
  boothGlass: Geometry;
  tower: Geometry;
  wheel: Geometry;
  entrance: Geometry;
  carrier: Geometry;
  /** The same with fewer pieces, for far away. */
  farCarrier?: Geometry;
  farTower: Geometry;
  farStation: Geometry;
  bar?: Geometry;
  cover?: Geometry;
  rim?: Geometry;
  /** Both halves of a door, their glass, and the skis that stand on them. */
  doors?: Geometry[];
  doorPanes?: Geometry[];
  racks?: Geometry[];
  panes?: Geometry;
}
const made = new Map<LiftType, Parts>();
const partsOf = (type: LiftType): Parts => {
  let parts = made.get(type);
  if (parts) return parts;
  const [house, hut] = [station(type), booth(type)];
  const wind = type === 'fast' ? cover() : null;
  const halves = <T>(build: (s: number) => T): T[] => [-1, 1].map(build);
  made.set(type, (parts = {
    station: house.solid, stationGlass: house.glass, booth: hut.solid, boothGlass: hut.glass, tower: tower(type), wheel: wheel(type), entrance: entrance(type), farTower: farTower(type), farStation: farStation(type),
    ...(type === 'button' ? {} : { farCarrier: farCarrier(type) }),
    ...(type === 'button' ? { carrier: TOW } : type === 'gondola' ? { carrier: cabin(), doors: halves(door), doorPanes: halves(doorPane), racks: halves(rack), panes: panes() } : { carrier: chair(type), bar: bar(type), ...(wind ? { cover: wind.glass, rim: wind.rim } : {}) }),
  }));
  return parts;
};
/** Shapes that must not be thrown away with a single lift. */
export const realShapes = (): Geometry[] => [SHEET, ...[...made.values()].flatMap(parts => (Object.values(parts) as (Geometry | Geometry[] | undefined)[]).flat().filter(shape => shape !== undefined))];

const smooth = (v: number): number => {
  const f = Math.min(1, Math.max(0, v));
  return f * f * (3 - 2 * f);
};
export interface Seat {
  at: THREE.Vector3;
  turn: number;
  size: number;
  sits: boolean;
  sway: number;
  full: boolean;
  /** How far they have sat down, 0 to 1. Less than 1 is somebody getting on or off. */
  sit?: number;
  /** In a cabin, without skis on their feet. */
  inside?: boolean;
  /** Close to a station: the snow they stand on, in meters above the sea, and how it holds the skis of whoever sits. */
  floor?: number;
  rest?: { lift: number; pitch: number };
}

/** Units from the skier's eyes within which carriers, towers and stations have all their details. */
const DETAILED = { carrier: 0.9, tower: 1.1, station: 1.6 };

/** Where the skis of somebody who sits are, in meters: below the seat, ahead of it, and how far they reach from there back and ahead. And the top of the carpet above the snow. */
const SOLE = { below: 0.437, ahead: 0.425, reach: [-0.85, -0.4, 0, 0.5, 1.05] };
const CARPET = 0.05;
/** Meters from a station in which skis may touch the snow. */
const LOW = 60;

/** A lift in its real size, next to someone on skis. */
export class RealLift {
  readonly group = new THREE.Group();
  readonly line: LiftLine;
  private readonly perSide: number;
  private readonly carriers: THREE.InstancedMesh;
  private readonly bars: THREE.InstancedMesh | null = null;
  private readonly cover: THREE.InstancedMesh | null = null;
  private readonly rim: THREE.InstancedMesh | null = null;
  /** What slides open: the halves of the doors with their glass. Then the skis on them, which are only there on the way up. */
  private readonly doors: THREE.InstancedMesh[][] = [];
  private readonly racks: THREE.InstancedMesh[] = [];
  private readonly glass: THREE.InstancedMesh | null = null;
  private readonly wheels: THREE.Mesh[] = [];
  private readonly simple: THREE.InstancedMesh | null = null;
  /** Still things in two versions, and up to where the first one is shown. */
  private readonly on: THREE.Mesh;
  private hall: Hall | null = null;
  /** The person who looks after those who get on. */
  readonly helper = new THREE.Object3D();
  /** Whether the player is on the way in, so the gates in front of the carpet open. */
  enters = false;
  private open = 0;
  private last = 0;
  private snow: Snow = () => ABOVE.close;
  private readonly pairs: { fine: THREE.Mesh; plain: THREE.Mesh; reach: number }[] = [];

  constructor(private readonly terrain: Terrain, readonly plan: LiftPlan, private readonly id: number) {
    const { type, length } = plan;
    const line = (this.line = new LiftLine(terrain, plan));
    const { size } = line;
    const parts = partsOf(type);
    const up = new THREE.Vector3(0, 1, 0);
    const still = (shape: Geometry, x: number, y: number, z: number, turn: THREE.Quaternion, material: THREE.Material = stillSleek) => {
      const mesh = new THREE.Mesh(shape, material);
      mesh.position.set(x, y, z).multiplyScalar(SCALE);
      mesh.quaternion.copy(turn);
      mesh.castShadow = mesh.receiveShadow = material !== pane;
      this.group.add(mesh);
      return mesh;
    };
    /** Shows a simpler shape in its place from far away. */
    const pair = (fine: THREE.Mesh, shape: Geometry, reach: number) => {
      const plain = mark(new THREE.Mesh(shape, stillSleek), 'soft');
      plain.position.copy(fine.position);
      plain.quaternion.copy(fine.quaternion);
      plain.castShadow = plain.receiveShadow = true;
      this.group.add(plain);
      // It can be run into even while the simple one is shown.
      fine.userData.solid = true;
      this.pairs.push({ fine, plain, reach });
    };
    const facing = (turn: number) => new THREE.Quaternion().setFromAxisAngle(up, turn);
    /** Puts a sign on something that stands at a place, this far from its middle in meters and facing its front, or turned. */
    const hang = (sign: THREE.Mesh | null, on: THREE.Mesh, at: Vec3, turn: number) => {
      if (!sign) return;
      sign.position.set(...at).multiplyScalar(SCALE).applyQuaternion(on.quaternion).add(on.position);
      sign.quaternion.copy(on.quaternion).multiply(facing(turn));
      this.group.add(mark(sign, 'soft'));
    };
    line.towers.forEach((t, i) => {
      const mast = still(parts.tower, t.x, t.y, t.z, facing(line.angle));
      pair(mast, parts.farTower, DETAILED.tower);
      if (type === 'button') return;
      // To be read by whoever comes up, and by skiers below.
      hang(numberSign(i + 1), mast, [0, -1.35, -0.72], Math.PI);
      hang(numberSign(i + 1), mast, [0, -size.tower + 3.4, 0.56], 0);
    });
    let on: THREE.Mesh | null = null;
    for (const [end, turn] of [[plan.bottom, line.angle], [plan.top, line.angle + Math.PI]] as const) {
      const ground = terrain.height(end.x, end.z);
      const d = 5;
      const normal = new THREE.Vector3(terrain.height(end.x - d, end.z) - terrain.height(end.x + d, end.z), 2 * d, terrain.height(end.x, end.z - d) - terrain.height(end.x, end.z + d)).normalize();
      // It follows the hill, as its chairs do.
      const tilt = new THREE.Quaternion().setFromUnitVectors(up, normal).multiply(facing(turn));
      const house = still(parts.station, end.x, ground + size.high, end.z, tilt);
      pair(house, parts.farStation, DETAILED.station);
      still(parts.stationGlass, end.x, ground + size.high, end.z, tilt, pane);
      if (type === 'fast' || type === 'gondola') {
        hang(makerSign(type), house, [0, 2.38, -size.half - 1.45 - 0.2], Math.PI);
        hang(makerSign(type), house, [0, 2.38, 12.4 + 0.2], 0);
      } else if (type === 'chair') hang(makerSign(type), house, [0, 0.82, -1.9 - 0.2], Math.PI);
      const big = new THREE.Mesh(parts.wheel, sleek);
      big.position.set(end.x, ground + size.high, end.z).multiplyScalar(SCALE);
      big.quaternion.copy(tilt);
      big.userData.tilt = tilt;
      this.wheels.push(big);
      this.group.add(mark(big, 'soft'));
      const side = line.at(-size.half - 4.6, turn === line.angle ? 3 : length - 3);
      const floor = terrain.height(side.x, side.z) + 0.1;
      still(parts.booth, side.x, floor, side.z, facing(turn));
      still(parts.boothGlass, side.x, floor, side.z, facing(turn), pane);
      if (turn !== line.angle) continue;
      on = still(parts.entrance, end.x, ground, end.z, tilt, sleek);
      mark(on, 'soft');
    }
    this.on = on!;
    this.lay(this.snow);
    // The cable, in one piece all the way around.
    for (const down of [false, true]) {
      const steps = [...Array.from({ length: 13 }, (_, i) => (i / 12) * line.quarter), ...this.knots(), ...Array.from({ length: 13 }, (_, i) => length - line.quarter + (i / 12) * line.quarter)];
      const points = steps.map(s => line.spot(s, down)).map(({ x, y, z }): Vec3 => [x * SCALE, y * SCALE, z * SCALE]);
      const rope = new THREE.Mesh(merged(...points.slice(1).map((p, i) => bone(points[i], p, 0.00027, 0.00027, PAINT.cast, 6))), toy);
      this.group.add(mark(rope, 'soft'));
    }
    this.perSide = Math.max(1, Math.floor(length / size.gap));
    this.start = this.evenAt(line.load);
    const room = Math.min(16, this.spacing * size.slow + 2);
    const before = (back: number) => (this.start - this.evenAt(line.load - back)) / this.spacing;
    this.go = { from: before(room), to: before(Math.min(6.8, room - 4)) };
    const many = (shape: Geometry, material: THREE.Material = sleek): THREE.InstancedMesh => {
      const mesh = new THREE.InstancedMesh(shape, material, this.perSide * 2);
      mesh.frustumCulled = false;
      mesh.castShadow = material !== pane;
      mesh.receiveShadow = material === sleek;
      // Nobody is knocked over by the chair they just got off.
      this.group.add(mark(mesh, 'soft'));
      return mesh;
    };
    this.carriers = many(parts.carrier, type === 'button' ? toy : sleek);
    if (parts.farCarrier) this.simple = many(parts.farCarrier);
    if (parts.bar) this.bars = many(parts.bar);
    if (parts.rim) this.rim = many(parts.rim);
    this.doors = (parts.doors ?? []).map((half, i) => [many(half), many(parts.doorPanes![i], pane)]);
    this.racks = (parts.racks ?? []).map(skis => many(skis));
    if (parts.panes) this.glass = many(parts.panes, pane);
    if (parts.cover) this.cover = many(parts.cover, pane);
  }

  /** Puts the carpet and everything in front of it on top of the snow, which is not the same each day. */
  lay(now: Snow, about: About = { name: '', runs: [] }): void {
    // Snow is the same for a whole ride, and looking it up is slow where there are many slopes.
    const known = new Map<number, number>();
    const snow: Snow = p => {
      const key = Math.round(p.x * 4) * 1e6 + Math.round(p.z * 4);
      let deep = known.get(key);
      if (deep === undefined) known.set(key, (deep = now(p)));
      return deep;
    };
    const { terrain, line, plan: { type, bottom, top } } = this;
    // The carpet lies flat, so the deepest snow around it counts. Skis sink into powder, but a carpet does not.
    const most = (end: Point) => Math.max(0, ...[[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]].map(([x, z]) => snow({ x: end.x + x, z: end.z + z })));
    const [low, high] = [most(line.boarding), most(line.leaving)];
    this.snow = p => (distance(p, bottom) < distance(p, top) ? this.carpet(p, low, snow) : Math.max(snow(p), distance(p, line.leaving) < 6 ? high : 0));
    // Everybody uses the same track on a tow lift, so nobody sinks in there.
    const soft = this.snow;
    if (type === 'button') this.snow = p => Math.max(0.03, soft(p));
    this.on.position.y = (terrain.height(bottom.x, bottom.z) + low) * SCALE;
    this.hall?.group.removeFromParent();
    this.hall?.group.traverse(part => part instanceof THREE.Mesh && part.geometry !== SHEET && (part.geometry as Geometry).dispose());
    this.hall = hall(terrain, line, type, snow, about);
    this.group.add(this.hall.group);
    const at = line.at(line.size.half - 2.6, 3.1);
    this.helper.position.set(at.x, this.floor(at), at.z).multiplyScalar(SCALE);
    this.helper.rotation.y = line.angle - Math.PI / 2 - 0.5;
    this.helper.scale.setScalar(SCALE * 1.18);
    this.helper.updateMatrix();
  }
  /** Meters above the ground on the carpet, and on the snow around it. */
  private carpet(p: Point, low: number, snow: Snow): number {
    const { line } = this;
    const [{ right, up }, middle] = [line.where(p), line.where(line.boarding).right];
    const off = Math.max(Math.abs(right - middle) - 1.5, -3.2 - up, up - 4.4, 0);
    const near = smooth(1 - off / 1.2);
    return near > 0 ? snow(p) + (low + CARPET - snow(p)) * near : snow(p);
  }
  /** Where somebody here stands, in meters above the sea. */
  floor(p: Point): number {
    return this.terrain.height(p.x, p.z) + this.snow(p);
  }
  /** Skis of somebody on a seat slide over the snow as long as it is right below them: they follow the hill, and the knees give way. */
  private rest(at: THREE.Vector3, turn: number): { lift: number; pitch: number } {
    const [x, y, z] = [at.x / SCALE, at.y / SCALE - SOLE.below, at.z / SCALE];
    const under = SOLE.reach.map(d => this.floor({ x: x + Math.sin(turn) * (SOLE.ahead + d), z: z + Math.cos(turn) * (SOLE.ahead + d) }));
    const [back, ahead] = [SOLE.reach[0], SOLE.reach[4]];
    const steep = (under[4] - under[0]) / (ahead - back);
    const near = smooth(1.25 - (y - under[2]) / 0.8);
    const tip = steep * near;
    const lift = Math.max(0, ...under.map((h, i) => h + 0.05 - y - tip * SOLE.reach[i]));
    return { lift: lift / 1.18, pitch: Math.atan(tip) };
  }

  /** Meters on the cable at which it has to be drawn exactly. */
  private knots(): number[] {
    const { line, plan: { length } } = this;
    const spots: number[] = [];
    for (let s = line.quarter + 1; s < length - line.quarter; s += s < 50 || s > length - 50 ? 3 : 12) spots.push(s);
    return spots;
  }

  get spacing(): number {
    return this.plan.length / this.perSide;
  }
  private phase(time: number): number {
    return (time * LIFTS[this.plan.type].speed * CROWD.timeScale) % this.spacing;
  }
  /** Meters, at an even pace, to the place of the next chair that somebody can get on. Less than 0 is still on its way around the wheel. */
  next(time: number): number {
    const { line, spacing } = this;
    let at = this.phase(time);
    while (line.pass(at) > line.load - 1.5) at -= spacing;
    return at;
  }
  /** The other way around from `pass`: meters at an even pace until a chair is this far on the cable. */
  private evenAt(cable: number): number {
    const { line } = this;
    if (cable <= 0) return cable / line.size.slow;
    let [low, high] = [0, this.plan.length];
    for (let i = 0; i < 40; i++) line.pass((low + high) / 2) < cable ? (low = (low + high) / 2) : (high = (low + high) / 2);
    return low;
  }
  /** When people go onto the carpet, in chairs before theirs comes: after the last one has left, and before their own is around the wheel. */
  readonly go: { from: number; to: number };
  /** Where a chair is at an even pace when people get on. */
  private readonly start: number;
  /** The chairs that are about to come and those that have just left: where they are at an even pace, how many chairs it takes until each is where people get on, and a number that stays with it. */
  coming(time: number, before: number, after: number): { even: number; chairs: number; id: number }[] {
    const { spacing, start } = this;
    const gone = time * LIFTS[this.plan.type].speed * CROWD.timeScale;
    const phase = gone % spacing;
    const first = Math.round(gone / spacing - phase / spacing);
    const top = Math.floor((start - phase) / spacing) + 1;
    return Array.from({ length: before + after + 1 }, (_, i) => top + after - 1 - i).map(k => ({ even: k * spacing + phase, chairs: (start - k * spacing - phase) / spacing, id: k - first }));
  }
  /** The chair for somebody who skis here: the first one that is still far enough away to wait for them. */
  pick(time: number): number {
    let even = this.next(time);
    while (this.place(even).toLoad < HOLD[this.plan.type].back + 1) even -= this.spacing;
    return even;
  }
  /** Where a chair that is `even` meters up at an even pace really is, and how far it is from there to where people get on and off. */
  place(even: number): { done: number; toLoad: number; toEnd: number } {
    const done = this.line.pass(even);
    return { done, toLoad: this.line.load - done, toEnd: this.line.unload - done };
  }

  seat(even: number, down: boolean, time: number, taken: Map<string, number>, sway: (chair: number, side: number) => number): Seat {
    const { line, spacing } = this;
    const { type } = this.plan;
    const { size } = line;
    const phase = this.phase(time);
    const chair = Math.round((even - phase) / spacing);
    const done = line.pass(chair * spacing + phase);
    const key = `${this.id}|${chair}|${down}`;
    const before = taken.get(key) ?? 0;
    taken.set(key, before + 1);
    const full = before >= size.seats;
    const place = before % size.seats;
    const on = line.spot(done, down);
    const cabin = type === 'gondola';
    // Seats fill from the right, where the player comes first and nobody hides them, and benches of a cabin from the middle, one after the other.
    const row = cabin ? 3 : size.seats;
    const k = cabin ? place % 3 : place;
    const aside = (cabin ? Math.ceil(k / 2) * (k % 2 ? -1 : 1) : k - (row - 1) / 2) * size.wide;
    const turn = on.turn;
    const spot = (x: number, y: number, z: number, lean = 0) => {
      const [x2, y2] = [x * Math.cos(lean) - y * Math.sin(lean), x * Math.sin(lean) + y * Math.cos(lean)];
      return new THREE.Vector3(on.x + Math.cos(turn) * x2 + Math.sin(turn) * z, on.y + y2, on.z - Math.sin(turn) * x2 + Math.cos(turn) * z).multiplyScalar(SCALE);
    };
    const lean = sway(chair, down ? 1 : 0) * on.free;
    const back = cabin && place >= 3;
    const seat: Seat = type === 'button'
      ? { at: spot(0, 0, 0.1), turn, size: 1, sits: false, sway: 0, full }
      : { at: cabin ? spot(aside, -size.drop + 0.48, back ? 0.74 : -0.74, lean) : spot(aside, -size.drop, -0.02, lean), turn: turn + (back ? Math.PI : 0), size: 1, sits: true, sway: back ? -lean : lean, full, sit: 1, inside: cabin };
    if (type !== 'button' && !cabin && Math.min(done, this.plan.length - done) < LOW) seat.rest = this.rest(seat.at, turn);
    if (down || (done > line.load + 4 && done < line.unload - 4)) return type === 'button' ? { ...seat, floor: this.floor({ x: seat.at.x / SCALE, z: seat.at.z / SCALE }) } : seat;
    // Getting on and off: they stand in the snow until their chair is there, move along with it while they sit down, and glide on at the top.
    const long = cabin ? 2.6 : 1.5;
    const sit = Math.min(smooth((done - line.load) / long), smooth((line.unload - done) / long));
    const up = done < line.unload - 5 ? line.where(line.boarding).up + Math.max(0, done - line.load) : line.where(line.leaving).up + done - line.unload;
    const snow = line.at(type === 'button' ? size.half : cabin ? size.half + 1.5 + Math.floor(place / 3) * 0.8 : size.half - aside, up);
    const foot = new THREE.Vector3(snow.x * SCALE, seat.at.y, snow.z * SCALE);
    const at = seat.at.clone().lerp(foot, 1 - sit ** 1.5);
    if (seat.rest) seat.rest = this.rest(at, line.angle);
    return { ...seat, floor: this.floor(snow), at, turn: line.angle + (back ? Math.PI * sit : 0), sway: seat.sway * sit, sit: seat.sits ? sit : 0, sits: sit > 0 && seat.sits };
  }

  update(time: number, sway: (chair: number, side: number) => number): void {
    const { line, perSide, spacing, terrain, plan: { type, length } } = this;
    const eye = new THREE.Vector3(near.value.x, near.value.y, near.value.z);
    for (const { fine, plain, reach } of this.pairs) {
      fine.visible = near.value.w === 0 || fine.position.distanceTo(eye) < reach;
      plain.visible = !fine.visible;
    }
    const phase = this.phase(time);
    // The gates in front of the carpet let the next ones through as soon as a chair has left.
    const coming = this.coming(time, 2, 0).some(({ chairs }) => chairs < this.go.from + 0.03 && chairs > this.go.to);
    const goal = this.enters || coming ? 1 : 0;
    const now = performance.now() / 1000;
    this.open += (goal - this.open) * (1 - Math.exp(-Math.min(0.1, now - this.last) * 7));
    this.last = now;
    this.hall?.show(this.open);
    const turned = -(time * LIFTS[type].speed * CROWD.timeScale * line.size.slow) / line.size.half;
    for (const big of this.wheels) big.quaternion.copy(big.userData.tilt as THREE.Quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turned));
    const [matrix, extra, euler, turn, one] = [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Euler(0, 0, 0, 'YXZ'), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)];
    // Those close by come first in the detailed meshes, the others in the simple one.
    let [i, others] = [0, 0];
    for (let n = 0; n < perSide * 2; n++) {
      const down = n >= perSide;
      const k = n % perSide;
      const done = line.pass(k * spacing + phase);
      const on = line.spot(done, down);
      const at = new THREE.Vector3(on.x, on.y, on.z).multiplyScalar(SCALE);
      one.set(1, 1, 1);
      // The plate of a tow lift hangs down to the hips of people on its way up, and is pulled up on its way back.
      if (type === 'button') one.y = down ? 0.9 : Math.max(0.2, (on.y - terrain.height(on.x, on.z) - 1.05) / 10);
      matrix.compose(at, turn.setFromEuler(euler.set(0, on.turn, type === 'button' ? 0 : sway(k, down ? 1 : 0) * on.free)), one);
      if (this.simple && near.value.w > 0 && at.distanceTo(eye) > DETAILED.carrier) {
        this.simple.setMatrixAt(others++, matrix);
        continue;
      }
      this.carriers.setMatrixAt(i, matrix);
      const [fromStart, toEnd] = [done - line.load, line.unload - done];
      if (this.bars) {
        // Everybody closes the bar after a few meters, and opens it before the top.
        const open = down ? 1 : 1 - smooth((fromStart - 5) / 9) * smooth((toEnd - 12) / 12);
        const lift = (angle: number) => extra.makeTranslation(HINGE[0] * SCALE, HINGE[1] * SCALE, HINGE[2] * SCALE).multiply(new THREE.Matrix4().makeRotationX(angle)).premultiply(matrix);
        this.bars.setMatrixAt(i, lift(-open * 1.75));
        // The cover of an empty chair stays down and keeps the seats dry. People have it up, for the view.
        const shut = down ? smooth((fromStart - 8) / 9) * smooth((toEnd - 10) / 12) : 0;
        for (const mesh of [this.cover, this.rim]) mesh?.setMatrixAt(i, lift((shut - 1) * 2.6));
      }
      if (this.doors.length > 0) {
        // Doors are open while the cabin passes the place to get on or off.
        const far = Math.min(Math.abs(done - line.quarter - 1.5), Math.abs(length - done - line.quarter - 1.5));
        const wide = 1 - smooth((far - 4.5) / 2.5);
        this.doors.forEach((half, side) => {
          extra.makeTranslation(0, 0, (side ? 1 : -1) * wide * 0.46 * SCALE).premultiply(matrix);
          for (const mesh of half) mesh.setMatrixAt(i, extra);
          this.racks[side].setMatrixAt(i, down || fromStart < 1 || toEnd < 1 ? extra.makeScale(0, 0, 0) : extra);
        });
        this.glass!.setMatrixAt(i, matrix);
      }
      i++;
    }
    for (const mesh of [this.carriers, this.bars, this.cover, this.rim, this.glass, ...this.doors.flat(), ...this.racks]) if (mesh) {
      mesh.count = i;
      mesh.instanceMatrix.needsUpdate = true;
    }
    if (this.simple) {
      this.simple.count = others;
      this.simple.instanceMatrix.needsUpdate = true;
    }
  }
}
