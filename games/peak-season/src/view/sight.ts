import * as THREE from 'three';
import { SCALE } from './world';

/** Units around the picture in which people are still worked out: they have width, dogs and shadows, and the map may move on. */
const AROUND = 0.8;
/** Where the camera is, and what it sees. Until the first picture everything counts as seen. */
class Sight {
  readonly eye = new THREE.Vector3();
  private readonly frustum = new THREE.Frustum();
  private readonly matrix = new THREE.Matrix4();
  private all = true;

  /** `all` is for pictures that need everybody, because their shadows are drawn anew. */
  look(camera: THREE.PerspectiveCamera, all: boolean): void {
    this.all = all;
    camera.updateMatrixWorld();
    this.eye.copy(camera.position);
    this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  }

  /** Whether someone there can be in the picture, in meters. */
  has(x: number, height: number, z: number): boolean {
    if (this.all) return true;
    return this.frustum.planes.every(({ normal: n, constant }) => (n.x * x + n.y * height + n.z * z) * SCALE + constant > -AROUND);
  }
}
export const sight = new Sight();

/** From so many meters of their own size on, people only move in every second or fourth picture. Nobody can see that. */
const CALM = { second: 170, fourth: 420 };
/** In how many pictures someone that far away moves once. */
export const everyNth = (meters: number): number => (meters < CALM.second ? 1 : meters < CALM.fourth ? 2 : 4);
