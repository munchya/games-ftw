import * as THREE from 'three';

/** Fewer copies than this are not worth looking at one by one. */
const FEW = 20;
/** Half the height of the picture is 1: what is smaller than this is not even a dot. */
const DOT = 0.0013;

interface Sifted {
  mesh: THREE.InstancedMesh;
  /** The middle of every copy in the world, and how far it reaches. */
  balls: Float32Array;
  /** How the mesh was when those were worked out. */
  was: { version: number; count: number; world: THREE.Matrix4 };
  /** What the graphics card gets instead. */
  matrix: Float32Array;
  color: Float32Array | null;
  /** How many of them each shadow needs. They come first, and are part of the next ones. */
  shaded: number[];
  before: THREE.Object3D['onBeforeShadow'];
  after: THREE.Object3D['onAfterShadow'];
}

const planes = (camera: THREE.Camera): THREE.Plane[] => new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)).planes;
const inside = (all: readonly THREE.Plane[], x: number, y: number, z: number, r: number): boolean => {
  for (const { normal, constant } of all) if (normal.x * x + normal.y * y + normal.z * z + constant < -r) return false;
  return true;
};
const back = ({ mesh }: Sifted): void => {
  for (const attribute of [mesh.instanceMatrix, mesh.instanceColor]) {
    attribute?.clearUpdateRanges();
    if (attribute) attribute.needsUpdate = true;
  }
};

/**
 * Hundreds of houses, trees and rocks are drawn as copies in one go, also those behind the camera. While skiing that is
 * most of them, so this sorts out the ones in sight before each picture. Nobody else notices: afterwards all are back.
 */
export class Sifter {
  private readonly known = new WeakMap<THREE.InstancedMesh, Sifted>();
  private last: Sifted[] = [];

  /** `shadows` are what the shadows are taken with, from the smallest to the largest. */
  with(scene: THREE.Object3D, camera: THREE.PerspectiveCamera, shadows: readonly THREE.Camera[], draw: () => void): void {
    const all: Sifted[] = [];
    scene.traverseVisible(o => {
      if (o instanceof THREE.InstancedMesh && o.count >= FEW && !o.userData.whole) all.push(this.look(o));
    });
    // Whoever is left alone from now on needs all copies on the graphics card.
    this.last.filter(old => !all.some(({ mesh }) => mesh === old.mesh)).forEach(back);
    const sight = planes(camera);
    const eye = camera.getWorldPosition(new THREE.Vector3());
    const dot = DOT / camera.projectionMatrix.elements[5];
    const boxes = shadows.map(planes);
    const swapped: { sifted: Sifted; matrix: THREE.InstancedMesh['instanceMatrix']['array']; color: THREE.InstancedMesh['instanceMatrix']['array'] | null; count: number }[] = [];
    try {
      for (const sifted of all) {
        const { mesh } = sifted;
        swapped.push({ sifted, matrix: mesh.instanceMatrix.array, color: mesh.instanceColor?.array ?? null, count: mesh.count });
        this.sift(sifted, sight, eye, dot, mesh.castShadow ? boxes : []);
        mesh.onBeforeShadow = (...args) => {
          const which = shadows.indexOf(args[3]);
          if (which >= 0) mesh.count = sifted.shaded[which];
          sifted.before.apply(mesh, args);
        };
        const shown = mesh.count;
        mesh.onAfterShadow = (...args) => {
          mesh.count = shown;
          sifted.after.apply(mesh, args);
        };
      }
      draw();
    } finally {
      for (const { sifted, matrix, color, count } of swapped) {
        const { mesh } = sifted;
        mesh.instanceMatrix.array = matrix;
        if (color) mesh.instanceColor!.array = color;
        mesh.count = count;
        mesh.onBeforeShadow = sifted.before;
        mesh.onAfterShadow = sifted.after;
      }
      this.last = all;
    }
  }

  /** The graphics card gets all copies again. */
  rest(): void {
    for (const sifted of this.last) {
      back(sifted);
      this.known.delete(sifted.mesh);
    }
    this.last = [];
  }

  /** Where all copies are. Works it out again when something changed. */
  private look(mesh: THREE.InstancedMesh): Sifted {
    const { instanceMatrix, instanceColor, matrixWorld } = mesh;
    let sifted = this.known.get(mesh);
    if (sifted && sifted.was.version === instanceMatrix.version && sifted.was.count === mesh.count && sifted.was.world.equals(matrixWorld) && sifted.matrix.length === instanceMatrix.array.length && !!sifted.color === !!instanceColor) return sifted;
    const old = sifted;
    if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
    // Of all copies, so that the ones that are left out now don't change it.
    if (mesh.frustumCulled && !mesh.boundingSphere) mesh.computeBoundingSphere();
    const balls = old && old.balls.length >= mesh.count * 4 ? old.balls : new Float32Array(mesh.count * 4);
    const [matrix, ball] = [new THREE.Matrix4(), new THREE.Sphere()];
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      ball.copy(mesh.geometry.boundingSphere!).applyMatrix4(matrix.premultiply(matrixWorld));
      balls.set([ball.center.x, ball.center.y, ball.center.z, ball.radius], i * 4);
    }
    sifted = {
      mesh,
      balls,
      was: { version: instanceMatrix.version, count: mesh.count, world: matrixWorld.clone() },
      matrix: old && old.matrix.length === instanceMatrix.array.length ? old.matrix : new Float32Array(instanceMatrix.array.length),
      color: instanceColor ? (old?.color?.length === instanceColor.array.length ? old.color : new Float32Array(instanceColor.array.length)) : null,
      shaded: [],
      before: mesh.onBeforeShadow,
      after: mesh.onAfterShadow,
    };
    this.known.set(mesh, sifted);
    return sifted;
  }

  private sift(sifted: Sifted, sight: readonly THREE.Plane[], eye: THREE.Vector3, dot: number, boxes: readonly (readonly THREE.Plane[])[]): void {
    const { mesh, balls, matrix, color, was } = sifted;
    const { instanceMatrix, instanceColor, count } = mesh;
    const [from, tint] = [instanceMatrix.array, instanceColor?.array];
    let n = 0;
    const take = (i: number) => {
      for (let k = 0; k < 16; k++) matrix[n * 16 + k] = from[i * 16 + k];
      if (color) for (let k = 0; k < 3; k++) color[n * 3 + k] = tint![i * 3 + k];
      n++;
    };
    // The smallest shadow that has it, one more for those that are only in sight, or none at all.
    const { length } = boxes;
    if (kinds.length < count) kinds = new Uint8Array(count * 2);
    for (let i = 0; i < count; i++) {
      const [x, y, z, r] = [balls[i * 4], balls[i * 4 + 1], balls[i * 4 + 2], balls[i * 4 + 3]];
      let kind = 0;
      while (kind < length && !inside(boxes[kind], x, y, z, r)) kind++;
      if (kind === length && !(inside(sight, x, y, z, r) && r > dot * Math.hypot(x - eye.x, y - eye.y, z - eye.z))) kind++;
      kinds[i] = kind;
    }
    for (let kind = 0; kind <= length; kind++) {
      for (let i = 0; i < count; i++) if (kinds[i] === kind) take(i);
      if (kind < length) sifted.shaded[kind] = n;
    }
    mesh.count = n;
    for (const [attribute, array, size] of [[instanceMatrix, matrix, 16], [instanceColor, color, 3]] as const) {
      if (!attribute || !array) continue;
      attribute.array = array;
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, Math.max(1, n) * size);
      attribute.needsUpdate = true;
    }
    was.version = instanceMatrix.version;
  }
}
let kinds = new Uint8Array(1024);
