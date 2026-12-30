import * as THREE from 'three';
import { type Track, trackAt } from '../sim/track';
import { Carver } from '../people/carving';
import { strideAt } from '../people/legs';
import { STRIDE } from '../data/trail';
import { player, Riders, type Stance } from './riders';
import { LIFE } from './skiers';
import { ABOVE } from './slopes';
import type { Terrain } from '../sim/terrain';
import { SCALE } from './world';
import { mark } from './solids';

/** Seconds a ghost stays after its finish. */
const STAY = 1.5;

/** Somebody's earlier run, skiing along see-through: the player's own best one, or a rival's. */
export class Ghost {
  readonly group = new THREE.Group();
  private readonly riders: Riders;
  private readonly carver = new Carver();
  private low = 0.25;

  constructor(
    private readonly terrain: Terrain,
    readonly name: string,
    private readonly track: Track,
    /** Seconds it takes them, which may be more or less than the track did. */
    private readonly total: number,
    readonly tint: number,
    /** Whether they are on a cross-country trail. */
    private readonly nordic = false,
  ) {
    this.riders = new Riders(1, tint);
    this.group.add(...this.riders.all);
    mark(this.group, 'soft');
  }

  /** `time` is that of the race. Returns where the name goes, or null while there is nothing to see. */
  update(time: number, me: { x: number; z: number }, seconds: number): THREE.Vector3 | null {
    this.riders.begin();
    if (time <= 0 || time > this.total + STAY) {
      this.riders.end();
      return null;
    }
    const now = trackAt(this.track, time, this.total);
    const before = trackAt(this.track, Math.max(0, time - 0.1), this.total);
    const speed = Math.hypot(now.x - before.x, now.z - before.z) / 0.1;
    const near = 1 - Math.exp(-seconds * 12);
    const way = Math.atan2(now.x - before.x, now.z - before.z);
    const drift = speed > 1 ? Math.atan2(Math.sin(way - now.heading), Math.cos(way - now.heading)) : 0;
    const carve = this.carver.step({ edge: now.edge, speed, drift, air: !!now.air, tucked: now.low > 0.8, gate: Infinity }, seconds);
    this.low += (now.low - this.low) * near;
    const away = Math.hypot(now.x - me.x, now.z - me.z);
    // Never in the way of the player's own view.
    const shown = Math.min(1, Math.max(0, (away - 1.2) / 3.5)) * Math.min(1, Math.max(0, (this.total + STAY - time) / STAY));
    this.riders.shown = 0.12 + shown * 0.6;
    if (shown > 0.02) {
      const d = 3;
      const [sx, sz] = [Math.sin(now.heading) * d, Math.cos(now.heading) * d];
      const pitch = now.air ? 0 : Math.atan2(this.terrain.height(now.x - sx, now.z - sz) - this.terrain.height(now.x + sx, now.z + sz), 2 * d);
      const matrix = new THREE.Matrix4().compose(
        new THREE.Vector3(now.x, now.y + ABOVE.close + 0.05, now.z).multiplyScalar(SCALE),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, now.heading, 0, 'YXZ')),
        new THREE.Vector3().setScalar(LIFE),
      );
      const white = new THREE.Color(0xffffff);
      const tucks = Math.min(1, Math.max(0, (this.low - 0.3) / 0.6));
      const stance: Stance = this.nordic
        ? { gear: 'nordic', low: tucks, lean: carve.lean * 0.6, time, stride: { ...strideAt(time / STRIDE.beat), much: (1 - tucks) * Math.min(1, speed / 2) } }
        : { gear: 'skis', low: this.low, lean: carve.lean, carve, air: now.air ? 1 : 0, time };
      this.riders.add(matrix, stance, { ...player({ ski: 0, board: 0, nordic: this.nordic }), jacket: white, trousers: white, helmet: white, boot: white, pole: white });
    }
    this.riders.end();
    return shown > 0.3 ? new THREE.Vector3(now.x, now.y + 2.7, now.z).multiplyScalar(SCALE) : null;
  }

  end(): void {
    this.group.removeFromParent();
    this.riders.dispose();
  }
}
