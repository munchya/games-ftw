import * as THREE from 'three';
import { iceHeight, type Pose } from '../sim/nightlife';
import type { Terrain } from '../sim/terrain';
import { bodies } from '../people/bodies';
import { type Look, wrapped } from '../people/looks';
import { BONE_NUMBERS, writeBones } from '../people/bones';
import { Persons } from '../people/persons';
import { STRIDE, walk } from '../people/walking';
import { grained } from './grain';
import { goAround, isClose } from './closeup';
import { ICE_LOW } from './nightlife';
import { everyNth, sight } from './sight';
import { box, merged, nightGlow, painted, SCALE } from './world';

const DOGS = [0x8a5a34, 0x3a3230, 0xd9c3a0, 0xe9e4dc];
/** Units to a meter of someone at size 1. With the size for skiers it is the same as theirs. */
const METER = 0.059;
/** How many times a second a foot can go forward. */
const FASTEST = { walking: 1.75, running: 1.9, skating: 0.7 };
/** Meters a second from which people run instead, and from which they walk again. */
const RUNS = { from: 2.7, until: 2.2 };
/** How much larger the head of a child is for its size. */
const CHILD = 1.24;

/** People stay readable in the dark: lamps and fires light them a little. */
const lit = (material: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial => {
  material.onBeforeCompile = shader => {
    shader.uniforms.nightGlow = nightGlow;
    shader.fragmentShader = `uniform float nightGlow;\n${shader.fragmentShader}`.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n    totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.86, 0.66) * nightGlow * 0.42;',
    );
  };
  return material;
};

/** Facing +z, as the people do. */
const dog = merged(
  box(0.011, 0.011, 0.028, 0, 0.018, 0, 0xffffff), box(0.01, 0.011, 0.012, 0, 0.027, 0.018, 0xffffff), box(0.006, 0.005, 0.008, 0, 0.025, 0.026, 0xffffff),
  painted(new THREE.BoxGeometry(0.003, 0.014, 0.003).rotateX(-0.6).translate(0, 0.027, -0.017), 0xffffff),
  ...[-1, 1].flatMap(x => [-1, 1].map(z => box(0.0035, 0.014, 0.0035, x * 0.0035, 0.007, z * 0.011, 0xffffff))),
);
dog.deleteAttribute('color');

export interface Looks {
  /** 0 to 1, so not everyone looks and moves the same. It also tells them apart. */
  luck: number;
  child: boolean;
  dog?: boolean;
  /** Of the coat, for guests. */
  color?: number | null;
  /** 0 to 1: arms up in the air. */
  cheer?: number;
}

/** What is remembered of someone from the last picture. */
interface Way {
  x: number;
  z: number;
  time: number;
  /** How far they have gone, and how fast they go, in meters of their own size. */
  meters: number;
  speed: number;
  runs: boolean;
  seen: number;
  /** Their bones from the last picture in which they moved. */
  bones: Float32Array | null;
}
const looks = new Map<string, Look>();
function lookOf(luck: number, child: boolean, color?: number | null): Look {
  const name = `${luck} ${child} ${color}`;
  let look = looks.get(name);
  if (!look) {
    if (looks.size > 3000) looks.clear();
    looks.set(name, (look = wrapped(luck, child, color)));
  }
  return look;
}

/** People in winter coats, without skis. Every frame: `begin`, `add` for each, `end`. */
export class People {
  readonly group = new THREE.Group();
  private readonly persons: Persons;
  private readonly dogs: THREE.InstancedMesh;
  private readonly ways = new Map<number, Way>();
  private readonly person = new THREE.Matrix4();
  private readonly position = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly scale = new THREE.Vector3();
  private readonly color = new THREE.Color();
  private count = 0;
  private picture = 0;

  constructor(private readonly most: number) {
    this.persons = new Persons(bodies(), most, { outfit: 'winter' });
    this.dogs = new THREE.InstancedMesh(dog, grained(lit(new THREE.MeshStandardMaterial({ roughness: 0.8 })), { name: 'coat', look: 'thing', amount: 0.8 }), most);
    this.dogs.frustumCulled = false;
    this.dogs.count = 0;
    this.dogs.setColorAt(0, new THREE.Color());
    this.group.add(this.persons.group, this.dogs);
  }

  begin(): void {
    this.count = this.dogs.count = 0;
    this.picture++;
    this.persons.begin(sight.eye);
  }

  add(terrain: Terrain, where: Pose, { luck, child, dog: withDog, color, cheer }: Looks, time: number, size: number): void {
    if (this.count++ >= this.most) return;
    const pose = isClose(size) ? goAround(where) : where;
    const { person, position, turn, euler, scale } = this;
    const { meeting } = pose;
    const beat = time * (1 + luck * 0.5) + luck * 40;
    const ground = pose.doing === 'skating' && meeting ? iceHeight(terrain, meeting) + 0.6 * (isClose(size) ? ICE_LOW : 1) : terrain.height(pose.x, pose.z) + (isClose(size) ? 0.2 : 0.4);
    const s = Math.min(1.45, size);
    const look = lookOf(luck, child, color);
    const way = this.follow(pose, luck, time, (METER * s * look.size) / SCALE);
    const doing = pose.doing === 'walking' && way.runs && isClose(size) ? 'running' : pose.doing;
    // Most of the village is usually outside the picture, and bones take the most time of all.
    if (!sight.has(pose.x, ground, pose.z)) return;
    position.set(pose.x * SCALE, ground * SCALE, pose.z * SCALE);
    // Not all in the same picture.
    if (!way.bones || (this.picture + look.id) % everyNth(position.distanceTo(sight.eye) / (METER * s)) === 0) {
      const joints = walk(doing, beat, way.meters, luck, cheer);
      if (child) joints.skull = CHILD;
      writeBones(joints, bodies().rest(look.body), (way.bones ??= new Float32Array(BONE_NUMBERS)), 0);
    }
    this.persons.add(person.compose(position, turn.setFromEuler(euler.set(0, pose.face, 0)), scale.setScalar(METER * s)), null, look, way.bones);
    if (!withDog) return;
    // On their left, a step ahead.
    const trots = pose.doing === 'walking' || pose.doing === 'running' ? Math.abs(Math.cos(beat * 11)) * 0.0025 : 0;
    const [x, z] = [pose.x + (Math.cos(pose.face) * 4 + Math.sin(pose.face) * 2) * s, pose.z + (-Math.sin(pose.face) * 4 + Math.cos(pose.face) * 2) * s];
    position.set(x * SCALE, (terrain.height(x, z) + 0.4) * SCALE + trots * 1.5 * s, z * SCALE);
    person.compose(position, turn.setFromEuler(euler.set(0, pose.face + Math.sin(beat * 2) * 0.12, 0)), scale.setScalar(s));
    this.dogs.setMatrixAt(this.dogs.count, person);
    this.dogs.setColorAt(this.dogs.count++, this.color.set(DOGS[Math.floor(luck * 613) % DOGS.length]));
  }

  /** How far someone has gone since the last picture. `meter` is how many meters of the world one of theirs is. */
  private follow({ x, z, doing }: Pose, luck: number, time: number, meter: number): Way {
    let way = this.ways.get(luck);
    if (!way) this.ways.set(luck, (way = { x, z, time, meters: luck * 7, speed: 0, runs: false, seen: 0, bones: null }));
    const passed = time - way.time;
    if (passed > 0) {
      const speed = Math.hypot(x - way.x, z - way.z) / meter / passed;
      // Whoever appears somewhere else didn't walk there.
      if (passed < 1 && speed < 40) {
        way.speed += (speed - way.speed) * Math.min(1, passed * 6);
        way.runs = way.speed > (way.runs ? RUNS.until : RUNS.from);
        const gait = doing === 'skating' ? 'skating' : doing === 'running' || way.runs ? 'running' : 'walking';
        way.meters += Math.min(speed, STRIDE[gait] * FASTEST[gait]) * passed;
      }
      [way.x, way.z, way.time] = [x, z, time];
    } else if (passed < 0) way.time = time;
    way.seen = this.picture;
    return way;
  }

  end(): void {
    this.persons.end();
    if (this.ways.size > this.count + 50) for (const [who, { seen }] of this.ways) if (seen < this.picture) this.ways.delete(who);
    this.dogs.visible = this.dogs.count > 0;
    this.dogs.instanceMatrix.needsUpdate = true;
    if (this.dogs.instanceColor) this.dogs.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    this.persons.dispose();
    this.dogs.dispose();
  }
}
