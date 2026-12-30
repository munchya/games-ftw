import * as THREE from 'three';
import { strideAt } from '../people/legs';
import type { Rival } from '../sim/rivals';
import { along, type PathPoint } from '../sim/slope';
import { beside } from '../sim/stride';
import type { Terrain } from '../sim/terrain';
import { clothesFor, type Look, nordic, type Riders } from './riders';
import { LIFE } from './skiers';
import { ABOVE } from './slopes';
import { SCALE } from './world';

/** What a racer wears, the same on the trail and on the podium. */
export function suitOf(name: string, i: number): Look {
  return { ...nordic(clothesFor([...name].reduce((sum, c) => sum * 31 + c.charCodeAt(0), 7) % 997)), bib: i % 3 };
}

/** Where someone is on a course, right in their tracks. */
export const spotOf = (path: PathPoint[], { at, aside }: { at: number; aside: number }): { x: number; z: number } => beside(d => along(path, at + d), aside);

/** Racers on a trail, as real as the player. */
export class RivalView {
  /** How far each of them crouches. */
  private readonly low = new Map<number, number>();

  constructor(private readonly terrain: Terrain, private readonly path: PathPoint[], private readonly suits: ReadonlyMap<number, Look>) {}

  draw(riders: Riders, rivals: readonly Rival[], clock: number, seconds: number): void {
    const { terrain, path } = this;
    for (const one of rivals) {
      const { at, aside, speed, drift, climb, strokes, id } = one;
      const { x, z } = spotOf(path, one);
      const way = (d: number) => {
        const [a, b] = [spotOf(path, { at: at + d - 3, aside }), spotOf(path, { at: at + d + 3, aside })];
        return Math.atan2(b.x - a.x, b.z - a.z);
      };
      const angle = way(0) - Math.atan2(drift, Math.max(1.5, speed));
      const [dx, dz] = [Math.sin(angle) * 3, Math.cos(angle) * 3];
      const pitch = Math.atan2(terrain.height(x - dx, z - dz) - terrain.height(x + dx, z + dz), 6);
      const down = one.time === null && climb < -0.025 && speed > 7 ? 1 : 0;
      const low = (this.low.get(id) ?? 0) + (down - (this.low.get(id) ?? 0)) * (1 - Math.exp(-seconds * 3));
      this.low.set(id, low);
      const turn = way(5) - way(-5);
      const bend = Math.atan2(Math.sin(turn), Math.cos(turn)) / 10;
      const matrix = new THREE.Matrix4().compose(
        new THREE.Vector3(x, terrain.height(x, z) + ABOVE.close + 0.04, z).multiplyScalar(SCALE),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, angle, 0, 'YXZ')),
        new THREE.Vector3().setScalar(LIFE),
      );
      riders.add(matrix, {
        gear: 'nordic', low: low * 0.75, lean: Math.max(-0.35, Math.min(0.35, (-bend * speed * speed) / 9.8)), time: clock + id * 3,
        stride: { ...strideAt(strokes), much: (1 - low) * Math.min(1, speed / 2) }, poling: 0, push: { phase: 2, count: 0, wind: 0, tips: 0 },
      }, this.suits.get(id)!);
    }
  }
}
