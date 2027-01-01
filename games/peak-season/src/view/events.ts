import * as THREE from 'three';
import type { EventKind } from '../data/events';
import { raceKind, raceSlope } from '../sim/events';
import { type Course, courseOn, frame, type InTheWay } from '../sim/race';
import { climb, unbuilt } from '../sim/nightlife';
import type { Resort } from '../sim/resort';
import { distance, type Point } from '../sim/terrain';
import { LAMPS, gather, REAL, type Spot } from './closeup';
import { CourseView } from './course';
import { Helicopter } from './machines';
import { People } from './people';
import { Crowd, FIGURES } from './figures';
import { box, dispose, GLASS, merged, SCALE, toy } from './world';
import { mark } from './solids';

const CROWD = 90;
const RACERS = 4;
const BURSTS = 7;
const SPARKS = 70;

const stage = (): THREE.BufferGeometry =>
  merged(
    box(0.3, 0.03, 0.16, 0, 0.015, 0, 0x3a3230), box(0.3, 0.17, 0.01, 0, 0.115, -0.075, 0x2b2350),
    ...[-0.145, 0.145].flatMap(x => [-0.07, 0.07].map(z => box(0.01, 0.22, 0.01, x, 0.11, z, 0x8b93a5))), box(0.33, 0.012, 0.18, 0, 0.222, 0, 0xb026c9), box(0.33, 0.01, 0.18, 0, 0.231, 0, 0xffffff),
    ...[-0.1, -0.05, 0, 0.05, 0.1].map(x => box(0.016, 0.016, 0.016, x, 0.208, 0.07, GLASS)),
    ...[-0.125, 0.125].map(x => box(0.04, 0.08, 0.035, x, 0.07, 0.05, 0x1a1f2e)),
    box(0.05, 0.025, 0.03, 0.02, 0.043, -0.04, 0xe0402f), box(0.02, 0.05, 0.02, 0.02, 0.055, -0.04, 0xf4f6fa),
  );
const van = (): THREE.BufferGeometry =>
  merged(box(0.07, 0.07, 0.16, 0, 0.05, 0, 0xf4f6fa), box(0.071, 0.02, 0.161, 0, 0.045, 0, 0x2f7de1), box(0.06, 0.03, 0.03, 0, 0.065, 0.07, 0x26324f), ...[-0.05, 0.05].map(z => box(0.075, 0.025, 0.028, 0, 0.0125, z, 0x1a1f2e)), box(0.008, 0.08, 0.008, 0, 0.12, -0.04, 0x8b93a5), box(0.05, 0.05, 0.006, 0, 0.17, -0.04, 0xdfe5ee));

const BIBS = [0xe0402f, 0x2f7de1, 0xf2c200, 0x35a853].map(c => new THREE.Color(c));

/** The concert with its fireworks, the ski race and the TV visit. */
export class EventView {
  readonly group = new THREE.Group();
  private things = new THREE.Group();
  private shown = '';
  private readonly people = new People(CROWD);
  private fans: (Point & { face: number })[] = [];
  private race: { slope: number; course: Course; view: CourseView } | null = null;
  /** The slope the player skis on, and whether it is theirs alone for a race of their own. */
  skier: { slope: number; racing: boolean } | null = null;
  private readonly racers = new Crowd(FIGURES.ski, RACERS);
  private readonly copter = new Helicopter(0x2f7de1, toy);
  private readonly sparks: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private readonly light = new THREE.PointLight(0xd05cff, 0, 4);

  constructor(
    private readonly resort: Resort,
    private readonly taken: () => { at: Point; room: number }[],
    private readonly towers: () => InTheWay[],
  ) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BURSTS * SPARKS * 3), 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(BURSTS * SPARKS * 3), 3));
    this.sparks = new THREE.Points(geometry, new THREE.PointsMaterial({ size: 0.09, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    this.sparks.frustumCulled = this.sparks.visible = false;
    this.sparks.renderOrder = 7;
    this.group.add(this.things, ...[this.people.group, ...this.racers.meshes, this.copter.group].map(m => mark(m, 'moving')), this.sparks, this.light);
  }

  /** Free, flat ground close to the square. */
  private site(room: number): Point | null {
    const { village, terrain, land } = this.resort;
    const clear = unbuilt(this.resort);
    const taken = this.taken();
    for (const flat of [6, 11]) {
      for (let away = 40; away < 330; away += 12) {
        for (let k = 0; k < 24; k++) {
          const p = { x: village.x + Math.sin((k / 12) * Math.PI) * away, z: village.z + Math.cos((k / 12) * Math.PI) * away };
          if (!terrain.inside(p, 50) || climb(terrain, p, room) > flat || !clear(p, room) || taken.some(t => distance(t.at, p) < room + t.room)) continue;
          if (land && (land.houseNear(p, room) || land.at(p) === 'water' || land.roadNear(p, room))) continue;
          return p;
        }
      }
    }
    return null;
  }

  private stand(geometry: THREE.BufferGeometry, { x, z }: Point, turn = 0, size = 1): void {
    const mesh = new THREE.Mesh(geometry, toy);
    mesh.position.set(x * SCALE, this.resort.terrain.height(x, z) * SCALE, z * SCALE);
    mesh.rotation.y = turn;
    mesh.scale.setScalar(this.skier ? size * REAL.thing : size);
    mesh.castShadow = true;
    this.things.add(mesh);
  }

  /** Where no trees should stand. */
  spots: Point[] = [];

  /** Builds what the event needs; true if something changed. */
  sync(): boolean {
    const { resort } = this;
    const { events, business } = resort;
    const party = events.fireworks === business.weeks;
    const kind: EventKind | null = events.now ?? (party ? 'concert' : null);
    const { skier } = this;
    const key = kind ? `${kind}${resort.version}${skier !== null}${skier?.racing ? skier.slope : ''}` : '';
    if (key === this.shown) return false;
    this.shown = key;
    dispose(this.things);
    this.things = new THREE.Group();
    this.group.add(this.things);
    this.fans = [];
    this.spots = [];
    this.race?.view.end();
    this.race = null;
    this.light.intensity = 0;
    if (kind === 'concert') {
      const at = this.site(24);
      if (at) {
        const { village, terrain } = resort;
        const turn = Math.atan2(village.x - at.x, village.z - at.z);
        const [fx, fz] = [Math.sin(turn), Math.cos(turn)];
        const back = { x: at.x - fx * 12, z: at.z - fz * 12 };
        // For someone on skis the stage is smaller, and everybody stands closer to it.
        const spots: Spot[] = skier ? [{ at, reach: 40 }] : [];
        this.stand(stage(), gather(back, spots), turn, 1.15);
        this.light.position.set((at.x - fx * 4) * SCALE, (terrain.height(at.x, at.z) + 22) * SCALE, (at.z - fz * 4) * SCALE);
        for (let i = 0; i < 64; i++) {
          const [row, col] = [Math.floor(i / 11), (i % 11) - 5];
          const [side, front] = [(col + (row % 2) / 2) * 3.4, 3 + row * 3.6 + ((i * 7) % 3) * 0.6];
          this.fans.push({ x: at.x + fx * front + fz * side, z: at.z + fz * front - fx * side, face: turn + Math.PI });
        }
        // The band.
        for (const side of [-7, 0, 7]) this.fans.push({ x: back.x + fz * side, z: back.z - fx * side, face: turn });
        this.fans = this.fans.map(fan => gather(fan, spots));
        this.spots = [at, back];
      }
    }
    const slope = kind === 'race' ? raceSlope(resort) : undefined;
    const course = slope && courseOn(slope, raceKind(resort), this.towers());
    if (slope && course && !(skier?.racing && skier.slope === slope.id)) {
      const view = new CourseView(resort.terrain, course, skier !== null);
      this.things.add(view.group);
      this.race = { slope: slope.id, course, view };
    }
    if (slope && course?.runout) {
      const { path } = slope;
      // Along the last gates and the room behind the finish.
      const from = course.finish - 30;
      const apart = (course.runout.end - from) / 20;
      for (let i = 0; i < 80; i++) {
        const at = from + Math.floor(i / 4) * apart;
        const p = frame(path, at);
        const side = (i % 2 ? 1 : -1) * (slope.width / 2 + 5 + (i % 4 > 1 ? 4 : 0));
        this.fans.push({ x: p.x + p.rx * side, z: p.z + p.rz * side, face: Math.atan2(-p.rx * side, -p.rz * side) });
      }
    }
    if (kind === 'tv') {
      const at = this.site(13);
      if (at) {
        this.stand(van(), at, 0.6, 1.1);
        this.spots = [at];
      }
    }
    return true;
  }

  /** `night` is true while it is dark and everyone is in the village. */
  update(time: number, size: number, dark: number, night: boolean): void {
    const { resort } = this;
    const { terrain, events, village, business } = resort;
    this.people.begin();
    const party = events.fireworks === business.weeks;
    this.fans.forEach((fan, i) => {
      const luck = (i * 0.6180339) % 1;
      // Everyone jumps to the music, but nobody quite together.
      const jump = Math.abs(Math.sin(time * 5 + luck * 2)) * 1.2;
      this.people.add(terrain, { ...fan, x: fan.x + Math.sin(time * 1.3 + i) * 0.3, z: fan.z + jump * 0.15, doing: 'standing', meeting: null, inside: false }, { luck, child: i % 9 === 8, cheer: luck < 0.55 ? 1 : 0 }, time * 1.8, size);
    });
    this.people.end();
    if (this.light.intensity > 0 || (this.spots.length > 1 && events.now !== 'tv')) {
      this.light.intensity = dark * 2.2 * (this.skier ? LAMPS.stage : 1);
      this.light.color.setHSL((time * 0.22) % 1, 0.9, 0.6);
    }

    const { race } = this;
    this.racers.begin(size);
    if (race && !resort.closing && resort.slopes.some(s => s.id === race.slope)) {
      const { path, start, finish, line } = race.course;
      const matrix = new THREE.Matrix4();
      const euler = new THREE.Euler(0, 0, 0, 'YXZ');
      const round = finish - start + 500;
      for (let i = 0; i < RACERS; i++) {
        // One after the other, with a pause after each round.
        const at = start + ((time * 95 + (i * round) / RACERS) % round);
        if (at > finish + 20) continue;
        const f = frame(path, at);
        const slant = (line(at + 2) - line(at - 2)) / 4;
        const [x, z] = [f.x + f.rx * line(at), f.z + f.rz * line(at)];
        const [dx, dz] = [f.fx + f.rx * slant, f.fz + f.rz * slant];
        const bend = line(at + 6) - 2 * line(at) + line(at - 6);
        euler.set(Math.atan2(terrain.height(x - dx * 12, z - dz * 12) - terrain.height(x + dx * 12, z + dz * 12), 24) + 0.12, Math.atan2(dx, dz), Math.max(-0.7, Math.min(0.7, bend * 0.3)));
        matrix.compose(new THREE.Vector3(x * SCALE, (terrain.height(x, z) + (this.skier ? 0.3 : 1.8)) * SCALE, z * SCALE), new THREE.Quaternion().setFromEuler(euler), new THREE.Vector3(1, 1, 1).multiplyScalar(size * 1.1));
        this.racers.add(matrix, BIBS[i % BIBS.length], i);
      }
    }
    this.racers.end();

    this.copter.group.visible = false;
    if (events.now === 'tv' && !resort.closing) {
      const tops = resort.lifts.map(l => l.top);
      const middle = tops.length ? { x: (village.x + tops.reduce((s, t) => s + t.x, 0) / tops.length) / 2, z: (village.z + tops.reduce((s, t) => s + t.z, 0) / tops.length) / 2 } : village;
      const a = time * 0.16;
      const p = { x: middle.x + Math.cos(a) * 520, z: middle.z + Math.sin(a) * 520 };
      this.copter.fly(new THREE.Vector3(p.x * SCALE, (Math.max(terrain.height(p.x, p.z), terrain.height(middle.x, middle.z)) + 130) * SCALE, p.z * SCALE), -a, time, size);
    }

    this.sparks.visible = party && night && dark > 0.7;
    if (this.sparks.visible) this.firework(time);
  }

  private firework(time: number): void {
    const { village, terrain } = this.resort;
    const position = this.sparks.geometry.attributes.position as THREE.BufferAttribute;
    const color = this.sparks.geometry.attributes.color as THREE.BufferAttribute;
    const tone = new THREE.Color();
    const ground = terrain.height(village.x, village.z) * SCALE;
    for (let k = 0; k < BURSTS; k++) {
      const clock = time / 2.6 + k / BURSTS;
      const round = Math.floor(clock);
      const age = clock - round;
      const luck = (n: number) => Math.abs(Math.sin((round * 12.9898 + k * 78.233 + n * 37.719) * 43.758)) % 1;
      const [x, z] = [(village.x + (luck(1) - 0.5) * 420) * SCALE, (village.z + (luck(2) - 0.5) * 420) * SCALE];
      const high = ground + 1.7 + luck(3) * 1.1;
      // First it climbs, then it bursts.
      const rise = Math.min(1, age / 0.3);
      const open = Math.max(0, (age - 0.3) / 0.7);
      tone.setHSL(luck(4), 0.95, 0.62).multiplyScalar(open > 0 ? (1 - open) ** 1.3 * 1.6 : 0.5);
      const radius = (0.55 + luck(5) * 0.4) * (1 - (1 - open) ** 3);
      for (let i = 0; i < SPARKS; i++) {
        const n = k * SPARKS + i;
        const y = 1 - (2 * (i + 0.5)) / SPARKS;
        const flat = Math.sqrt(1 - y * y);
        const a = i * 2.39996;
        if (open > 0) position.setXYZ(n, x + Math.cos(a) * flat * radius, high + y * radius - open ** 2 * 0.35, z + Math.sin(a) * flat * radius);
        else position.setXYZ(n, x, ground + (high - ground) * rise - (i / SPARKS) * 0.15 * rise, z);
        color.setXYZ(n, tone.r, tone.g, tone.b);
      }
    }
    position.needsUpdate = color.needsUpdate = true;
  }

  end(): void {
    this.race?.view.end();
    dispose(this.things);
    this.people.dispose();
  }
}
