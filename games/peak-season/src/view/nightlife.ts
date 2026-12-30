import * as THREE from 'three';
import { GUESTS } from '../data/guests';
import type { Night } from '../sim/night';
import { ICE, type Meeting, meetings, type Outing, planNight, poseAt } from '../sim/nightlife';
import type { Resort } from '../sim/resort';
import type { Point, Terrain } from '../sim/terrain';
import { gather, isClose, LAMPS, REAL, type Spot, spotsOf } from './closeup';
import { burning, fire } from './air';
import { LOW, MEETING, nearby } from './houses';
import { People } from './people';
import type { VillageView } from './village';
import { snowbank } from './snowbank';
import { dispose, SCALE, toy } from './world';
import { mark } from './solids';

const MOST = 110;
/** A round patch of light on the snow. */
export function pool(): THREE.BufferGeometry {
  const around = 24;
  const geometry = new THREE.BufferGeometry();
  const [position, color, index]: number[][] = [[0, 0, 0], [1, 0.68, 0.32, 0.6], []];
  for (let i = 0; i < around; i++) {
    const a = (i / around) * Math.PI * 2;
    position.push(Math.sin(a), 0, Math.cos(a));
    color.push(1, 0.6, 0.25, 0);
    index.push(0, i + 1, ((i + 1) % around) + 1);
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 4));
  geometry.setIndex(index);
  return geometry;
}

/** Lies on the slope of the ground. */
export function tilt(terrain: Terrain, { x, z }: Point): THREE.Quaternion {
  const normal = new THREE.Vector3(terrain.height(x - 6, z) - terrain.height(x + 6, z), 12, terrain.height(x, z - 6) - terrain.height(x, z + 6)).normalize();
  return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
}

/** The ice is level, so it lies as high as its highest corner. */
export const iceHeight = (terrain: Terrain, { at }: Meeting): number => Math.max(...[-1, 0, 1].flatMap(i => [-1, 0, 1].map(k => terrain.height(at.x + i * 14, at.z + k * 14)))) + 0.6;

/** The fence and the lights of the ice are this much lower for someone on skis. */
export const ICE_LOW = LOW;

/** The ice with everything around it. */
export const rinkFor = (close: boolean): THREE.BufferGeometry => {
  const build = () => MEETING.rink(ICE.x * SCALE, ICE.z * SCALE);
  return close ? nearby(build) : build();
};

/** The stalls of a market. */
export const stallsOf = ({ at, turn }: Meeting): Point[] => [-8.5, 8.5].map(x => ({ x: at.x + Math.cos(turn) * x - Math.sin(turn) * 9, z: at.z - Math.sin(turn) * x - Math.cos(turn) * 9 }));

/** How large flames are: small by day, and never still. */
export function flicker(time: number, i: number, dark: number): { across: number; tall: number; turn: number } {
  const beat = time * 9 + i * 2;
  return { across: 1.1 + Math.sin(beat) * 0.1, tall: Math.max(0.55, dark) * (1.2 + Math.sin(beat * 1.7) * 0.22), turn: beat * 0.15 };
}
export const glowing = (): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide });

/** The village at night: people come out, have dinner, meet at the fire and the market, skate, and go home. */
export class NightlifeView {
  readonly group = new THREE.Group();
  private readonly people = new People(MOST);
  private readonly glow = glowing();
  private readonly fireLight = new THREE.PointLight(0xff9a45, 0, 2.6);
  private things = new THREE.Group();
  private flames: THREE.Mesh[] = [];
  places: Meeting[] = [];
  private shown = '';
  private homes: Point[] = [];
  private outings: Outing[] | null = null;
  private close = false;
  /** Where people have to come closer, for someone on skis. */
  gathered: Spot[] = [];
  /** How many people are out now, by day null. */
  out: { all: number; at: Map<Meeting, number> } | null = null;

  constructor(private readonly resort: Resort) {
    this.group.add(mark(this.people.group, 'moving'), this.things, this.fireLight);
  }

  /** Fires, tables and the ice stand where there is room, and move when something is built there. */
  sync(village: VillageView): void {
    this.homes = village.homes;
    const places = meetings(this.resort, village.standing);
    const key = JSON.stringify(places.map(({ what, at, turn, tables }) => [what, at, turn, tables]));
    if (key === this.shown) return;
    this.shown = key;
    this.places = places;
    this.outings = null;
    this.build();
  }

  /** For someone on skis everything has its real size. */
  closeUp(on: boolean): void {
    if (on === this.close) return;
    this.close = on;
    this.build();
  }

  private build(): void {
    const { places, close } = this;
    const real = close ? REAL.thing : 1;
    this.gathered = close ? places.flatMap(spotsOf) : [];
    dispose(this.things);
    this.things = new THREE.Group();
    this.group.add(this.things);
    this.flames = [];
    const { terrain } = this.resort;
    const stand = (geometry: THREE.BufferGeometry, { x, z }: Point, turn = 0, height = terrain.height(x, z), material: THREE.Material = toy): THREE.Mesh => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.scale.setScalar(real);
      mesh.position.set(x * SCALE, height * SCALE, z * SCALE);
      mesh.rotation.y = turn;
      mesh.castShadow = mesh.receiveShadow = material === toy;
      this.things.add(mesh);
      return mesh;
    };
    const light = (at: Point, radius: number) => {
      const mesh = stand(pool(), at, 0, terrain.height(at.x, at.z) + (close ? 0.4 : 1.6), this.glow);
      mesh.quaternion.copy(tilt(terrain, at));
      mesh.scale.setScalar(radius * SCALE);
      mesh.renderOrder = 4;
    };
    for (const place of places) {
      const { what, at, turn, tables, seats } = place;
      if (what === 'fire') {
        stand(MEETING.bonfire(), at);
        this.flames.push(stand(MEETING.flame(), at, 0, undefined, fire));
        // The square has light of its own.
        if (place.building !== undefined) light(at, 24);
      }
      if (what === 'rink') {
        stand(rinkFor(close), at, turn, iceHeight(terrain, place)).scale.set(1, close ? ICE_LOW : 1, 1);
        stand(snowbank(terrain, place, iceHeight(terrain, place)), { x: 0, z: 0 }, 0, 0);
      }
      if (what === 'market') {
        stallsOf(place).forEach((p, i) => stand(MEETING.stall(i * 2), gather(p, this.gathered), turn).scale.setScalar(1.25 * real));
        light(at, 24);
      }
      for (const table of tables) {
        stand(MEETING.table(), gather(table, this.gathered)).scale.setScalar((what === 'market' ? 1.2 : 1) * real);
        if (what === 'dinner') light(table, 12);
      }
      for (const seat of seats) if (seat.sits) stand(MEETING.stool(), gather(seat, this.gathered)).scale.y = close ? REAL.stool : 1;
    }
    const [first] = places;
    if (first?.what === 'fire') this.fireLight.position.set(first.at.x * SCALE, (terrain.height(first.at.x, first.at.z) + 12) * SCALE, first.at.z * SCALE);
  }

  /** Where no trees should stand. */
  get spots(): Point[] {
    return this.places.map(p => p.at);
  }

  update(night: Night, time: number, size: number, dark: number): void {
    const near_ = isClose(size);
    burning.value = time;
    this.glow.opacity = dark * (near_ ? LAMPS.pool : 1);
    this.fireLight.intensity = this.places[0]?.what === 'fire' ? dark * (near_ ? LAMPS.fire : 1) * (0.5 + Math.sin(time * 11) * 0.08 + Math.sin(time * 17.3) * 0.06) : 0;
    this.flames.forEach((mesh, i) => {
      const { across, tall, turn } = flicker(time, i, dark);
      mesh.scale.set(across, tall, across).multiplyScalar(isClose(size) ? REAL.thing : 1);
      mesh.rotation.y = turn;
    });
    const { hour } = night;
    this.people.begin();
    if (hour === null) {
      this.outings = this.out = null;
      this.people.end();
      return;
    }
    const { resort } = this;
    this.outings ??= planNight(resort, this.places, resort.sleepers, this.homes);
    this.out = { all: 0, at: new Map() };
    for (const outing of this.outings) {
      const pose = poseAt(outing, hour);
      if (!pose) continue;
      const { meeting } = pose;
      this.out.all++;
      if (meeting) this.out.at.set(meeting, (this.out.at.get(meeting) ?? 0) + 1);
      if (!pose.inside) this.people.add(resort.terrain, gather(pose, this.gathered), { ...outing, color: outing.kind && GUESTS[outing.kind].color }, time, size);
    }
    this.people.end();
  }

  /** Puts out what only this session uses. */
  end(): void {
    dispose(this.things);
    this.people.dispose();
  }
}
