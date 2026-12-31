import * as THREE from 'three';
import { expect, test } from 'vitest';
import { Sifter } from '../src/view/sift';

/** Boxes in a line along x, one unit apart. */
function row(count: number): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshBasicMaterial(), count);
  for (let i = 0; i < count; i++) {
    mesh.setMatrixAt(i, new THREE.Matrix4().setPosition(i, 0, 0));
    mesh.setColorAt(i, new THREE.Color(i / 256, 0, 0));
  }
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  return mesh;
}
const looking = (x: number, far = 400) => {
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, far);
  camera.position.set(x, 0, 5);
  camera.updateMatrixWorld();
  return camera;
};
/** The boxes a pass draws, by where they are. */
const seen = (mesh: THREE.InstancedMesh, count = mesh.count) => Array.from({ length: count }, (_, i) => mesh.instanceMatrix.array[i * 16 + 12]).sort((a, b) => a - b);
const box = (x: number, half: number) => {
  const camera = new THREE.OrthographicCamera(-half, half, half, -half, 0, 20);
  camera.position.set(x, 10, 0);
  camera.lookAt(x, 0, 0);
  camera.updateMatrixWorld();
  return camera;
};

test('draws only what the camera sees, with its own colors', () => {
  const mesh = row(100);
  const scene = new THREE.Scene().add(mesh);
  const sifter = new Sifter();
  sifter.with(scene, looking(50), [], () => {
    expect(seen(mesh)).toEqual([49, 50, 51]);
    for (let i = 0; i < mesh.count; i++) expect(mesh.instanceColor!.array[i * 3]).toBeCloseTo(mesh.instanceMatrix.array[i * 16 + 12] / 256);
  });
});

test('leaves everything as it was', () => {
  const mesh = row(100);
  const [matrix, color] = [mesh.instanceMatrix.array, mesh.instanceColor!.array];
  new Sifter().with(new THREE.Scene().add(mesh), looking(50), [], () => {});
  expect([mesh.count, mesh.instanceMatrix.array === matrix, mesh.instanceColor!.array === color]).toEqual([100, true, true]);
});

test('also after something went wrong while drawing', () => {
  const mesh = row(100);
  expect(() => new Sifter().with(new THREE.Scene().add(mesh), looking(50), [], () => { throw new Error('lost'); })).toThrow('lost');
  expect(mesh.count).toBe(100);
});

test('things out of sight still throw their shadow into the picture', () => {
  const mesh = row(100);
  const [small, large] = [box(20, 1.2), box(20, 3.2)];
  const scene = new THREE.Scene().add(mesh);
  new Sifter().with(scene, looking(50), [small, large], () => {
    const pass = (shadow: THREE.Camera) => {
      mesh.onBeforeShadow({} as THREE.WebGLRenderer, scene, looking(50), shadow, mesh.geometry, mesh.material as THREE.Material, null as never);
      const all = seen(mesh);
      mesh.onAfterShadow({} as THREE.WebGLRenderer, scene, looking(50), shadow, mesh.geometry, mesh.material as THREE.Material, null as never);
      return all;
    };
    expect(pass(small)).toEqual([19, 20, 21]);
    expect(pass(large)).toEqual([17, 18, 19, 20, 21, 22, 23]);
    expect(seen(mesh)).toEqual([17, 18, 19, 20, 21, 22, 23, 49, 50, 51]);
  });
});

test('leaves out what is smaller than a dot', () => {
  const mesh = row(100);
  const camera = looking(50, 1e6);
  camera.position.z = 400;
  camera.updateMatrixWorld();
  new Sifter().with(new THREE.Scene().add(mesh), camera, [], () => expect(mesh.count).toBe(0));
});

test('notices what moved, and what is new', () => {
  const mesh = row(100);
  const scene = new THREE.Scene().add(mesh);
  const sifter = new Sifter();
  sifter.with(scene, looking(50), [], () => {});
  mesh.setMatrixAt(3, new THREE.Matrix4().setPosition(50.5, 0, 0));
  mesh.instanceMatrix.needsUpdate = true;
  const later = row(100);
  scene.add(later);
  sifter.with(scene, looking(50), [], () => {
    expect(seen(mesh)).toEqual([49, 50, 50.5, 51]);
    expect(seen(later)).toEqual([49, 50, 51]);
  });
});

test('hidden groups cost nothing', () => {
  const mesh = row(100);
  const group = new THREE.Group().add(mesh);
  group.visible = false;
  new Sifter().with(new THREE.Scene().add(group), looking(50), [], () => expect(mesh.count).toBe(100));
});

test('gives the map everything back', () => {
  const mesh = row(100);
  const sifter = new Sifter();
  sifter.with(new THREE.Scene().add(mesh), looking(50), [], () => {});
  const { version } = mesh.instanceMatrix;
  sifter.rest();
  expect(mesh.instanceMatrix.version).toBeGreaterThan(version);
  expect(mesh.instanceMatrix.updateRanges).toEqual([]);
});

test('what is hidden for a while comes back whole', () => {
  const mesh = row(100);
  const sifter = new Sifter();
  const scene = new THREE.Scene().add(mesh);
  sifter.with(scene, looking(50), [], () => {});
  const { version } = mesh.instanceMatrix;
  mesh.count = 5;
  sifter.with(scene, looking(50), [], () => {});
  expect(mesh.instanceMatrix.version).toBeGreaterThan(version);
});
