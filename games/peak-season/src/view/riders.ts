import * as THREE from 'three';
import { bodies } from '../people/bodies';
import type { Look } from '../people/looks';
import { Persons } from '../people/persons';
import { solve, type Stance } from '../people/pose';
import { near } from './grain';

export type { Stance };
export { type Clothes, type Look, lookFor as clothesFor, player } from '../people/looks';

/** Skiers and snowboarders, for looking at them from close by. Every frame: `begin`, `add` for each, `end`. */
export class Riders {
  private readonly persons: Persons;
  private readonly eye = new THREE.Vector3();

  /** With a `tint` they are see-through, in one color. If there are more than `most`, the closest are drawn. */
  constructor(most: number, tint?: number) {
    this.persons = new Persons(bodies(), most, { tint });
  }

  /** Everything to put into the picture. */
  get all(): THREE.Object3D[] {
    return [this.persons.group];
  }
  /** How well a ghost can be seen, 0 to 1. */
  set shown(part: number) {
    this.persons.shown = part;
  }

  begin(): void {
    // Where the camera was in the last picture.
    this.persons.begin(this.eye.set(near.value.x, near.value.y, near.value.z));
  }
  /** `root` puts them into the world; it also turns meters into units. */
  add(root: THREE.Matrix4, stance: Stance, look: Look): void {
    this.persons.add(root, solve(stance), look);
  }
  /** A ski that came off, with its binding. */
  ski(root: THREE.Matrix4, look: Look): void {
    this.persons.add(root, null, look);
  }
  end(): void {
    this.persons.end();
  }
  dispose(): void {
    this.persons.dispose();
  }
}
