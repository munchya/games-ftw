import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import type { Point, Terrain } from '../sim/terrain';
import { uphill } from '../sim/ways';
import { hitGround } from './picking';
import { near } from './grain';
import { Heaven } from './heaven';
import { type Daylight, mist } from './sky';
import { SCALE } from './world';

const HOME_DISTANCE = 30;
const FIT_ASPECT = 1.6;
/** Units to each side that have shadows while skiing. */
const CLOSE_SHADOWS = 2.6;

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

  /** Lamps cost time on every pixel even while they are off, so by day nobody has to wait for them while skiing. */
  const lamps = (on: boolean) => scene.traverse(o => {
    if (o instanceof THREE.PointLight) o.visible = on;
  });
  let lit = true;
  /** Fewer pixels when pictures take too long, down to one for each point of the screen. */
  const sharpest = Math.min(window.devicePixelRatio, 2);
  let sharp = sharpest;
  let slow = 0;
  let drawn = 0;
  const pace = () => {
    const now = performance.now();
    // The first pictures always take longer.
    if (now < drawn) return;
    const took = now - drawn;
    drawn = now;
    if (took > 200) return;
    slow = Math.max(0, slow + (took > 21 ? 1 : -0.5));
    if (slow < 25 || sharp <= 1) return;
    slow = 0;
    sharp = Math.max(1, sharp - 0.25);
    renderer.setPixelRatio(sharp);
  };
  const heaven = new Heaven();
  scene.add(heaven.mesh);
  let riding: { away: THREE.Vector3 } | null = null;
  /** Close up, one sharp shadow map around the skier is worth more than a coarse one of the whole mountain. */
  const shade = (part: number, bias: number, normal: number, far: number) => {
    Object.assign(sun.shadow.camera, { left: -part, right: part, top: part, bottom: -part, far });
    [sun.shadow.bias, sun.shadow.normalBias] = [bias, normal];
    sun.shadow.camera.updateProjectionMatrix();
    renderer.shadowMap.needsUpdate = true;
  };
  const across = new THREE.Vector3();
  const upward = new THREE.Vector3();
  const shadowsAround = (at: THREE.Vector3) => {
    // In whole steps of the shadow map, or its edges would crawl.
    across.set(0, 1, 0).cross(from).normalize();
    upward.copy(from).cross(across);
    const step = (CLOSE_SHADOWS * 2) / sun.shadow.mapSize.x;
    const snap = (axis: THREE.Vector3) => Math.round(at.dot(axis) / step) * step;
    sun.target.position.copy(from).multiplyScalar(at.dot(from)).addScaledVector(across, snap(across)).addScaledVector(upward, snap(upward));
    sun.position.copy(from).multiplyScalar(20).add(sun.target.position);
    renderer.shadowMap.needsUpdate = true;
  };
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
      // The mountain is ahead, so what is further away on the screen is higher.
      const up = uphill(terrain, village);
      const x = village.x + up.x * 550;
      const z = village.z + up.z * 550;
      controls.target.set(x * SCALE, terrain.height(x, z) * SCALE, z * SCALE);
      const away = HOME_DISTANCE * Math.max(1, FIT_ASPECT / camera.aspect);
      camera.position.copy(controls.target).add(new THREE.Vector3(-up.x * 0.78, 0.62, -up.z * 0.78).normalize().multiplyScalar(away));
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
      heaven.light({ sun: from, dawn: rosy, dusk: golden }, { dark, gray, time }, fog.color);
      near.value.w = riding ? 1 - dark * 0.35 : 0;
      if (riding) {
        if (lit !== dark > 0.02) lamps((lit = dark > 0.02));
        fog.near = 25 + (0.6 - 25) * thick;
        fog.far = 250 + (7 - 250) * thick;
        return;
      }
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
        heaven.mesh.visible = false;
        near.value.w = 0;
        lamps((lit = true));
        if (sharp !== sharpest) renderer.setPixelRatio((sharp = sharpest));
        shade(54, -0.0006, 0.05, 170);
        light();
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
        camera.near = 0.006;
        heaven.mesh.visible = true;
        drawn = performance.now() + 1500;
        slow = 0;
        if (sharpest > 1.5) renderer.setPixelRatio((sharp = 1.5));
        shade(CLOSE_SHADOWS, -0.00025, 0.0016, 40);
      }
      controls.target.copy(view.aim);
      camera.position.copy(view.eye);
      camera.lookAt(view.aim);
      camera.rotateZ(-view.roll);
      camera.fov = Math.min(105, view.wide * (camera.aspect < 1 ? 1.25 : 1));
      heaven.mesh.position.copy(camera.position);
      near.value.set(camera.position.x, camera.position.y, camera.position.z, near.value.w);
      shadowsAround(across.copy(view.aim).sub(view.eye).setY(0).setLength(1.5).add(view.eye).clone());
      camera.updateProjectionMatrix();
    },
    render() {
      if (!riding) {
        controls.update();
        keepOnMap();
      } else pace();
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
