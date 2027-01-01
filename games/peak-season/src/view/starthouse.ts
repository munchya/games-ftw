import * as THREE from 'three';
import { START } from '../data/race';
import { type Course, spotOn, startHill } from '../sim/race';
import type { Terrain } from '../sim/terrain';
import { grained } from './grain';
import { banner, clockFace } from './prints';
import { type Look, clothesFor, type Stance } from './riders';
import { ABOVE } from './slopes';
import { bone, box, dispose, merged, SCALE, toy } from './world';
import { mark } from './solids';

const FRAME = 0xd9dee7;
const NAVY = 0x1b3f94;
const RED = 0xcf2338;
/** Meters: half the width of the house, where its roof begins and how high it is. */
const HALF = 1.95;
const EAVES = 3.05;
const RIDGE = 3.95;
/** Meters in front of the boots, and above the snow: a bar across the shins. */
const BAR = { ahead: 0.36, high: 0.46, half: 0.62 };
/** Seconds the bar takes to come to rest. */
const SWING = 1.6;

export interface Person {
  matrix: THREE.Matrix4;
  stance: Stance;
  clothes: Look;
}

/** Meters of piled up snow at a place. */
type Hill = (p: { x: number; z: number }) => number;
/** The place so many meters ahead of the racer and left of them. */
type Spot = (ahead: number, left: number) => { x: number; z: number };

/** The platform and the ramp. */
export function mound(terrain: Terrain, hill: Hill, spot: Spot): THREE.BufferGeometry {
  const { back, ramp, foot } = START;
  const [rows, columns] = [58, 34];
  const position: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= rows; i++) {
    for (let k = 0; k <= columns; k++) {
      const p = spot(-back - 4 + ((ramp + back + 4) * i) / rows, foot - (foot * 2 * k) / columns);
      const high = hill(p);
      // Under the slope where nothing is piled up.
      position.push(p.x * SCALE, (terrain.height(p.x, p.z) + ABOVE.close + (high > 0.01 ? high : -0.05)) * SCALE, p.z * SCALE);
      if (i === 0 || k === 0) continue;
      const [a, b, c, d] = [(i - 1) * (columns + 1) + k - 1, (i - 1) * (columns + 1) + k, i * (columns + 1) + k - 1, i * (columns + 1) + k];
      index.push(a, b, c, b, d, c);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** Where a race begins: a house on a platform of snow, a steep ramp, and the bar that starts the clock. */
export class StartHouse {
  readonly group = new THREE.Group();
  /** The racer who is next, and two people from the race office. */
  readonly people: Person[] = [];
  private readonly wand = new THREE.Mesh(this.bar(), toy);
  private readonly face: ReturnType<typeof clockFace> | null = null;
  private readonly own: { dispose(): void }[] = [];
  private open: number | null = null;

  /** `close` is for someone who starts there; otherwise it is made to be seen from above. */
  constructor(terrain: Terrain, course: Course, close: boolean) {
    const from = spotOn(course.path, course.start, course.line(course.start));
    const to = spotOn(course.path, course.start + 9, course.line(course.start + 9));
    const facing = Math.atan2(to.x - from.x, to.z - from.z);
    const [fx, fz] = [Math.sin(facing), Math.cos(facing)];
    const hill = startHill(course, terrain);
    /** A spot `ahead` of the racer and `left` of them. */
    const spot = (ahead: number, left: number) => ({ x: from.x + fx * ahead + fz * left, z: from.z + fz * ahead - fx * left });
    const ground = (p: { x: number; z: number }) => terrain.height(p.x, p.z) + (close ? ABOVE.close + hill(p) : ABOVE.far);
    const level = ground(from);

    const house = new THREE.Group();
    house.position.set(from.x, level, from.z).multiplyScalar(SCALE);
    house.rotation.y = facing;
    house.scale.setScalar(SCALE * (close ? 1 : 2.6));
    const walls = new THREE.Mesh(this.house(), toy);
    walls.castShadow = walls.receiveShadow = true;
    house.add(walls);
    const board = (text: string, ink: string, turn: number, z: number) => {
      const map = banner(text, ink, '#ffffff');
      const material = new THREE.MeshStandardMaterial({ map, roughness: 0.8 });
      this.own.push(map, material);
      const cloth = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, HALF / 4), material);
      cloth.position.set(0, EAVES + 0.2, z);
      cloth.rotation.y = turn;
      house.add(cloth);
    };
    // Facing the valley. From behind, it would be in the way of the countdown.
    board('START', '#cf2338', 0, START.front - 0.1);
    this.group.add(house);
    if (!close) return;

    this.wand.position.set(BAR.half, BAR.high, BAR.ahead);
    this.wand.castShadow = true;
    // It opens by itself.
    house.add(mark(this.wand, 'soft'));

    const face = (this.face = clockFace());
    const lit = new THREE.MeshBasicMaterial({ map: face.map });
    this.own.push(face.map, lit);
    const clock = new THREE.Group();
    const at = spot(4.2, -2.5);
    clock.position.set(at.x, ground(at), at.z).multiplyScalar(SCALE);
    clock.rotation.y = facing + Math.PI - 0.32;
    clock.scale.setScalar(SCALE);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.46), lit);
    screen.position.set(0, 1.62, 0.085);
    const stand = new THREE.Mesh(merged(box(1.02, 0.56, 0.16, 0, 1.62, 0, 0x1a1f2e), bone([0, -0.4, 0], [0, 1.4, 0], 0.045, 0.045, FRAME, 10)), toy);
    stand.castShadow = true;
    clock.add(stand, screen);
    this.group.add(clock);

    this.group.add(this.snow(terrain, hill, spot));

    const person = (ahead: number, left: number, turn: number, id: number, more: Partial<Look>, stance: Partial<Stance>) => {
      const p = spot(ahead, left);
      const matrix = new THREE.Matrix4().compose(new THREE.Vector3(p.x, ground(p) + 0.03, p.z).multiplyScalar(SCALE), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), facing + turn), new THREE.Vector3().setScalar(SCALE));
      this.people.push({ matrix, stance: { gear: 'skis', low: -0.3, lean: 0, ...stance }, clothes: { ...clothesFor(id), ...more } });
    };
    person(-1.5, 3.1, 0.25, 11, { bib: 1, long: 1.65 }, { low: 0.3 });
    person(1.3, 2.75, -1.9, 26, {}, {});
    person(2.2, -3.6, 1.2, 40, {}, {});
  }

  /** Posts, rails, low walls and a pitched roof with snow on it. */
  private house(): THREE.BufferGeometry {
    const [back, front] = [-START.back + 0.4, START.front - 0.15];
    const [middle, deep] = [(back + front) / 2, front - back];
    const wide = Math.hypot(HALF + 0.35, RIDGE - EAVES);
    const slant = Math.atan2(RIDGE - EAVES, HALF + 0.35);
    const slab = (side: number, thick: number, above: number, long: number, part: number, hex: number) =>
      box(wide * part, thick, long, 0, 0, 0, hex).rotateZ(-side * slant).translate(side * ((HALF + 0.35) / 2) + side * Math.sin(slant) * above, (EAVES + RIDGE) / 2 + Math.cos(slant) * above, middle);
    return merged(
      ...[-1, 1].flatMap(x => [
        ...[back, front].map(z => bone([x * HALF, -1.6, z], [x * HALF, EAVES + 0.1, z], 0.055, 0.055, FRAME, 10)),
        ...[0.14, 1.12].map(y => bone([x * HALF, y, back], [x * HALF, y, front], 0.035, 0.035, FRAME, 8)),
        // Three fields of canvas, like on the fences around a race.
        ...[0, 1, 2].map(i => box(0.03, 0.9, deep / 3, x * HALF, 0.63, back + (deep * (i + 0.5)) / 3, i === 1 ? 0xf4f6fa : NAVY)),
        bone([x * HALF, EAVES, back], [x * HALF, EAVES, front], 0.045, 0.045, FRAME, 8),
        ...[back, front].map(z => bone([x * HALF, EAVES, z], [0, RIDGE, z], 0.04, 0.04, FRAME, 8)),
        slab(x, 0.05, 0.03, deep + 0.7, 1, NAVY), slab(x, 0.14, 0.12, deep + 0.6, 0.94, 0xf7fbff),
        // The posts that hold the bar, with the switch in one of them.
        box(0.07, 0.75, 0.07, x * (BAR.half + 0.05), 0.2, BAR.ahead, x > 0 ? RED : FRAME),
      ]),
      ...[back, front].map(z => bone([-HALF, EAVES, z], [HALF, EAVES, z], 0.04, 0.04, FRAME, 8)),
      bone([0, RIDGE + 0.02, back - 0.34], [0, RIDGE + 0.02, front + 0.34], 0.06, 0.06, NAVY, 8),
      box(0.16, 0.2, 0.12, BAR.half + 0.09, BAR.high, BAR.ahead, 0xf2c200),
    );
  }

  /** Reaches from its hinge on the left across to the other post. */
  private bar(): THREE.BufferGeometry {
    const long = BAR.half * 2 - 0.05;
    return merged(...Array.from({ length: 6 }, (_, i) => bone([(-long * i) / 6, 0, 0], [(-long * (i + 1)) / 6, 0, 0], 0.014, 0.014, i % 2 ? 0xffffff : RED, 8)));
  }

  private snow(terrain: Terrain, hill: Hill, spot: Spot): THREE.Mesh {
    const geometry = mound(terrain, hill, spot);
    const material = grained(new THREE.MeshStandardMaterial({ color: 0xf4f8ff, roughness: 0.95, side: THREE.DoubleSide }), { name: 'starthill', look: 'snow', amount: 0.5 });
    this.own.push(material);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    // Skis stand on it.
    return mark(mesh, 'soft');
  }

  /** The seconds left, or null once the race is on. */
  show(wait: number | null): void {
    this.face?.write(wait === null || wait <= 0 ? 'GO' : `${Math.ceil(wait)}`, wait === null || wait <= 0);
  }

  /** The racer goes through the bar. */
  leave(): void {
    this.open ??= 0;
  }

  update(seconds: number): void {
    if (this.open === null || this.open > SWING) return;
    this.open += seconds;
    // Thrown open, and it stays there.
    this.wand.rotation.y = -1.45 + 1.45 * Math.exp(-this.open * 9) * Math.cos(this.open * 11);
  }

  end(): void {
    dispose(this.group);
    for (const thing of this.own) thing.dispose();
  }
}
