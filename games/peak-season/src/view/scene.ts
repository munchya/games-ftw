import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import type { Point, Terrain } from '../sim/terrain';
import { uphill } from '../sim/ways';
import { hitGround } from './picking';
import type { MountainId } from '../data/mountains';
import { cap, near, sunlight as shining } from './grain';
import { losePortraits, takePortraits } from './portraits';
import { Heaven } from './heaven';
import { type Graphics, Pace, SkyLight } from './light';
import { Picture } from './picture';
import { Sifter } from './sift';
import { type Daylight, mist } from './sky';
import './twosuns';
import { sight } from './sight';
import { SCALE } from './world';

const HOME_DISTANCE = 30;
const FIT_ASPECT = 1.6;
/** Units to each side that have shadows while skiing, and those around the skier that have sharp ones. */
const CLOSE_SHADOWS = 2.6;
const SHARP_SHADOWS = 0.17;
/** How far from the sun the shadows of a ride reach, in units. */
const SUN = { away: 20, far: 40 };

export interface Stage {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: MapControls;
  /** Moves everything over to another mountain. */
  show(terrain: Terrain, village: Point, id: MountainId): void;
  resetCamera(): void;
  /** Moves the view a bit closer to a spot, keeping its angle. `part` is how much of the way, `closer` also zooms in. */
  follow(at: THREE.Vector3, part: number, closer: boolean): void;
  /** All from 0 to 1: how dark it is, how gray, how thick the falling snow is and how much fog lies in the valley. */
  setLight(day: Daylight, look: { dark: number; gray: number; thick: number; fog: number; time: number }): void;
  /** Call after anything that casts a shadow changes. */
  refreshShadows(): void;
  resize(width: number, height: number): void;
  render(): void;
  /** Looks from one place to another instead of over the map, until it gets null. `who` is where the skier stands, `roll` tilts the picture, `wide` is the angle in degrees, and `fill` makes shade that many times brighter, like the lamps of television. */
  ride(view: { eye: THREE.Vector3; aim: THREE.Vector3; roll: number; wide: number; who?: THREE.Vector3; fill?: number } | null): void;
  /** The ground under a spot on the screen, in pixels from the top left. */
  groundAt(x: number, y: number): Point | null;
  toScreen(p: THREE.Vector3): { x: number; y: number };
  /** How much is drawn while skiing. */
  graphics: Graphics;
  /** One unit to the right, as the camera sees it. */
  sideways(): THREE.Vector3;
}

/** Throws if the browser cannot create a WebGL context. */
export function createStage(canvas: HTMLCanvasElement, first: Terrain, home: Point, id: MountainId, graphics: Graphics = 'auto'): Stage {
  let [terrain, village] = [first, home];
  // Transparent, so the page's sky shows behind the mountain.
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  // Asking whether they are right takes a while for each of them, and players can't do anything about it.
  renderer.debug.checkShaderErrors = import.meta.env.DEV;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.NeutralToneMapping;

  // Things drawn in the same way come one after the other, because changing between single things and copies of them takes long.
  const sort = ({ object }: THREE.RenderItem): number => (object instanceof THREE.InstancedMesh ? (object.instanceColor ? 4 : 2) : 0) + (object.receiveShadow ? 1 : 0);
  renderer.setOpaqueSort((a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || (a.material?.id ?? 0) - (b.material?.id ?? 0) || sort(a) - sort(b) || a.z - b.z || a.id - b.id);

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
  // The same sun once more: it adds no light, only the sharp shadows around someone on skis.
  const keen = new THREE.DirectionalLight(0xffffff, 1);
  keen.castShadow = true;
  keen.visible = false;
  keen.shadow.mapSize.set(2048, 2048);
  keen.shadow.bias = -0.0000025;
  keen.shadow.normalBias = 0.00022;
  Object.assign(keen.shadow.camera, { left: -SHARP_SHADOWS, right: SHARP_SHADOWS, top: SHARP_SHADOWS, bottom: -SHARP_SHADOWS, near: 1, far: SUN.far });
  scene.add(sun, sun.target, keen, keen.target, sky);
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
  const sharpest = Math.min(window.devicePixelRatio, 2);
  /** Phones and tablets get the simple picture unless somebody wants more. */
  const small = window.matchMedia('(pointer: coarse)').matches;
  let simple = false;
  /** Too slow for the whole picture: the same without what is added to it at the end. */
  let plain = false;
  let ready = false;
  let pace = new Pace(1, false);
  let drawn = 0;
  /** The map has the full sharpness of the screen, and a little less where the computer is too slow for it. */
  const mapPace = new Pace(sharpest, false, Math.min(sharpest, 1.5));
  let mapDrawn = performance.now() + 4000;
  const keepMapPace = () => {
    const now = performance.now();
    if (now < mapDrawn) return;
    const next = graphics === 'auto' ? mapPace.step(now - mapDrawn) : 'keep';
    mapDrawn = now;
    if (next === 'fewer pixels') renderer.setPixelRatio(mapPace.sharp);
  };
  /** From the start, with what the player chose. */
  const begin = () => {
    simple = graphics === 'simple' || (graphics === 'auto' && small);
    plain = ready = false;
    pace = new Pace(Math.min(sharpest, simple ? 1.25 : 1.5), graphics === 'auto');
    renderer.setPixelRatio(pace.sharp);
    // The first pictures always take longer.
    drawn = performance.now() + 1500;
  };
  const keepPace = () => {
    const now = performance.now();
    if (now < drawn) return;
    const next = pace.step(now - drawn);
    drawn = now;
    if (next === 'fewer pixels') renderer.setPixelRatio(pace.sharp);
    if (next === 'simple') plain = true;
  };
  const skylight = new SkyLight(renderer);
  canvas.addEventListener('webglcontextrestored', () => {
    skylight.forget();
    losePortraits();
    if (riding) takePortraits(renderer);
    renderer.shadowMap.needsUpdate = true;
  });
  let picture: Picture | null = null;
  const heaven = new Heaven();
  heaven.around(id);
  scene.add(heaven.mesh);
  let riding: { away: THREE.Vector3; who: THREE.Vector3; fill: number } | null = null;
  /** Close up, one sharp shadow map around the skier is worth more than a coarse one of the whole mountain. */
  const shade = (part: number, bias: number, normal: number, far: number) => {
    Object.assign(sun.shadow.camera, { left: -part, right: part, top: part, bottom: -part, far });
    [sun.shadow.bias, sun.shadow.normalBias] = [bias, normal];
    sun.shadow.camera.updateProjectionMatrix();
    renderer.shadowMap.needsUpdate = true;
  };
  const across = new THREE.Vector3();
  const upward = new THREE.Vector3();
  const sifter = new Sifter();
  /** Puts a sun so that its shadows are around a spot. */
  const above = (light: THREE.DirectionalLight, at: THREE.Vector3, reach: number) => {
    // In whole steps of the shadow map, or its edges would crawl.
    across.set(0, 1, 0).cross(from).normalize();
    upward.copy(from).cross(across);
    const step = (reach * 2) / light.shadow.mapSize.x;
    const snap = (axis: THREE.Vector3) => Math.round(at.dot(axis) / step) * step;
    light.target.position.copy(from).multiplyScalar(at.dot(from)).addScaledVector(across, snap(across)).addScaledVector(upward, snap(upward));
    light.position.copy(from).multiplyScalar(SUN.away).add(light.target.position);
    light.updateMatrixWorld();
    light.target.updateMatrixWorld();
    light.shadow.updateMatrices(light);
  };
  let turns = 0;
  const shadowsAround = (eye: THREE.Vector3, way: THREE.Vector3) => {
    above(keen, way.clone().multiplyScalar(0.11).add(eye), SHARP_SHADOWS);
    keen.shadow.needsUpdate = true;
    // The large ones take longer, and nobody sees that they are only taken every other time.
    if (turns++ % 2 === 0) {
      above(sun, way.clone().multiplyScalar(1.5).add(eye), CLOSE_SHADOWS);
      sun.shadow.needsUpdate = true;
    }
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
    show(next, where, which) {
      if (which !== id) heaven.around((id = which));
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
      // On a clear day the difference between sun and shade is large.
      const clear = riding ? (1 - gray) * (1 - thick) * (1 - dark) : 0;
      sun.intensity = (riding ? 1.45 + clear * 0.3 : 1) * ((3.1 + 1.1 * Math.max(rosy, golden) - 1.7 * gray) * (1 - 0.45 * thick) * (1 - dark) + (riding ? 0.62 : 0.6) * dark);
      sun.color.copy(sunlight).lerp(pink, rosy * 0.75).lerp(gold, golden * 0.85).lerp(moonlight, Math.max(dark, gray * 0.4));
      sky.color.copy(blueSky).lerp(pinkSky, rosy).lerp(goldSky, golden).lerp(blueSky, dark);
      // The picture of the sky gives nearly all other light; this only fills in a little, and more on the map.
      sky.intensity = (riding ? 0.05 : 0.8) * (1.5 + 0.35 * gray) * (1 - 0.35 * thick) * (1 + 0.12 * Math.max(rosy, golden)) * (1 - dark) + (riding ? 0.85 : 0.5) * dark;
      // Snow throws the light back up.
      const bright = 0.35 + 0.65 * Math.max(0, from.y);
      const ground = sun.color.clone().lerp(sky.color, 0.6).multiplyScalar(bright * (1 - dark) + 0.03 * dark);
      // On the map colors mean something, so they stay as clear as they are painted.
      renderer.toneMapping = riding ? THREE.ACESFilmicToneMapping : THREE.NeutralToneMapping;
      renderer.toneMappingExposure = riding ? 0.62 : 1;
      scene.environmentIntensity = riding ? (0.8 - clear * 0.2) * riding.fill : 0.22;
      const fog = scene.fog as THREE.Fog;
      fog.color.copy(haze).lerp(pinkHaze, rosy).lerp(goldHaze, golden).lerp(cloud, gray).lerp(nightHaze, dark);
      // The view closes in, but what is being looked at stays visible.
      const away = camera.position.distanceTo(controls.target);
      heaven.light({ sun: from, dawn: rosy, dusk: golden }, { dark, gray, time, snowing: thick }, fog.color);
      scene.environment = skylight.now(heaven, { x: from.x, y: from.y, z: from.z, dawn: rosy, dusk: golden, gray, dark }, ground);
      shining.value.set(from.x, from.y, from.z, (1 - gray) * (1 - thick) * (1 - dark));
      near.value.w = riding ? 1 - dark * 0.35 : 0;
      cap.value.z = riding ? 1 : 0;
      // Next to someone on skis the shadows are new in every picture.
      sight.look(camera, riding !== null || renderer.shadowMap.needsUpdate);
      if (riding) {
        if (lit !== dark > 0.02) lamps((lit = dark > 0.02));
        // Falling snow hides what is far away, while the next 100 m or more stay clear.
        fog.near = 40 * (0.6 / 40) ** thick;
        fog.far = 300 * (7 / 300) ** thick;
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
        near.value.w = cap.value.z = 0;
        lamps((lit = true));
        renderer.setPixelRatio(mapPace.sharp);
        mapDrawn = performance.now() + 1500;
        keen.visible = false;
        sun.shadow.autoUpdate = true;
        sifter.rest();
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
        riding = { away: away.setLength(Math.min(16, Math.max(7, away.length()))), who: new THREE.Vector3(), fill: 1 };
        controls.enabled = false;
        camera.near = 0.006;
        heaven.mesh.visible = true;
        begin();
        takePortraits(renderer);
        shade(CLOSE_SHADOWS, -0.00004, 0.0016, SUN.far);
        keen.visible = true;
        sun.shadow.autoUpdate = keen.shadow.autoUpdate = false;
        turns = 0;
      }
      riding.who.copy(view.who ?? view.aim);
      riding.fill = view.fill ?? 1;
      controls.target.copy(view.aim);
      camera.position.copy(view.eye);
      camera.lookAt(view.aim);
      camera.rotateZ(-view.roll);
      camera.fov = Math.min(105, view.wide * (camera.aspect < 1 ? 1.14 : 1));
      heaven.mesh.position.copy(camera.position);
      near.value.set(camera.position.x, camera.position.y, camera.position.z, near.value.w);
      shadowsAround(view.eye, view.aim.clone().sub(view.eye).setY(0).normalize());
      camera.updateProjectionMatrix();
    },
    render() {
      if (!riding) {
        keepMapPace();
        controls.update();
        keepOnMap();
      } else keepPace();
      camera.updateMatrixWorld();
      if (!riding) return renderer.render(scene, camera);
      const { who } = riding;
      sifter.with(scene, camera, [keen.shadow.camera, sun.shadow.camera], () => {
        if (simple) return renderer.render(scene, camera);
        picture ??= new Picture(renderer, scene, camera);
        if (!ready) picture.prepare();
        ready = true;
        picture.render(size.width, size.height, pace.sharp, { who, plain });
      });
    },
    get graphics() {
      return graphics;
    },
    set graphics(next) {
      graphics = next;
      if (riding) begin();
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
