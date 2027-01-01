import * as THREE from 'three';
import type { GroupId } from '../data/groups';
import { clothesFor, type Look } from './riders';
import { bone, box, merged, soft } from './world';

/** Most stars and flashes drawn at once. */
const MOST = 240;
const GOLD = new THREE.Color(0xffc21a);
const WHITE = new THREE.Color(0xf7f9fc);
const BLACK = new THREE.Color(0x15171c);
const GRAY = new THREE.Color(0x3a3e48);
/** On the map, clothes other than the jacket follow from a number. This one gives white trousers with a golden helmet. */
const DRESS = 27;

/** A camera flashes this often, in seconds, and stays bright this long. */
export const FLASH = { every: 1.6, lasts: 0.16 };
/** How bright the camera of this photographer is now, 0 to 1. Every camera has its own moments. */
export function flash(id: number, time: number): number {
  const every = FLASH.every * (1 + ((id * 0.61803) % 1) * 0.8);
  const since = (time + id * 0.737) % every;
  return since < FLASH.lasts ? 1 - since / FLASH.lasts : 0;
}

type Known = { id: number; group?: GroupId };
export const famous = (guest: Known): boolean => guest.group === 'star';

/** Clothes for a guest (0) or somebody who came along: celebrities wear gold, and photographers in black follow them. */
export function dress(guest: Known, i = 0): Look {
  const id = guest.id * 5 + i;
  const usual = clothesFor(id);
  if (!famous(guest)) return usual;
  return i === 0 ? { ...usual, gold: true, style: 0, second: WHITE, jacket: GOLD, trousers: WHITE, helmet: GOLD, boot: WHITE, pole: GOLD } : { ...usual, style: 2, second: GRAY, jacket: BLACK, trousers: BLACK, helmet: BLACK, boot: BLACK, pole: BLACK };
}

function star(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const [r, a] = [i % 2 ? 0.45 : 1, (i / 10) * Math.PI * 2];
    shape[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r);
  }
  return new THREE.ExtrudeGeometry(shape, { depth: 0.3, bevelEnabled: false }).translate(0, 0, -0.15);
}
/** Rays to all sides, so that it looks the same from everywhere. They are blue, because white can't be seen in front of snow. */
function sparkle(): THREE.BufferGeometry {
  const part = (x: number, y: number, z: number, color: number): THREE.BufferGeometry => {
    const g = new THREE.OctahedronGeometry(1).scale(x, y, z);
    const { r, g: green, b } = new THREE.Color(color);
    return g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => [r, green, b]).flat(), 3));
  };
  return merged(part(1, 0.24, 0.24, 0x2fa8ff), part(0.24, 1, 0.24, 0x2fa8ff), part(0.24, 0.24, 1, 0x2fa8ff), part(0.38, 0.38, 0.38, 0xffffff));
}

/** The camera of a photographer, with a long lens and a flash, on its strap around the neck. In meters, facing +z. */
export const camera = (strap = true): THREE.BufferGeometry => merged(
  soft(0.15, 0.1, 0.07, 0, 0, 0, 0x15171c, 0.35), soft(0.07, 0.045, 0.06, 0, 0.065, 0, 0x15171c, 0.4), box(0.05, 0.028, 0.006, 0, 0.068, 0.03, 0xe9edf2), box(0.045, 0.012, 0.02, -0.045, 0.054, 0, 0xb4bcc9),
  bone([0, -0.004, 0.03], [0, -0.004, 0.1], 0.04, 0.036, 0x1d2027, 16), bone([0, -0.004, 0.1], [0, -0.004, 0.17], 0.043, 0.047, 0xdedcd2, 16), bone([0, -0.004, 0.168], [0, -0.004, 0.172], 0.04, 0.04, 0x1a2c4a, 16),
  ...(strap ? [-1, 1] : []).map(x => bone([x * 0.074, 0.03, 0], [x * 0.09, 0.3, -0.05], 0.006, 0.006, 0xc4242c, 5)),
);

/** What makes celebrities easy to find: a golden star over them, and the flashes of cameras around them. */
export class Fame {
  readonly group = new THREE.Group();
  private readonly stars = new THREE.InstancedMesh(star(), new THREE.MeshStandardMaterial({ color: GOLD, emissive: 0xffa800, emissiveIntensity: 0.55, roughness: 0.35 }), MOST);
  private readonly flashes = new THREE.InstancedMesh(sparkle(), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), MOST);
  private readonly cameras = new THREE.InstancedMesh(camera(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 }), MOST);
  private readonly matrix = new THREE.Matrix4();
  private readonly turn = new THREE.Quaternion();
  private time = 0;
  /** Flashing lights are left out for everyone who asked for less movement. */
  private readonly calm = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor() {
    this.cameras.castShadow = true;
    for (const mesh of [this.stars, this.flashes, this.cameras]) {
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.group.add(mesh);
    }
  }

  /** `time` is in real seconds, so cameras don't flash faster when the game does. */
  begin(time: number): void {
    this.time = time;
    this.stars.count = this.flashes.count = this.cameras.count = 0;
  }

  /** The star over a celebrity: `up` is how high over their feet, `size` how large. */
  star(at: THREE.Vector3, id: number, up: number, size: number): void {
    if (this.stars.count >= MOST) return;
    const { matrix, turn } = this;
    turn.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, this.time * 1.6 + id);
    matrix.compose(new THREE.Vector3(at.x, at.y + up, at.z), turn, new THREE.Vector3().setScalar(size));
    this.stars.setMatrixAt(this.stars.count++, matrix);
  }

  /** A celebrity on the map, where people are drawn `size` large. */
  mark(at: THREE.Vector3, id: number, size: number): void {
    this.star(at, id, 0.17 * size, 0.05 * size);
    for (const k of [0, 1]) {
      const way = id * 2.4 + k * 2.6;
      this.shoot(new THREE.Vector3(at.x + Math.sin(way) * 0.09 * size, at.y + 0.11 * size, at.z + Math.cos(way) * 0.09 * size), id * 5 + k + 1, 0.1 * size);
    }
  }

  /** Somebody close by who takes pictures: `chest` is where their camera hangs. */
  photographer(chest: THREE.Matrix4, id: number, size: number): void {
    if (this.cameras.count < MOST) this.cameras.setMatrixAt(this.cameras.count++, chest);
    this.shoot(new THREE.Vector3(0, 0.07, 0.06).applyMatrix4(chest), id, size);
  }

  /** The flash of a photographer, which is dark most of the time. */
  shoot(at: THREE.Vector3, id: number, size: number): void {
    const bright = this.calm ? 0 : flash(id, this.time);
    if (bright <= 0 || this.flashes.count >= MOST) return;
    const s = size * (0.35 + 0.65 * bright);
    this.flashes.setMatrixAt(this.flashes.count++, this.matrix.makeScale(s, s, s).setPosition(at));
  }

  end(): void {
    for (const mesh of [this.stars, this.flashes, this.cameras]) {
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
}

/** The color of a jacket on the map, and the number that decides on everything else they wear. `id` is that number for everyone else. */
export function outfit(guest: Known & { lane: number }, plain: number, color: THREE.Color, id: number, i = 0): [THREE.Color, number] {
  if (famous(guest)) return i === 0 ? [color.copy(GOLD), DRESS] : [color.copy(BLACK), id];
  // Small differences, so a crowd isn't made of copies.
  return [color.set(plain).offsetHSL(guest.lane * 0.045, 0, guest.lane * 0.09), id];
}
