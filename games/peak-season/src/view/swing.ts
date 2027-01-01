import * as THREE from 'three';
import { smooth } from './crew';

interface Shot {
  eye: THREE.Vector3;
  aim: THREE.Vector3;
  roll: number;
  wide: number;
}

/** Leads the camera from one way of looking at somebody to another one, in a bow around them instead of a cut. */
export class Swing {
  private from: { eye: THREE.Vector3; aim: THREE.Vector3; roll: number; wide: number } | null = null;
  private last: Shot | null = null;
  private done = 0;
  private seconds = 1;
  /** How far around them it goes. It keeps its direction, even when they turn on the way. */
  private around: number | null = null;

  /** From now on the picture moves over to the new way of looking. */
  begin(seconds: number, around: THREE.Vector3): void {
    if (!this.last) return;
    this.from = { ...this.last, eye: this.last.eye.clone().sub(around), aim: this.last.aim.clone().sub(around) };
    [this.done, this.seconds, this.around] = [0, seconds, null];
  }

  step(shot: Shot, around: THREE.Vector3, seconds: number): Shot {
    this.done += seconds;
    const f = smooth(this.done / this.seconds);
    const { from } = this;
    if (from && f < 1) {
      const to = shot.eye.clone().sub(around);
      const [a, b] = [Math.atan2(from.eye.x, from.eye.z), Math.atan2(to.x, to.z)];
      const near = this.around ?? 0;
      this.around = near + Math.atan2(Math.sin(b - a - near), Math.cos(b - a - near));
      const angle = a + this.around * f;
      const mix = (p: number, q: number) => p + (q - p) * f;
      const far = mix(Math.hypot(from.eye.x, from.eye.z), Math.hypot(to.x, to.z));
      shot = {
        eye: new THREE.Vector3(Math.sin(angle) * far, mix(from.eye.y, to.y), Math.cos(angle) * far).add(around),
        aim: from.aim.clone().lerp(shot.aim.clone().sub(around), f).add(around),
        roll: mix(from.roll, shot.roll), wide: mix(from.wide, shot.wide),
      };
    }
    this.last = { ...shot, eye: shot.eye.clone(), aim: shot.aim.clone() };
    return shot;
  }
}
