import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import type { Point, Terrain } from '../sim/terrain';
import { hitGround } from './picking';
import { SCALE } from './world';

const HOME_DISTANCE = 30;
const FIT_ASPECT = 1.6;

export interface Stage {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: MapControls;
  /** Moves everything over to another mountain. */
  show(terrain: Terrain, village: Point): void;
  resetCamera(): void;
  /** Moves the view a bit closer to a spot, keeping its angle. `part` is how much of the way, `closer` also zooms in. */
  follow(at: THREE.Vector3, part: number, closer: boolean): void;
  /** All from 0 to 1: how dark it is, how gray, and how thick the falling snow is. */
  setLight(dark: number, gray: number, thick: number): void;
  /** Call after anything that casts a shadow changes. */
  refreshShadows(): void;
  resize(width: number, height: number): void;
  render(): void;
  /** The ground under a spot on the screen, in pixels from the top left. */
  groundAt(x: number, y: number): Point | null;
  toScreen(p: THREE.Vector3): { x: number; y: number };
  /** One unit to the right, as the camera sees it. */
  sideways(): THREE.Vector3;
}

/** Throws if the browser cannot create a WebGL context. */
export function createStage(canvas: HTMLCanvasElement, first: Terrain, home: Point): Stage {
  let [terrain, village] = [first, home];
  // Transparent, so the page's sky shows behind the mountain.
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.NeutralToneMapping;

  const scene = new THREE.Scene();
  // Mountain haze: far hills melt into the sky.
  scene.fog = new THREE.Fog(0xcfe2f4, 80, 270);
  const sun = new THREE.DirectionalLight(0xfff3e0, 3.1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.05;
  Object.assign(sun.shadow.camera, { left: -54, right: 54, top: 54, bottom: -54, near: 1, far: 170 });
  const sky = new THREE.HemisphereLight(0xd6e8ff, 0x8fa9d6, 1.5);
  scene.add(sun, sun.target, sky);
  const [sunlight, moonlight] = [new THREE.Color(0xfff3e0), new THREE.Color(0x9db8ff)];
  const cloud = new THREE.Color(0xc3ccd8);
  const [haze, nightHaze] = [new THREE.Color(0xcfe2f4), new THREE.Color(0x24335c)];

  const camera = new THREE.PerspectiveCamera(38, FIT_ASPECT, 0.2, 400);
  const controls = new MapControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.minDistance = 1.7;
  controls.maxDistance = 95;
  controls.maxPolarAngle = 1.38;
  controls.zoomToCursor = true;

  const size = { width: 1, height: 1 };
  const raycaster = new THREE.Raycaster();
  const keepOnMap = () => {
    const t = controls.target;
    const x = Math.min(terrain.size, Math.max(0, t.x / SCALE));
    const z = Math.min(terrain.size, Math.max(0, t.z / SCALE));
    // Moves the camera along, so the view slides instead of turning.
    const shift = new THREE.Vector3(x * SCALE, terrain.height(x, z) * SCALE, z * SCALE).sub(t);
    t.add(shift);
    camera.position.add(shift);
    const [cx, cz] = [camera.position.x / SCALE, camera.position.z / SCALE];
    if (terrain.inside({ x: cx, z: cz })) {
      camera.position.y = Math.max(camera.position.y, terrain.height(cx, cz) * SCALE + 0.3);
    }
  };

  const light = () => {
    const middle = (terrain.size * SCALE) / 2;
    const level = terrain.height(village.x, village.z) * SCALE;
    sun.position.set(middle - 45, level + 45, middle + 28);
    sun.target.position.set(middle, level - 3, middle);
  };
  light();

  return {
    scene,
    camera,
    controls,
    show(next, where) {
      [terrain, village] = [next, where];
      light();
      renderer.shadowMap.needsUpdate = true;
    },
    resetCamera() {
      controls.enableDamping = false;
      controls.update();
      controls.enableDamping = true;
      const x = village.x + 550;
      const z = village.z;
      controls.target.set(x * SCALE, terrain.height(x, z) * SCALE, z * SCALE);
      const away = HOME_DISTANCE * Math.max(1, FIT_ASPECT / camera.aspect);
      camera.position.copy(controls.target).add(new THREE.Vector3(-0.42, 0.62, 0.66).normalize().multiplyScalar(away));
      controls.update();
    },
    follow(at, part, closer) {
      const shift = at.clone().sub(controls.target).multiplyScalar(part);
      controls.target.add(shift);
      camera.position.add(shift);
      // From far away one guest is too small to see.
      const away = camera.position.clone().sub(controls.target);
      if (closer && away.length() > 9) camera.position.copy(controls.target).add(away.multiplyScalar(1 - part * 0.35));
    },
    setLight(dark, gray, thick) {
      sun.intensity = (3.1 - 1.7 * gray) * (1 - 0.45 * thick) * (1 - dark) + 0.35 * dark;
      sun.color.lerpColors(sunlight, moonlight, Math.max(dark, gray * 0.4));
      sky.intensity = (1.5 + 0.35 * gray) * (1 - 0.35 * thick) * (1 - dark) + 0.38 * dark;
      const fog = scene.fog as THREE.Fog;
      fog.color.lerpColors(haze, cloud, gray).lerp(nightHaze, dark);
      // The view closes in, but what is being looked at stays visible.
      const away = camera.position.distanceTo(controls.target);
      fog.near = 80 + (away * 0.6 - 80) * thick;
      fog.far = 270 + (away * 2.6 + 25 - 270) * thick;
    },
    refreshShadows() {
      renderer.shadowMap.needsUpdate = true;
    },
    resize(width, height) {
      if (width === 0 || height === 0) return;
      Object.assign(size, { width, height });
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    },
    render() {
      controls.update();
      keepOnMap();
      camera.updateMatrixWorld();
      renderer.render(scene, camera);
    },
    groundAt(x, y) {
      raycaster.setFromCamera(new THREE.Vector2((x / size.width) * 2 - 1, 1 - (y / size.height) * 2), camera);
      const { origin, direction } = raycaster.ray;
      return hitGround(terrain, { x: origin.x / SCALE, y: origin.y / SCALE, z: origin.z / SCALE }, direction);
    },
    sideways: () => new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion),
    toScreen(p) {
      const s = p.clone().project(camera);
      // Behind the camera counts as off the screen.
      if (s.z > 1) return { x: -9999, y: -9999 };
      return { x: ((s.x + 1) / 2) * size.width, y: ((1 - s.y) / 2) * size.height };
    },
  };
}
