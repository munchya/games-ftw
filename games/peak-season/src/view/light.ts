import * as THREE from 'three';
import type { Heaven } from './heaven';

/** What the player chose. `auto` starts high, and goes to simple where the computer is too slow for it. */
export type Graphics = 'auto' | 'high' | 'simple';

/** A picture took this many milliseconds too long, and so many slow ones have to come together. */
const SLOW = { over: 21, count: 25 };
/** The fewest pixels for a point of the screen. */
const LEAST = 0.8;
/** Watches how long pictures take, and says what to leave out. */
export class Pace {
  private slow = 0;
  private simple = false;

  /** `sharp` is how many pixels there are for a point of the screen. It never gets below `least`. Only with `may` does it go to simple. */
  constructor(public sharp: number, private readonly may: boolean, private readonly least = 1) {}

  step(milliseconds: number): 'keep' | 'fewer pixels' | 'simple' {
    // Somebody looked at something else for a while.
    if (milliseconds > 200) return 'keep';
    this.slow = Math.max(0, this.slow + (milliseconds > SLOW.over ? 1 : -0.5));
    if (this.slow < SLOW.count) return 'keep';
    this.slow = 0;
    if (this.sharp > this.least) {
      this.sharp = Math.max(this.least, this.sharp - 0.25);
      return 'fewer pixels';
    }
    if (this.simple && this.sharp > LEAST) {
      this.sharp = LEAST;
      return 'fewer pixels';
    }
    if (!this.may || this.simple) return 'keep';
    this.simple = true;
    return 'simple';
  }
}

/** What the light of the sky depends on: where the sun is, and how pink, golden, gray and dark everything is. */
export interface SkyLook {
  x: number;
  y: number;
  z: number;
  dawn: number;
  dusk: number;
  gray: number;
  dark: number;
}
/** Takes pictures of the whole sky, whose light then falls on everything. */
export class SkyLight {
  private readonly room = new THREE.Scene();
  private readonly snow = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.BackSide });
  private readonly pmrem: THREE.PMREMGenerator;
  private target: THREE.WebGLRenderTarget | null = null;
  private before: SkyLook | null = null;

  constructor(renderer: THREE.WebGLRenderer) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    // Below the horizon there is bright snow.
    this.room.add(new THREE.Mesh(new THREE.SphereGeometry(50, 24, 12, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), this.snow));
  }

  /** Whether anybody could see that the light changed. */
  static differs(before: SkyLook | null, now: SkyLook): boolean {
    if (!before) return true;
    if (Math.hypot(now.x - before.x, now.y - before.y, now.z - before.z) > 0.04) return true;
    return (['dawn', 'dusk', 'gray', 'dark'] as const).some(k => Math.abs(now[k] - before[k]) > 0.04);
  }

  /** The graphics card lost its pictures, for example while the computer slept. */
  forget(): void {
    this.before = null;
  }

  /** The light of the sky as it is now. `ground` is the color of the snow. */
  now(heaven: Heaven, look: SkyLook, ground: THREE.Color): THREE.Texture {
    if (this.target && !SkyLight.differs(this.before, look)) return this.target.texture;
    this.before = look;
    const { mesh } = heaven;
    const [parent, visible, at] = [mesh.parent, mesh.visible, mesh.position.clone()];
    this.room.add(mesh);
    mesh.visible = true;
    mesh.position.set(0, 0, 0);
    this.snow.color.copy(ground);
    const old = this.target;
    this.target = this.pmrem.fromScene(this.room, 0.01, 0.1, 200);
    old?.dispose();
    mesh.position.copy(at);
    mesh.visible = visible;
    if (parent) parent.add(mesh);
    else mesh.removeFromParent();
    return this.target.texture;
  }
}

