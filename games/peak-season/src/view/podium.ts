import * as THREE from 'three';
import { bodies } from '../people/bodies';
import { wrapped } from '../people/looks';
import { Persons } from '../people/persons';
import { type Joints, onBack, reach, solve } from '../people/pose';
import { shooting, walk } from '../people/walking';
import type { Gathering } from '../data/race';
import { PAST, type Site } from '../sim/ceremony';
import type { Terrain } from '../sim/terrain';
import { around, beams, between, crowdOf, cup, fencesOf, FILM, FLAG, flowers, frame, medal, microphone, MIDDLE, pairOf, POLES, pressOf, STEP, STEPS, steps, TABLE, WALL } from './ceremony';
import { closedOff } from './closeup';
import { camera, flash } from './fame';
import { Hanging, hop } from './hanging';
import { fenceCloth, flag, PRESS, sponsorWall, stepFront } from './prints';
import { chestOf, type Look, type Riders } from './riders';
import { LIFE } from './skiers';
import { circle, snowbank } from './snowbank';
import { bone, dispose, merged, painted, SCALE, toy } from './world';

/** One of the three fastest, with the country whose flag goes up, if they have one. */
export interface Winner {
  look: Look;
  nation: string;
}
export interface Shot {
  eye: THREE.Vector3;
  aim: THREE.Vector3;
  roll: number;
  wide: number;
  /** How much brighter the shade is than usual. */
  fill: number;
}
type Spot = readonly [x: number, z: number];

const COLORS = [0xffc93c, 0xe02a30, 0x2f7de1, 0x35a853, 0xffffff, 0xe63975];
/** Seconds in which paper keeps coming, and the flags go up. */
const PARTY = 14;
const HOIST = { from: 1.5, seconds: 9 };
/** Every camera flashes less often than those around celebrities: there are many of them. */
const CALM_FLASH = 0.55;
/** The sun may stand behind the wall with the names. Lamps keep the winners from being dark then. */
const FILL = 2.4;

/** What television shows, one after the other: seconds, and where the camera and its aim go from and to. The picture ends before it begins again at the second one. */
const SHOTS: readonly { seconds: number; eye: readonly (readonly [number, number, number])[]; aim: readonly (readonly [number, number, number])[]; wide: number }[] = [
  // Down over the heads of the photographers.
  { seconds: 7, eye: [[-3.4, 4.3, 9.6], [-0.9, 2.15, 7.1]], aim: [[0, 2.0, -0.8], [0, 1.55, -0.8]], wide: 48 },
  { seconds: 7, eye: [[1.9, 1.95, 5.3], [-1.5, 1.85, 5.1]], aim: [[0, 1.5, -0.6], [0, 1.45, -0.6]], wide: 46 },
  // From behind the winners, into the cameras.
  { seconds: 6.5, eye: [[-2.55, 2.5, -1.75], [-1.95, 2.35, -1.75]], aim: [[0.35, 0.95, 3.4], [0.15, 0.95, 3.4]], wide: 62 },
  { seconds: 6, eye: [[1.25, 2.2, 2.7], [0.5, 2.15, 2.35]], aim: [[0, 1.95, -0.5], [0, 2.0, -0.5]], wide: 44 },
  // Along the row of photographers.
  { seconds: 6.5, eye: [[-4.2, 1.5, 1.5], [-3.6, 1.35, 1.0]], aim: [[1.6, 0.9, 3.5], [1.6, 0.95, 3.1]], wide: 50 },
  { seconds: 7, eye: [[3.0, 2.9, 8.2], [0.4, 2.3, 7.2]], aim: [[0, 1.7, -0.8], [0, 1.6, -0.8]], wide: 48 },
];

const smooth = (t: number): number => {
  const v = Math.min(1, Math.max(0, t));
  return v * v * (3 - 2 * v);
};
const turned = (y: number) => new THREE.Quaternion().setFromAxisAngle(THREE.Object3D.DEFAULT_UP, y);
const facing = ([x, z]: Spot, toX: number, toZ: number) => Math.atan2(toX - x, toZ - z);

/** A bright spot with a soft halo and four rays. */
function glare(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d')!;
  const halo = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, color] of [[0, '#ffffffff'], [0.14, '#fffffff0'], [0.3, '#dcebff70'], [1, '#b9d6ff00']] as const) halo.addColorStop(at, color);
  c.fillStyle = halo;
  c.fillRect(0, 0, 128, 128);
  for (const turn of [0, Math.PI / 2]) {
    c.setTransform(1, 0, 0, 1, 64, 64);
    c.rotate(turn);
    c.scale(1, 0.05);
    const ray = c.createRadialGradient(0, 0, 0, 0, 0, 64);
    ray.addColorStop(0, '#ffffffff');
    ray.addColorStop(1, '#ffffff00');
    c.fillStyle = ray;
    c.fillRect(-64, -64, 128, 128);
  }
  return new THREE.CanvasTexture(canvas);
}

/** The three fastest get their medals in the village: on a podium in front of a wall with names, with their skis, flags, photographers and a crowd. */
export class Podium {
  readonly group = new THREE.Group();
  /** Everything in here is in meters, and +z is where the winners look. */
  private readonly inside = new THREE.Group();
  private readonly own: { dispose(): void }[] = [];
  private readonly place = new THREE.Matrix4();
  private readonly people: Persons;
  private readonly fans: readonly Spot[];
  private readonly shooters: ReturnType<typeof pressOf>;
  /** Small flags in the crowd, one kind for each winner. */
  private readonly waved: THREE.InstancedMesh[];
  private readonly sticks: THREE.InstancedMesh;
  /** Those who work here wear ski jackets, so they are drawn together with the winners. */
  private readonly press: [THREE.Matrix4, Joints, Look][] = [];
  private readonly clothes = new Map<number, Look>();
  private readonly cameras: THREE.InstancedMesh;
  private readonly flashes: THREE.Sprite[] = [];
  private readonly medals: Hanging[];
  private readonly cup: THREE.Mesh;
  private readonly flowers: THREE.Mesh[];
  private readonly microphone: THREE.Mesh;
  private readonly flags: { mesh: THREE.Mesh<THREE.PlaneGeometry>; top: number }[];
  private readonly papers: THREE.InstancedMesh;
  private readonly bits: { x: number; y: number; z: number; vx: number; vy: number; vz: number; turn: number; lies: boolean; wait: number }[];
  private readonly eye = new THREE.Vector3();
  /** For everyone who asked for less movement: one picture, without flashes. */
  private readonly calm = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  private clock = 0;
  /** Seconds since the last picture. */
  private passed = 0;

  /** `winners` in the order in which they came. */
  constructor(terrain: Terrain, readonly site: Site, private readonly winners: readonly Winner[], private readonly gathering: Gathering, title: string, where: string) {
    const { papers } = gathering;
    this.fans = crowdOf(gathering, site.plaza * (SCALE / LIFE));
    this.shooters = pressOf(gathering);
    this.people = new Persons(bodies(), this.fans.length + gathering.officials + 1, { outfit: 'winter' });
    this.bits = Array.from({ length: papers }, (_, i) => this.fire({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, turn: Math.random() * 6, lies: false, wait: 0.4 + (i / papers) * 2.2 }));
    this.place.compose(new THREE.Vector3(site.x, site.level, site.z).multiplyScalar(SCALE), turned(site.turn), new THREE.Vector3().setScalar(LIFE));
    // The middle of the place is between the winners and the photographers.
    this.place.multiply(new THREE.Matrix4().makeTranslation(0, 0, -MIDDLE));
    this.inside.applyMatrix4(this.place);
    this.group.add(this.inside, this.people.group);
    closedOff.value = { at: site, reach: site.plaza + 0.5, past: PAST + 4 };

    const put = (geometry: THREE.BufferGeometry, material: THREE.Material = toy): THREE.Mesh => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = mesh.receiveShadow = true;
      this.inside.add(mesh);
      return mesh;
    };
    const keep = <T extends { dispose(): void }>(thing: T): T => {
      this.own.push(thing);
      return thing;
    };
    const printed = (map: THREE.Texture, more: THREE.MeshStandardMaterialParameters = {}) => keep(new THREE.MeshStandardMaterial({ map: keep(map), roughness: 0.75, ...more }));

    // Level snow, and the bank that leads from it down to the ground.
    const bank = new THREE.Mesh(snowbank(terrain, { at: site, turn: 0 }, site.level, circle(site.plaza)), toy);
    bank.receiveShadow = true;
    this.group.add(bank);
    const floor = put(painted(new THREE.CircleGeometry(site.plaza * (SCALE / LIFE), 64).rotateX(-Math.PI / 2).translate(0, 0, MIDDLE), 0xf3f7fc));
    floor.castShadow = false;
    put(merged(steps(), frame(), around(gathering)));
    const light = keep(new THREE.MeshBasicMaterial({ color: 0xfff4dc, toneMapped: false }));
    put(beams(), light).castShadow = false;
    put(new THREE.PlaneGeometry(WALL.wide, WALL.high).translate(0, WALL.above + WALL.high / 2, WALL.z), printed(sponsorWall(title, where)));
    STEPS.forEach(({ aside, high, metal }, i) => {
      put(new THREE.PlaneGeometry(STEP.wide - 0.012, high - 0.14).translate(aside, 0.105 + (high - 0.14) / 2, STEP.back + STEP.deep / 2 + 0.004), printed(stepFront(i + 1, metal, STEP.wide, high - 0.14), { roughness: 0.5 }));
    });
    const cloth = printed(fenceCloth(['PEAK SEASON', 'ATOMIC', 'HEAD', 'SALOMON'], '#123274'));
    for (const f of fencesOf(gathering)) {
      const { long, turn, x, z } = between(f);
      // Names on both sides, so nobody reads them backwards.
      for (const back of [0, Math.PI]) put(new THREE.PlaneGeometry(long - 0.1, 0.78).translate(0, 0, 0.03).rotateY(back).translate(long / 2, 0.66, 0).rotateY(turn).translate(x, 0, z), cloth);
    }

    const metals = STEPS.map(({ metal }) => keep(new THREE.MeshStandardMaterial({ color: metal, roughness: 0.22, metalness: 0.85 })));
    const disc = keep(medal());
    const cloths = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }));
    this.medals = metals.map(metal => {
      const one = keep(new Hanging(disc, cloths, metal));
      this.inside.add(one.group);
      return one;
    });
    const gold = keep(new THREE.MeshStandardMaterial({ color: 0xf0bd3c, roughness: 0.16, metalness: 0.95, side: THREE.DoubleSide }));
    this.cup = put(cup(), gold);
    const silver = keep(new THREE.MeshStandardMaterial({ color: 0xdfe4ea, roughness: 0.16, metalness: 0.95, side: THREE.DoubleSide }));
    const spare = put(cup(), silver);
    spare.position.set(TABLE.x - 0.3, 0.94, TABLE.z);
    spare.scale.setScalar(0.8);
    this.flowers = [0, 1, 2].map(() => put(flowers(), cloths));
    this.flowers[2].position.set(TABLE.x + 0.28, 0.93, TABLE.z);
    this.microphone = put(microphone());
    for (const thing of [this.cup, this.microphone, this.flowers[0], this.flowers[1]]) thing.matrixAutoUpdate = false;

    this.flags = POLES.map(({ x, top }, i) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(FLAG.wide, FLAG.high, 16, 6), printed(flag(winners[i]?.nation ?? ''), { side: THREE.DoubleSide }));
      mesh.position.set(x + 0.03, 0, WALL.z - 0.55);
      mesh.castShadow = true;
      this.inside.add(mesh);
      return { mesh, top: top - FLAG.high / 2 };
    });

    // Stick and cloth of a small flag, held at 0.
    const waving = this.fans.filter((_, i) => this.waves(i)).length;
    this.sticks = new THREE.InstancedMesh(merged(bone([0, -0.06, 0], [0, 0.5, 0], 0.008, 0.008, 0xe6e9ee, 6)), toy, Math.max(1, waving));
    this.waved = this.flags.map(({ mesh }) => new THREE.InstancedMesh(new THREE.PlaneGeometry(0.42, 0.28).translate(0.215, 0.35, 0), mesh.material, Math.max(1, waving)));
    for (const one of [this.sticks, ...this.waved]) {
      one.frustumCulled = false;
      one.castShadow = true;
      one.count = 0;
      this.inside.add(one);
    }

    const shooters = this.shooters.length;
    this.cameras = new THREE.InstancedMesh(camera(false), keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 })), shooters);
    this.cameras.frustumCulled = false;
    this.cameras.castShadow = true;
    const bright = keep(glare());
    for (let i = 0; i < shooters; i++) {
      const spark = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: bright, transparent: true, depthWrite: false, toneMapped: false, fog: false })));
      spark.renderOrder = 7;
      spark.visible = false;
      this.flashes.push(spark);
      this.inside.add(spark);
    }
    this.papers = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.05, 0.085), keep(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.45 })), papers);
    this.papers.frustumCulled = false;
    this.bits.forEach((_, i) => this.papers.setColorAt(i, new THREE.Color(COLORS[i % COLORS.length])));
    this.inside.add(this.cameras, this.papers);
    this.update(0, this.eye.set(0, 2, 7).applyMatrix4(this.place));
  }

  /** Out of one of the two cannons next to the podium. */
  private fire<B extends { x: number; y: number; z: number; vx: number; vy: number; vz: number; lies: boolean }>(bit: B): B {
    const side = Math.random() < 0.5 ? -1 : 1;
    return Object.assign(bit, { x: side * 3.3, y: 0.5, z: 0.5, vx: -side * (1 + Math.random() * 5.5), vy: 7 + Math.random() * 7, vz: (Math.random() - 0.35) * 5, lies: false });
  }

  /** `eye` is where the camera was in the last picture. */
  update(seconds: number, eye: THREE.Vector3): void {
    this.clock += seconds;
    this.passed = seconds;
    this.drop(seconds);
    this.wave();
    this.watch(eye);
  }

  private drop(seconds: number): void {
    const matrix = new THREE.Matrix4();
    const [at, turn, angles, one] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Euler(), new THREE.Vector3(1, 1, 1)];
    this.bits.forEach((b, i) => {
      if (b.wait > 0) b.wait -= seconds;
      else if (!b.lies) {
        // Paper is fast for a moment only, and then sinks slowly.
        const slower = Math.exp(-seconds * 1.9);
        b.vx *= slower;
        b.vz *= slower;
        b.vy = -0.75 + (b.vy + 0.75) * slower - seconds * 1.2 * slower;
        b.x += b.vx * seconds;
        b.y += b.vy * seconds;
        b.z += b.vz * seconds;
        b.turn += seconds;
        if (b.y < 0.03) {
          if (this.clock < PARTY && i % 3) this.fire(b);
          else [b.y, b.lies] = [0.02 + (i % 7) * 0.001, true];
        }
      }
      const swing = b.turn * 2.4;
      at.set(b.x + (b.lies ? 0 : Math.sin(swing) * 0.16), b.wait > 0 ? -9 : b.y, b.z);
      turn.setFromEuler(b.lies ? angles.set(Math.PI / 2, 0, b.turn) : angles.set(swing * 1.9, b.turn, swing * 1.1));
      this.papers.setMatrixAt(i, matrix.compose(at, turn, one));
    });
    this.papers.instanceMatrix.needsUpdate = true;
  }

  private wave(): void {
    const up = this.calm ? 1 : smooth((this.clock - HOIST.from) / HOIST.seconds);
    const time = this.calm ? 1 : this.clock;
    for (const [i, { mesh, top }] of this.flags.entries()) {
      mesh.position.y = 1.2 + (top - 1.2) * up;
      const position = mesh.geometry.attributes.position as THREE.BufferAttribute;
      for (let k = 0; k < position.count; k++) {
        const [column, row] = [(k % 17) / 16, Math.floor(k / 17) / 6];
        const swing = Math.sin(column * 7 - time * 5.2 + i * 1.7 + row * 0.8) * 0.085 * column ** 0.7;
        position.setXYZ(k, column * FLAG.wide * 0.94, (0.5 - row) * FLAG.high - column * column * 0.09 + swing * 0.15, swing + Math.sin(column * 3 - time * 2.1 + i) * 0.07 * column);
      }
      position.needsUpdate = true;
      mesh.geometry.computeVertexNormals();
    }
  }

  /** Whether someone in the crowd has a flag. Not right in front of the television cameras. */
  private waves(i: number): boolean {
    const [x, z] = this.fans[i];
    return this.gathering.flag > 0 && i % this.gathering.flag === 1 && (z < 5 || Math.abs(x) > 4.3);
  }

  private look(i: number, luck: number, press = false): Look {
    let look = this.clothes.get(i);
    if (!look) {
      look = { ...wrapped(luck, false), id: 3_000_000 + i };
      if (press) look = { ...look, crew: true, bib: PRESS, jacket: new THREE.Color(0x20242c), trousers: new THREE.Color(0x1d2026) };
      this.clothes.set(i, look);
    }
    return look;
  }

  /** Photographers, the speaker, those who handed over the medals, and the crowd. */
  private watch(eye: THREE.Vector3): void {
    const { people, clock, place } = this;
    people.begin(eye);
    let next = 0;
    const luckOf = (i: number) => (i * 0.6180339 + 0.13) % 1;
    const root = (x: number, z: number, face: number) => new THREE.Matrix4().makeTranslation(x, 0, z).multiply(new THREE.Matrix4().makeRotationY(face));
    this.press.length = 0;
    const add = (at: THREE.Matrix4, joints: Joints, look: Look) => {
      const world = place.clone().multiply(at);
      if (look.crew) this.press.push([world, joints, look]);
      else people.add(world, joints, look);
    };

    this.shooters.forEach(({ at: spot, kneels }, i) => {
      const luck = luckOf(next);
      const look = this.look(next++, luck, true);
      const at = root(spot[0], spot[1], facing(spot, Math.sin(Math.floor(clock / 4 + luck * 3) * 2.4) * 0.9, STEP.back));
      const { joints, camera: held, aims } = shooting(clock, luck, kneels, kneels ? 0.2 : 0.03);
      add(at, joints, look);
      const matrix = at.clone().scale(new THREE.Vector3().setScalar(look.size)).multiply(new THREE.Matrix4().compose(held.at, held.turn, new THREE.Vector3(1, 1, 1)));
      this.cameras.setMatrixAt(i, matrix);
      const spark = this.flashes[i];
      const bright = this.calm || !aims ? 0 : flash(i * 7 + 3, clock * CALM_FLASH);
      spark.visible = bright > 0;
      if (!spark.visible) return;
      spark.position.set(0, 0.07, 0.05).applyMatrix4(matrix);
      spark.scale.setScalar(0.35 + bright * 0.55);
      spark.material.opacity = 0.35 + bright * 0.65;
    });
    this.cameras.instanceMatrix.needsUpdate = true;

    // The camera for television follows whoever moves.
    if (this.gathering.television) {
      const luck = luckOf(next);
      const face = Math.PI + 0.72;
      const joints = walk('standing', clock * 0.3, 0, 0.53);
      reach(joints, 0, new THREE.Vector3(-0.17, 1.13, 0.16));
      reach(joints, 1, new THREE.Vector3(0.17, 1.13, 0.16));
      joints.look = new THREE.Quaternion();
      add(root(FILM.x - Math.sin(face) * 0.68, FILM.z - Math.cos(face) * 0.68, face), joints, this.look(next++, luck, true));
    }
    // The speaker calls out their names.
    {
      const joints = walk('standing', clock, 0, 0.72);
      const mouth = onBack(joints, -0.02, 0.58, 0.2);
      reach(joints, 0, mouth.clone().add(new THREE.Vector3(-0.02, -0.07, 0.01)));
      reach(joints, 1, onBack(joints, 0.42, 0.34 + Math.sin(clock * 1.7) * 0.06, 0.34));
      joints.look = turned(0.25 + Math.sin(clock * 0.7) * 0.3);
      const look = this.look(next++, 0.37);
      const at = root(-3.6, 0.55, 0.45);
      add(at, joints, look);
      this.microphone.matrix.copy(at).scale(new THREE.Vector3().setScalar(look.size)).multiply(new THREE.Matrix4().compose(joints.hands[0], new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.45), new THREE.Vector3(1, 1, 1)));
    }
    const claps = (joints: Joints, luck: number) => {
      const apart = 0.035 + 0.075 * Math.abs(Math.sin(clock * (8.2 + luck * 1.6) + luck * 20));
      for (const i of [0, 1]) reach(joints, i, onBack(joints, (i ? 1 : -1) * apart, 0.27 + i * 0.03, 0.33));
    };
    for (const spot of ([[3.0, 0.55], [3.75, 0.75]] as readonly Spot[]).slice(0, this.gathering.officials)) {
      const luck = luckOf(next + 5);
      const joints = walk('standing', clock * 0.5, 0, luck);
      claps(joints, luck);
      add(root(spot[0], spot[1], facing(spot, 0, 0.9)), joints, this.look(next++, luck));
    }
    const flags = [this.sticks, ...this.waved];
    for (const one of flags) one.count = 0;
    this.fans.forEach((spot, i) => {
      const luck = luckOf(next);
      const waves = this.waves(i);
      const cheers = luck < 0.5 && !waves;
      const joints = walk('standing', clock * 1.1, 0, luck, cheers ? smooth(Math.sin(clock * 0.55 + luck * 30) * 2 + 0.9) : 0);
      const swing = this.calm ? 0 : Math.sin(clock * (4.5 + luck * 2) + luck * 30);
      if (waves) reach(joints, 0, new THREE.Vector3(-0.28 + swing * 0.09, 1.88, 0.14));
      else if (!cheers) claps(joints, luck);
      const look = this.look(next++, luck);
      const at = root(spot[0], spot[1], facing(spot, 0, 0.2));
      add(at, joints, look);
      if (!waves) return;
      const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.1, swing * 0.35, -swing * 0.4));
      const held = at.scale(new THREE.Vector3().setScalar(look.size)).multiply(new THREE.Matrix4().compose(joints.hands[0], turn, new THREE.Vector3(1, 1, 1)));
      for (const one of [this.sticks, this.waved[Math.floor(i / this.gathering.flag) % this.waved.length]]) one.setMatrixAt(one.count++, held);
    });
    for (const one of flags) one.instanceMatrix.needsUpdate = true;
    people.end();
  }

  /** Photographers, and the three on their steps, in the same crowd as everybody else, with a pair of skis, a medal, and a cup or flowers. */
  add(riders: Riders): void {
    const { clock, place } = this;
    for (const one of this.press) riders.pose(...one);
    this.winners.slice(0, 3).forEach(({ look }, i) => {
      const { aside, high } = STEPS[i];
      // The one on the left of the winner has the skis on the outside, and so has the one on the right.
      const side = i === 2 ? 1 : -1;
      const glad = (time: number) => smooth(Math.sin(time * 0.8 + [1, -0.9, -2.2][i]) * 1.8 + 0.7);
      const raised = glad(clock);
      const { up, down } = this.calm ? { up: 0, down: 0 } : hop(clock, glad);
      const ground = new THREE.Matrix4().makeTranslation(aside, high, STEP.back + 0.08).multiply(new THREE.Matrix4().makeRotationY(-aside * 0.05 + Math.sin(clock * 0.6 + i * 2) * 0.05));
      const joints = solve({ gear: look.nordic ? 'nordic' : 'skis', low: down / (look.nordic ? 0.2 : 0.36), lean: 0, cheer: 1, time: 0 });
      const at = ground.clone().multiply(new THREE.Matrix4().makeTranslation(0, up, 0));
      const tails = new THREE.Vector3(side * 0.44, 0, 0.1);
      reach(joints, side > 0 ? 1 : 0, new THREE.Vector3(side * 0.425, 1.2 - up, 0.13));
      const free = new THREE.Vector3(-side * 0.17, 1.17, 0.36).lerp(new THREE.Vector3(-side * 0.3, 1.93 + Math.sin(clock * 5) * 0.03 * raised - down, 0.12), raised);
      reach(joints, side > 0 ? 0 : 1, free);
      // They look from one camera to the next.
      const glance = Math.sin(Math.floor(clock / 2.3 + i * 0.37) * 2.1 + i) * 0.38;
      const before = Math.sin((Math.floor(clock / 2.3 + i * 0.37) - 1) * 2.1 + i) * 0.38;
      joints.look = turned(before + (glance - before) * smooth(((clock / 2.3 + i * 0.37) % 1) * 4)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.08 - raised * 0.1));
      const world = place.clone().multiply(at);
      riders.pose(world, joints, look);
      for (const ski of pairOf(tails, look, side * 0.035)) riders.ski(place.clone().multiply(ground).multiply(ski), look);
      this.medals[i].update(this.passed, chestOf(at, joints, look.size));
      const held = new THREE.Matrix4().copy(at).scale(new THREE.Vector3().setScalar(look.size)).multiply(new THREE.Matrix4().makeTranslation(joints.hands[side > 0 ? 0 : 1]));
      (i === 0 ? this.cup : this.flowers[i - 1]).matrix.copy(held).multiply(new THREE.Matrix4().makeRotationZ(side * 0.12 * raised));
    });
  }

  /** Cuts from one shot to the next, like television. `aspect` is how wide the picture is for its height: the results are on the right of a wide one, and at the bottom of a tall one. */
  camera(aspect: number): Shot {
    const total = SHOTS.reduce((sum, s) => sum + s.seconds, 0);
    let at = this.calm ? SHOTS[0].seconds - 0.01 : this.clock < total ? this.clock : SHOTS[0].seconds + ((this.clock - total) % (total - SHOTS[0].seconds));
    const shot = SHOTS.find(s => (at -= s.seconds) < 0) ?? SHOTS[0];
    const part = 1 + at / shot.seconds;
    const way = part * 0.6 + smooth(part) * 0.4;
    const of = ([a, b]: (typeof shot)['eye']) => new THREE.Vector3(...a).lerp(new THREE.Vector3(...b), way);
    const [eye, aim] = [of(shot.eye), of(shot.aim)];
    const away = eye.distanceTo(aim);
    const right = aim.clone().sub(eye).cross(THREE.Object3D.DEFAULT_UP).normalize();
    if (aspect > 1.2) aim.addScaledVector(right, away * 0.12);
    else aim.y -= away * 0.17;
    return { eye: eye.applyMatrix4(this.place), aim: aim.applyMatrix4(this.place), roll: 0, wide: aspect < 1 ? shot.wide * 1.4 : shot.wide, fill: FILL };
  }

  end(): void {
    closedOff.value = null;
    this.people.dispose();
    dispose(this.group);
    for (const thing of this.own) thing.dispose();
  }
}
