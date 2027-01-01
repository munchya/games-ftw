import * as THREE from 'three';
import { ICE, iceHeight, type Meeting } from '../sim/nightlife';
import type { Resort } from '../sim/resort';
import { distance, type Point } from '../sim/terrain';
import { carAt, groundOf, NEWCOMERS, roomOf, Townlife } from '../sim/townlife';
import type { Hovered } from '../ui/peek';
import { CALM, gather, isClose, LAMPS, REAL, type Spot, spotsOf } from './closeup';
import { near as eye } from './grain';
import { car, lamp, MEETING, PROPS } from './houses';
import { cone, glowing, ICE_LOW, rinkFor, type NightlifeView, pool, stallsOf, tilt } from './nightlife';
import { People } from './people';
import type { VillageView } from './village';
import { snowbank } from './snowbank';
import { dispose, SCALE, toy } from './world';
import { mark } from './solids';

/** Units from which nobody of real size can be seen any more. */
const SEEN = 7;
const CAR_COLORS = [0xd8392b, 0x2f7de1, 0xf4f4f4, 0x30343f, 0xe2a72e, 0x7a8b99];
const NAMED: readonly Meeting['what'][] = ['rink', 'stand', 'market', 'snowman', 'tag'];

/** Locals in every part of the village, the places where they meet, street lamps and cars. */
export class TownlifeView {
  readonly group = new THREE.Group();
  private readonly life: Townlife | null;
  private readonly people: People;
  private readonly cars: THREE.InstancedMesh;
  private readonly glow = glowing();
  private things = new THREE.Group();
  private shown = '';
  private close = false;
  private lamps: Point[] = [];
  private gathered: Spot[] = [];
  private time: number | null = null;
  /** Where locals are now. */
  private out: Point[] = [];

  constructor(
    private readonly resort: Resort,
    private readonly nightlife: NightlifeView,
    cottages: Point[],
  ) {
    const { land, terrain, village } = resort;
    this.life = land && new Townlife(land, terrain, village, cottages, resort.layout);
    this.people = new People(Math.max(1, (this.life?.locals.length ?? 0) + NEWCOMERS));
    this.cars = new THREE.InstancedMesh(car(), toy, Math.max(1, this.life?.cars.length ?? 0));
    this.cars.frustumCulled = false;
    for (let i = 0; i < this.cars.count; i++) this.cars.setColorAt(i, new THREE.Color(CAR_COLORS[i % CAR_COLORS.length]));
    this.cars.visible = this.life !== null;
    this.group.add(mark(this.people.group, 'moving'), mark(this.cars, 'moving'), this.things);
  }

  /** Places make room for what the player builds. */
  sync(village: VillageView): void {
    const { life, resort } = this;
    if (!life) return;
    life.sync(resort, this.nightlife.places, village.standing);
    this.lamps = life.lampsFor(resort);
    const key = JSON.stringify([life.open.map(m => m.at), this.lamps.length]);
    if (key === this.shown) return;
    this.shown = key;
    this.build(life);
  }

  /** For someone on skis everything has its real size. */
  closeUp(on: boolean): void {
    if (on === this.close) return;
    this.close = on;
    if (this.life) this.build(this.life);
  }

  private build(life: Townlife): void {
    const { resort, lamps, close } = this;
    const real = close ? REAL.thing : 1;
    this.gathered = close ? life.open.flatMap(spotsOf) : [];
    dispose(this.things);
    this.things = new THREE.Group();
    this.group.add(this.things);
    const { terrain } = resort;
    const up = new THREE.Vector3(0, 1, 0);
    const many = (geometry: THREE.BufferGeometry, list: { at: Point; turn?: number; height?: number }[], size = 1, material: THREE.Material = toy, tall = real): THREE.InstancedMesh => {
      const across = tall === real ? real : 1;
      const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, list.length));
      mesh.count = list.length;
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = material === toy;
      const matrix = new THREE.Matrix4();
      list.forEach(({ at, turn = 0, height = terrain.height(at.x, at.z) }, i) =>
        mesh.setMatrixAt(i, matrix.compose(new THREE.Vector3(at.x, height, at.z).multiplyScalar(SCALE), new THREE.Quaternion().setFromAxisAngle(up, turn), new THREE.Vector3(size * across, size * tall, size * across))),
      );
      this.things.add(mesh);
      return mesh;
    };
    const all = (what: Meeting['what']) => life.open.filter(m => m.what === what);
    const [markets, rinks, tables] = [[...all('market'), ...all('stand')], all('rink'), all('table')];
    const stalls = markets.flatMap(m => stallsOf(m).map(at => ({ at: gather(at, this.gathered), turn: m.turn })));
    for (const style of [0, 1, 2]) many(MEETING.stall(style), stalls.filter((_, i) => i % 3 === style), 1.25);
    many(rinkFor(close), rinks.map(m => ({ ...m, height: iceHeight(terrain, m) })), 1, toy, close ? ICE_LOW : 1);
    for (const rink of rinks) {
      const bank = new THREE.Mesh(snowbank(terrain, rink, iceHeight(terrain, rink)), toy);
      bank.castShadow = bank.receiveShadow = true;
      this.things.add(bank);
    }
    many(MEETING.table(), [...tables, ...markets].flatMap(m => m.tables.map(at => ({ at: gather(at, this.gathered) }))));
    many(MEETING.stool(), tables.flatMap(m => m.seats.map(at => ({ at: gather(at, this.gathered) }))), 1, toy, close ? REAL.stool : 1);
    many(PROPS.snowman(), all('snowman'), 1.2);
    many(lamp(), lamps.map(at => ({ at })), 1.1);

    const lights = [...lamps.map(at => ({ at, radius: 17 })), ...markets.map(({ at }) => ({ at, radius: 18 })), ...tables.map(({ at }) => ({ at, radius: 11 }))];
    const pools = many(pool(), lights, 1, this.glow);
    const matrix = new THREE.Matrix4();
    lights.forEach(({ at, radius }, i) =>
      pools.setMatrixAt(i, matrix.compose(new THREE.Vector3(at.x, terrain.height(at.x, at.z) + (close ? 0.4 : 1.6), at.z).multiplyScalar(SCALE), tilt(terrain, at), new THREE.Vector3(1, 1, 1).multiplyScalar(radius * SCALE))),
    );
    pools.renderOrder = 4;
    if (!close) many(cone(), lamps.map(at => ({ at })), 1.1, this.glow).renderOrder = 4;
  }

  /** Where no trees should stand. */
  get spots(): Point[] {
    return this.life?.open.flatMap(m => groundOf(m).map(g => g.at)) ?? [];
  }

  /** The same with the room each needs next to someone on skis. Only the ice keeps its size. */
  get rooms(): { at: Point; room: number }[] {
    return (this.life?.open ?? []).flatMap(m => groundOf(m).map(({ at, room }) => ({ at, room: room * (m.what === 'rink' ? 1.3 : 0.6) })));
  }

  /** Locals who are out. */
  get outside(): number {
    return this.out.length;
  }
  /** Locals who are out close to a spot. */
  near(p: Point, reach: number): number {
    return this.out.reduce((sum, o) => sum + (distance(o, p) < reach ? 1 : 0), 0);
  }

  /** The place where people meet at a spot. */
  placeAt(p: Point): Hovered | null {
    const { places, out } = this.nightlife;
    const place = [...places, ...(this.life?.open ?? [])].find(m => NAMED.includes(m.what) && groundOf(m).some(g => distance(g.at, p) < g.room * 0.8));
    return place ? { at: place.at, radius: (place.what === 'rink' ? Math.hypot(ICE.x, ICE.z) : roomOf(place)) + 1, what: 'meeting', kind: place.what, here: (out?.at.get(place) ?? 0) + (this.life?.at(place) ?? 0) } : null;
  }

  /** `square` is whether locals may use the places around the village square. */
  update(time: number, size: number, dark: number, square: boolean): void {
    const { life, people, cars } = this;
    if (!life) return;
    const { terrain } = this.resort;
    // Next to someone on skis everything has its real size, so nobody may be as fast as on the map.
    life.step(Math.min(1, Math.max(0, time - (this.time ?? time))) * (isClose(size) ? CALM : 1), square);
    this.time = time;
    this.out = [];
    people.begin();
    const gathered = this.close ? [...this.gathered, ...this.nightlife.gathered] : [];
    for (const local of life.locals) {
      const pose = life.poseOf(local);
      if (!pose) continue;
      this.out.push(pose);
      // Farther away someone of real size is less than a dot.
      if (this.close && Math.hypot(pose.x * SCALE - eye.value.x, pose.z * SCALE - eye.value.z) > SEEN) continue;
      people.add(terrain, gather(pose, gathered), local, time, size);
    }
    people.end();

    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const s = isClose(size) ? REAL.car : Math.min(1.6, size);
    const above = isClose(size) ? 0.25 : 1.4;
    life.cars.forEach((c, i) => {
      const at = carAt(c);
      if (!at) matrix.makeScale(0, 0, 0);
      else matrix.compose(new THREE.Vector3(at.x, terrain.height(at.x, at.z) + above, at.z).multiplyScalar(SCALE), turn.setFromAxisAngle(up, at.face), new THREE.Vector3(s, s, s));
      cars.setMatrixAt(i, matrix);
    });
    cars.instanceMatrix.needsUpdate = true;

    this.glow.opacity = dark * 0.8 * (isClose(size) ? LAMPS.pool : 1);
    this.glow.visible = dark > 0.01;
  }

  /** Puts out what only this session uses. */
  end(): void {
    dispose(this.things);
    this.people.dispose();
    this.cars.geometry.dispose();
    this.cars.dispose();
  }
}
