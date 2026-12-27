import * as THREE from 'three';
import type { EventKind } from '../data/events';
import { raceSlope } from '../sim/events';
import { climb, unbuilt } from '../sim/nightlife';
import type { Resort, SlopeState } from '../sim/resort';
import { along } from '../sim/slope';
import { distance, type Point } from '../sim/terrain';
import { Helicopter } from './machines';
import { People } from './people';
import { jacket, rest } from './skiers';
import { box, dispose, GLASS, merged, SCALE, toy } from './world';

const CROWD = 90;
const GATE = 55;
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
const arch = (text: number): THREE.BufferGeometry =>
  merged(...[-0.2, 0.2].map(x => box(0.02, 0.2, 0.02, x, 0.1, 0, 0x2b3247)), box(0.44, 0.07, 0.02, 0, 0.21, 0, text), ...Array.from({ length: 8 }, (_, i) => box(0.05, 0.02, 0.022, (i - 3.5) * 0.055, 0.21 + (i % 2 ? 0.012 : -0.012), 0, i % 2 ? 0x1a1f2e : 0xffffff)));
const gate = (hex: number): THREE.BufferGeometry => merged(...[-0.022, 0.022].map(x => box(0.004, 0.09, 0.004, x, 0.045, 0, hex)), box(0.044, 0.035, 0.003, 0, 0.065, 0, hex));
const van = (): THREE.BufferGeometry =>
  merged(box(0.07, 0.07, 0.16, 0, 0.05, 0, 0xf4f6fa), box(0.071, 0.02, 0.161, 0, 0.045, 0, 0x2f7de1), box(0.06, 0.03, 0.03, 0, 0.065, 0.07, 0x26324f), ...[-0.05, 0.05].map(z => box(0.075, 0.025, 0.028, 0, 0.0125, z, 0x1a1f2e)), box(0.008, 0.08, 0.008, 0, 0.12, -0.04, 0x8b93a5), box(0.05, 0.05, 0.006, 0, 0.17, -0.04, 0xdfe5ee));

/** The concert with its fireworks, the ski race and the TV visit. */
export class EventView {
  readonly group = new THREE.Group();
  private things = new THREE.Group();
  private shown = '';
  private readonly people = new People(CROWD);
  private fans: (Point & { face: number })[] = [];
  private race: SlopeState | null = null;
  private readonly racers = [
    new THREE.InstancedMesh(jacket, new THREE.MeshStandardMaterial({ roughness: 0.6 }), RACERS),
    new THREE.InstancedMesh(rest, toy, RACERS),
  ];
  private readonly copter = new Helicopter(0x2f7de1, toy);
  private readonly sparks: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private readonly light = new THREE.PointLight(0xd05cff, 0, 4);

  constructor(
    private readonly resort: Resort,
    private readonly taken: () => { at: Point; room: number }[],
  ) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BURSTS * SPARKS * 3), 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(BURSTS * SPARKS * 3), 3));
    this.sparks = new THREE.Points(geometry, new THREE.PointsMaterial({ size: 0.09, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    this.sparks.frustumCulled = this.sparks.visible = false;
    this.sparks.renderOrder = 7;
    this.racers.forEach(mesh => {
      mesh.frustumCulled = false;
      mesh.count = 0;
    });
    for (let i = 0; i < RACERS; i++) this.racers[0].setColorAt(i, new THREE.Color([0xe0402f, 0x2f7de1, 0xf2c200, 0x35a853][i]));
    this.group.add(this.things, this.people.group, ...this.racers, this.copter.group, this.sparks, this.light);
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
    mesh.scale.setScalar(size);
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
    const key = kind ? `${kind}${resort.version}` : '';
    if (key === this.shown) return false;
    this.shown = key;
    dispose(this.things);
    this.things = new THREE.Group();
    this.group.add(this.things);
    this.fans = [];
    this.spots = [];
    this.race = null;
    this.light.intensity = 0;
    if (kind === 'concert') {
      const at = this.site(24);
      if (at) {
        const { village, terrain } = resort;
        const turn = Math.atan2(village.x - at.x, village.z - at.z);
        const [fx, fz] = [Math.sin(turn), Math.cos(turn)];
        const back = { x: at.x - fx * 12, z: at.z - fz * 12 };
        this.stand(stage(), back, turn, 1.15);
        this.light.position.set((at.x - fx * 4) * SCALE, (terrain.height(at.x, at.z) + 22) * SCALE, (at.z - fz * 4) * SCALE);
        for (let i = 0; i < 64; i++) {
          const [row, col] = [Math.floor(i / 11), (i % 11) - 5];
          const [side, front] = [(col + (row % 2) / 2) * 3.4, 3 + row * 3.6 + ((i * 7) % 3) * 0.6];
          this.fans.push({ x: at.x + fx * front + fz * side, z: at.z + fz * front - fx * side, face: turn + Math.PI });
        }
        // The band.
        for (const side of [-7, 0, 7]) this.fans.push({ x: back.x + fz * side, z: back.z - fx * side, face: turn });
        this.spots = [at, back];
      }
    }
    const slope = kind === 'race' ? raceSlope(resort) : undefined;
    if (slope) {
      this.race = slope;
      const { path, length } = slope;
      const heading = (at: number) => {
        const [a, b] = [along(path, at - 12), along(path, at + 12)];
        return Math.atan2(b.x - a.x, b.z - a.z);
      };
      this.stand(arch(0xe0402f), along(path, 25), heading(25), 1.1);
      this.stand(arch(0x2f7de1), along(path, length - 40), heading(length - 40), 1.4);
      for (let at = 90, i = 0; at < length - 70; at += GATE, i++) {
        const [p, turn] = [along(path, at), heading(at)];
        const side = i % 2 ? 9 : -9;
        this.stand(gate(i % 2 ? 0x2f7de1 : 0xe0402f), { x: p.x + Math.cos(turn) * side, z: p.z - Math.sin(turn) * side }, turn, 1.3);
      }
      for (let i = 0; i < 80; i++) {
        const at = length - 95 + Math.floor(i / 4) * 4.5;
        const [p, turn] = [along(path, at), heading(at)];
        const side = (i % 2 ? 1 : -1) * (slope.width / 2 + 5 + (i % 4 > 1 ? 4 : 0));
        this.fans.push({ x: p.x + Math.cos(turn) * side, z: p.z - Math.sin(turn) * side, face: turn + (side > 0 ? -Math.PI / 2 : Math.PI / 2) });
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
      this.people.add(terrain, { ...fan, x: fan.x + Math.sin(time * 1.3 + i) * 0.3, z: fan.z + jump * 0.15, doing: 'standing', meeting: null, inside: false }, { luck, child: i % 9 === 8 }, time * 1.8, size);
    });
    this.people.end();
    if (this.light.intensity > 0 || (this.spots.length > 1 && events.now !== 'tv')) {
      this.light.intensity = dark * 2.2;
      this.light.color.setHSL((time * 0.22) % 1, 0.9, 0.6);
    }

    const { race } = this;
    const count = race && resort.slopes.includes(race) && !resort.closing ? RACERS : 0;
    if (race && count) {
      const { path, length } = race;
      const matrix = new THREE.Matrix4();
      const euler = new THREE.Euler(0, 0, 0, 'YXZ');
      for (let i = 0; i < count; i++) {
        // One after the other, with a pause after each round.
        const at = Math.min(length - 5, ((time * 95 + (i * (length + 500)) / RACERS) % (length + 500)));
        const [p, a, b] = [along(path, at), along(path, at - 12), along(path, at + 12)];
        const run = distance(a, b) || 1;
        const [fx, fz] = [(b.x - a.x) / run, (b.z - a.z) / run];
        const phase = ((at - 90) / GATE) * Math.PI + Math.PI / 2;
        const [side, across] = [Math.sin(phase) * 7, Math.cos(phase) * 0.45];
        const [x, z] = [p.x - fz * side, p.z + fx * side];
        euler.set(Math.atan2(terrain.height(a.x, a.z) - terrain.height(b.x, b.z), 24) + 0.12, Math.atan2(fx - fz * across, fz + fx * across), -Math.sin(phase) * 0.7);
        matrix.compose(new THREE.Vector3(x * SCALE, (terrain.height(x, z) + 1.8) * SCALE, z * SCALE), new THREE.Quaternion().setFromEuler(euler), new THREE.Vector3(1, 1, 1).multiplyScalar(at >= length - 6 ? 0 : size * 1.1));
        for (const mesh of this.racers) mesh.setMatrixAt(i, matrix);
      }
    }
    for (const mesh of this.racers) {
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
    }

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
    dispose(this.things);
    this.people.dispose();
  }
}
