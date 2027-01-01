import * as THREE from 'three';
import { closest } from '../sim/network';
import type { Stance } from '../people/pose';
import type { LiftState } from '../sim/resort';
import type { Terrain } from '../sim/terrain';
import { Crowd, FIGURES, MAP } from './figures';
import type { LiftViews } from './lifts';
import { aboard, type CloseUp, glide, LIFE } from './skiers';
import { ABOVE } from './slopes';
import { SCALE } from './world';

/** Meters within which people have joints, next to the player. */
export const JOINTED = 170;
export const smooth = (v: number): number => {
  const f = Math.min(1, Math.max(0, v));
  return f * f * (3 - 2 * f);
};

/** People who work on the slopes: how they stand on the snow and sit on lifts, on the map and close up. */
export abstract class CrewView {
  readonly group = new THREE.Group();
  /** Where the first of each pair or class was drawn, for clicking on them. */
  readonly drawn = new Map<number, THREE.Vector3>();
  protected readonly skiing: Crowd;
  protected readonly standing: Crowd;
  protected readonly sitting: Crowd;
  protected close: CloseUp | null = null;
  protected size = 1;

  constructor(protected readonly terrain: Terrain, most: number) {
    [this.skiing, this.standing, this.sitting] = [new Crowd(FIGURES.ski, most), new Crowd(FIGURES.stand, most), new Crowd(FIGURES.sit, most)];
    this.group.add(...this.crowds.flatMap(c => c.meshes));
  }

  protected get crowds(): Crowd[] {
    return [this.skiing, this.standing, this.sitting];
  }
  /** Units to a meter of a person, and how many meters of the mountain that is. */
  protected get unit(): number {
    return this.close ? LIFE : MAP * this.size;
  }
  protected get large(): number {
    return this.unit / SCALE;
  }

  /** Nobody crosses a slope while there is a race on it. */
  protected away(x: number, z: number): boolean {
    const { close } = this;
    return close?.alone === true && close.slope !== null && closest(close.slope.path, { x, z }).away < close.slope.width / 2 + 5;
  }

  protected ground(x: number, z: number): number {
    return this.terrain.height(x, z) + (this.close ? ABOVE.close : 1.8);
  }

  /** Stands on the snow, facing `angle`, and tipped as the ground is. */
  protected stand(x: number, z: number, angle: number, roll = 0, tipped = true): THREE.Matrix4 {
    const { terrain } = this;
    const [dx, dz] = [Math.sin(angle) * 4, Math.cos(angle) * 4];
    const pitch = tipped ? Math.atan2(terrain.height(x - dx, z - dz) - terrain.height(x + dx, z + dz), 8) : 0;
    return new THREE.Matrix4().compose(new THREE.Vector3(x, this.ground(x, z), z).multiplyScalar(SCALE), new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, angle, roll, 'YXZ')), new THREE.Vector3().setScalar(this.unit));
  }

  /** On a lift, `done` meters from where they got on. Null inside a cabin on the map, or where there is no seat left. */
  protected seated(lift: LiftState, done: number, down: boolean, lifts: LiftViews, taken: Map<string, number>): { root: THREE.Matrix4; sits: boolean; rest: Pick<Stance, 'sit' | 'lost' | 'rest'> } | null {
    const { close } = this;
    const model = lifts.models.get(lift.id);
    const clock = close ? glide(close, lift) : lift.clock;
    let seat = model?.seat(done, down, clock, taken);
    // Where somebody sits already, they take one of the next chairs.
    for (let k = 1; model && seat?.full && lift.type !== 'gondola' && k < 6 && done > k * model.spacing; k++) seat = model.seat(done - k * model.spacing, down, clock, taken);
    if (!seat || (lift.type === 'gondola' && !close) || (close && seat.full)) return null;
    const at = { x: seat.at.x / SCALE, z: seat.at.z / SCALE };
    const root = close
      ? aboard(seat, seat.floor ?? this.terrain.height(at.x, at.z) + 0.1, Math.atan2(lift.rise, lift.length))
      : new THREE.Matrix4().compose(seat.at, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, seat.turn, seat.sway, 'YXZ')), new THREE.Vector3().setScalar(MAP * Math.min(this.size, seat.sits ? seat.size : this.size)));
    return { root, sits: seat.sits, rest: { sit: seat.sit ?? 0, rest: seat.rest, ...(seat.inside ? { lost: [true, true] } : {}) } };
  }
}
