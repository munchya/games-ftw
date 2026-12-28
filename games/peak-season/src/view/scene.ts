import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import type { Point, Terrain } from '../sim/terrain';
import { hitGround } from './picking';
import { type Daylight, mist } from './sky';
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
  /** All from 0 to 1: how dark it is, how gray, how thick the falling snow is and how much fog lies in the valley. */
  setLight(day: Daylight, look: { dark: number; gray: number; thick: number; fog: number; time: number }): void;
  /** Call after anything that casts a shadow changes. */
  refreshShadows(): void;
  resize(width: number, height: number): void;
  render(): void;
  /** Looks from one place to another instead of over the map, until it gets null. `roll` tilts the picture, `wide` is the angle in degrees. */
  ride(view: { eye: THREE.Vector3; aim: THREE.Vector3; roll: number; wide: number } | null): void;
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
  const [pink, gold] = [new THREE.Color(0xffb09a), new THREE.Color(0xffab52)];
  const [blueSky, pinkSky, goldSky] = [new THREE.Color(0xd6e8ff), new THREE.Color(0xdcd6ff), new THREE.Color(0xcfd6ff)];
  const [pinkHaze, goldHaze] = [new THREE.Color(0xf3cfd6), new THREE.Color(0xf6cfa6)];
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

  let riding: { away: THREE.Vector3 } | null = null;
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

  /** Where the light comes from, and when that last changed. */
  const from = new THREE.Vector3(-0.65, 0.65, 0.4).normalize();
  const moon = from.clone();
  let moved = 0;
  const light = () => {
    const middle = (terrain.size * SCALE) / 2;
    const level = terrain.height(village.x, village.z) * SCALE;
    sun.target.position.set(middle, level - 3, middle);
    sun.position.copy(from).multiplyScalar(80).add(sun.target.position);
    // The fog fills the lowest part of the land, and reaches the village at most.
    let low = Infinity;
    for (let i = 0; i < terrain.heights.length; i += 7) low = Math.min(low, terrain.heights[i]);
    mist.x = Math.min(level + 0.1, low * SCALE + 2.4);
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
    setLight({ sun: toSun, dawn, dusk }, { dark, gray, thick, fog: lying, time }) {
      // Shadows of a whole mountain take a while to draw, so the sun moves in small steps.
      const next = dark > 0.97 ? moon : toSun;
      const now = performance.now();
      if (from.angleTo(next) > 0.016 && now - moved > 450) {
        moved = now;
        from.copy(next);
        sun.position.copy(from).multiplyScalar(80).add(sun.target.position);
        renderer.shadowMap.needsUpdate = true;
      }
      // Behind clouds there is little of the morning and evening light.
      const [rosy, golden] = [dawn * (1 - gray * 0.8), dusk * (1 - gray * 0.8)];
      mist.y = lying * (1 - dark * 0.5);
      mist.z = time * 0.12;
      // Low light only grazes the snow, so it has to be stronger to look as bright.
      sun.intensity = (3.1 + 1.1 * Math.max(rosy, golden) - 1.7 * gray) * (1 - 0.45 * thick) * (1 - dark) + 0.35 * dark;
      sun.color.copy(sunlight).lerp(pink, rosy * 0.75).lerp(gold, golden * 0.85).lerp(moonlight, Math.max(dark, gray * 0.4));
      sky.color.copy(blueSky).lerp(pinkSky, rosy).lerp(goldSky, golden).lerp(blueSky, dark);
      sky.intensity = (1.5 + 0.35 * gray) * (1 - 0.35 * thick) * (1 + 0.12 * Math.max(rosy, golden)) * (1 - dark) + 0.38 * dark;
      const fog = scene.fog as THREE.Fog;
      fog.color.copy(haze).lerp(pinkHaze, rosy).lerp(goldHaze, golden).lerp(cloud, gray).lerp(nightHaze, dark);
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
    ride(view) {
      if (!view) {
        if (!riding) return;
        // Back above the place where the ride ended, at the angle from before.
        const { away } = riding;
        riding = null;
        controls.enabled = true;
        camera.near = 0.2;
        camera.fov = 38;
        camera.updateProjectionMatrix();
        camera.position.copy(controls.target).add(away);
        return;
      }
      if (!riding) {
        const away = camera.position.clone().sub(controls.target);
        riding = { away: away.setLength(Math.min(16, Math.max(7, away.length()))) };
        controls.enabled = false;
        camera.near = 0.02;
      }
      controls.target.copy(view.aim);
      camera.position.copy(view.eye);
      camera.lookAt(view.aim);
      camera.rotateZ(-view.roll);
      camera.fov = view.wide * (camera.aspect < 1 ? 1.25 : 1);
      camera.updateProjectionMatrix();
    },
    render() {
      if (!riding) {
        controls.update();
        keepOnMap();
      }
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
