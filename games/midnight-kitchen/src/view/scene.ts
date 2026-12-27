import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ROUTE_NAMES, type Track } from '../sim/path';
import type { MapId } from '../sim/types';
import { setReflections } from './bake';
import { PLACES } from './places';
import { glowLamp, matte, mesh, type Place } from './places/common';
import { createPost } from './post';
import { calm, dressed, sticky } from './textures';
import { type Portraits, portraits } from './portraits';
import { lightPads, tilePads } from './tiles';
import { zoneModels } from './zones';

export interface Kitchen {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** Shows another map. */
  setMap(track: Track): void;
  /** Makes the tiles for towers easier to see. */
  lightTiles(lit: boolean): void;
  /** Pictures of the towers; ask before the first frame. */
  portraits(): Portraits;
  /** Shows the bites the bugs have taken out of the cake. */
  setBites(eaten: number): void;
  resetCamera(): void;
  resize(width: number, height: number): void;
  render(): void;
}

const CENTER = new THREE.Vector3(10.6, 0, 4.6);
const HOME_DIRECTION = new THREE.Vector3(0, 1, 0.95).normalize();
const HOME_DISTANCE = 23.5;
/** Aspect ratio at which the home view just fits the counter's width. */
const FIT_ASPECT = 1.72;

/** The sticky trails of a map: a thin spill at the edge and a thicker, glossier run down the middle. */
function trails(track: Track, look: Place['trail']): THREE.Group {
  const group = new THREE.Group();
  const painting = calm(sticky(512, look.color, look.seeds ?? null), 0.45, 0.85);
  const layers = [
    { width: 0.76, height: 0.045, tint: 0x9a8a80 },
    { width: 0.56, height: 0.06, tint: 0xffffff },
  ];
  for (const [n, { width, height, tint }] of layers.entries()) {
    const pieces: THREE.BufferGeometry[] = [];
    const add = (geometry: THREE.BufferGeometry, x: number, z: number) => {
      geometry.translate(x, height / 2, z);
      // Painted by where it is on the map, so the pieces join up.
      const at = geometry.getAttribute('position');
      const uv = geometry.getAttribute('uv');
      for (let i = 0; i < at.count; i++) uv.setXY(i, at.getX(i) / 3.2, at.getZ(i) / 3.2);
      pieces.push(geometry);
    };
    for (const route of ROUTE_NAMES) {
      const points = track.routes[route];
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1];
        const b = points[i];
        const w = Math.abs(b.x - a.x) || width;
        const d = Math.abs(b.y - a.y) || width;
        add(new THREE.BoxGeometry(w, height, d), (a.x + b.x) / 2, (a.y + b.y) / 2);
        add(new THREE.CylinderGeometry(width / 2, width / 2, height, 24), a.x, a.y);
      }
      // Uneven edges, so it reads as a spill and not a road.
      const step = n ? 0.41 : 0.31;
      for (let d = 0.4, i = 0; d < track.pathLength(route); d += step, i++) {
        const p = track.positionAt(d, route);
        const q = track.positionAt(d + 0.05, route);
        const side = i % 2 ? 1 : -1;
        const r = 0.09 + ((i * 37) % 11) / 75;
        const off = (width / 2 - 0.1 + ((i * 53) % 7) / 90) * side;
        const alongX = Math.abs(q.x - p.x) > Math.abs(q.y - p.y);
        add(new THREE.CylinderGeometry(r, r + 0.02, height, 14), p.x + (alongX ? 0 : off), p.y + (alongX ? off : 0));
      }
    }
    const material = dressed(painting, [1, 1], 1.1, {
      color: tint, specularColor: look.shine, specularIntensity: 0.45, emissive: look.glow, emissiveIntensity: 0.4,
    });
    const merged = new THREE.Mesh(mergeGeometries(pieces), material);
    merged.receiveShadow = true;
    group.add(merged);
  }
  return group;
}

/** Bites per row of the slice, from the point to the crust: one for every life. */
export const BITE_ROWS = [2, 3, 4, 5, 6];
/** One bite for every life. */
export const BITES = BITE_ROWS.reduce((sum, count) => sum + count, 0);

/** The slice is a wedge: this long from point to crust, and this wide at the crust. */
const LENGTH = 2.25;
const CRUST = 0.85;
/** Where the point of the slice sits, in the slice's own coordinates. */
const APEX = -1.25;

interface CakeLayer {
  color: number;
  /** Bottom of the layer, in the slice's own coordinates. */
  y: number;
  /** How thick the layer is. */
  depth: number;
  /** How much wider than the sponge the layer is. */
  overhang: number;
}

const CAKE_LAYERS: CakeLayer[] = [
  { color: 0x6b3520, y: 0.03, depth: 0.36, overhang: 1 },
  { color: 0xfff1dc, y: 0.42, depth: 0.1, overhang: 1.02 },
  { color: 0x6b3520, y: 0.55, depth: 0.36, overhang: 1 },
  { color: 0xff8fb8, y: 0.94, depth: 0.16, overhang: 1.05 },
];

/** A cherry sitting on top of one bite. */
function cherry(): THREE.Group {
  const group = new THREE.Group();
  group.add(mesh(new THREE.SphereGeometry(0.2, 20, 14), matte(0xd8122f, 0.2), 0, 1.32, 0));
  const stem = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.35, 6), matte(0x3f7a2c), 0.05, 1.62, 0);
  stem.rotation.z = -0.3;
  group.add(stem);
  return group;
}

/** Point `across` of the way from the slice's middle line, `u` along it. */
function corner(u: number, across: number): THREE.Vector2 {
  return new THREE.Vector2(u, (across * CRUST * (u - APEX)) / LENGTH);
}

/** One curved side of a bite outline. */
interface Side {
  start: THREE.Vector2;
  control: THREE.Vector2;
  end: THREE.Vector2;
}

/** The middle of a set of points. */
function middle(points: THREE.Vector2[]): THREE.Vector2 {
  return points.reduce((sum, p) => sum.add(p), new THREE.Vector2()).divideScalar(points.length);
}

/**
 * A bite outline with its sides bowed, so a bite that is taken leaves a scooped
 * wall behind instead of a flat cut. Sides that touch a neighbour bow the same
 * way as that neighbour's matching side, so bites still meet without holes.
 */
function puffed(points: THREE.Vector2[]): Side[] {
  const across = (p: THREE.Vector2) => (p.y * LENGTH) / (CRUST * (p.x - APEX));
  return points.map((start, i) => {
    const end = points[(i + 1) % points.length];
    const along = end.clone().sub(start);
    const control = start.clone().add(end).multiplyScalar(0.5);
    const bulge = Math.min(0.09, along.length() * 0.24);
    if (Math.abs(along.x) < 1e-9) {
      // Across the slice: scoops toward the crust.
      control.x += bulge;
    } else {
      // Along the slice: the long sides of the whole slice bow out, the cuts
      // between two bites bow the same way.
      const far = Math.abs(start.x - APEX) > Math.abs(end.x - APEX) ? start : end;
      const side = Math.abs(Math.abs(across(far)) - 1) < 1e-6 ? Math.sign(across(far)) : 1;
      control.y += bulge * side;
    }
    return { start, control, end };
  });
}

/** The outline as a shape, grown or shrunk about `centre` for the layer overhang. */
function shapeOf(outline: Side[], centre: THREE.Vector2, scale: number): THREE.Shape {
  const place = (p: THREE.Vector2) => p.clone().sub(centre).multiplyScalar(scale).add(centre);
  const shape = new THREE.Shape();
  outline.forEach(({ start, control, end }, i) => {
    const a = place(start);
    const c = place(control);
    const b = place(end);
    if (i === 0) shape.moveTo(a.x, a.y);
    shape.quadraticCurveTo(c.x, c.y, b.x, b.y);
  });
  return shape;
}

/** The slice cut into bites, listed in the order they get eaten. */
function cake(): { group: THREE.Group; bites: THREE.Group[] } {
  const group = new THREE.Group();
  const plate = mesh(new THREE.CylinderGeometry(1.75, 1.2, 0.14, 40), matte(0xe9eef5, 0.25), 0, 0.07, 0);
  const rim = mesh(new THREE.TorusGeometry(1.7, 0.06, 10, 40), matte(0x5b86c4, 0.3), 0, 0.15, 0);
  rim.rotation.x = Math.PI / 2;
  group.add(plate, rim, glowLamp(0xffc9a0, 14, 7, 0.7, 3.6, 2));

  const slice = new THREE.Group();
  slice.position.y = 0.14;
  group.add(slice);

  const tones = new Map<number, THREE.Material>();
  const tone = (color: number) => {
    let material = tones.get(color);
    if (!material) tones.set(color, (material = matte(color, 0.7)));
    return material;
  };

  // Bites are fan-shaped wedges of the slice, in rows from the point to the
  // crust, so an untouched cake is still one clean slice and a taken bite is a
  // notch with the layers showing.
  const band = LENGTH / BITE_ROWS.length;
  const bites: THREE.Group[] = [];
  for (const [row, count] of BITE_ROWS.entries()) {
    const near = APEX + row * band;
    const far = near + band;
    // The outside bites go before the middle ones, so a row looks nibbled into
    // and the cherry stays on until the last bite.
    const order = [...Array(count).keys()].sort(
      (a, b) => Math.abs(b - (count - 1) / 2) - Math.abs(a - (count - 1) / 2),
    );
    for (const i of order) {
      const left = -1 + (2 * i) / count;
      const right = left + 2 / count;
      const points =
        row === 0
          ? [corner(APEX, 0), corner(far, left), corner(far, right)]
          : [corner(near, left), corner(far, left), corner(far, right), corner(near, right)];
      const outline = puffed(points);
      const centre = middle(points);

      const bite = new THREE.Group();
      for (const { color, y, depth, overhang } of CAKE_LAYERS) {
        const geometry = new THREE.ExtrudeGeometry(shapeOf(outline, centre, overhang), {
          depth, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2,
        });
        geometry.rotateX(-Math.PI / 2);
        bite.add(mesh(geometry, tone(color), 0, y, 0));
      }
      if (row === BITE_ROWS.length - 1 && i === order[order.length - 1]) {
        bite.add(cherry().translateX(centre.x).translateZ(centre.y));
      }
      slice.add(bite);
      bites.push(bite);
    }
  }
  return { group, bites };
}

/** Throws if the browser cannot create a WebGL context. */
export function createKitchen(canvas: HTMLCanvasElement): Kitchen {
  const renderer = new THREE.WebGLRenderer({ canvas });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  setReflections(scene.environment);
  pmrem.dispose();

  const { group: cakeGroup, bites } = cake();
  scene.add(cakeGroup);
  /** Made when first shown, then kept: building one takes a moment. */
  const sets = new Map<MapId, THREE.Group>();
  const pads: THREE.InstancedMesh[] = [];

  const camera = new THREE.PerspectiveCamera(40, FIT_ASPECT, 0.1, 150);
  const post = createPost(renderer, scene, camera);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.minDistance = 7;
  controls.minPolarAngle = 0.15;
  controls.maxPolarAngle = 1.25;
  // Turning further would put the wall or the fridge between the player and the game.
  controls.minAzimuthAngle = -1.1;
  controls.maxAzimuthAngle = 1.1;

  const homeDistance = () => HOME_DISTANCE * Math.max(1, FIT_ASPECT / camera.aspect);
  const resetCamera = () => {
    // One update without damping drops any glide left from the last drag.
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = true;
    controls.target.copy(CENTER);
    camera.position.copy(CENTER).addScaledVector(HOME_DIRECTION, homeDistance());
    controls.update();
  };

  return {
    scene,
    camera,
    resetCamera,
    setMap(track) {
      const place = PLACES[track.id];
      if (!sets.has(track.id)) {
        const tiles = tilePads(track, place.pads);
        pads.push(...tiles);
        const set = new THREE.Group().add(...place.build(), trails(track, place.trail), ...zoneModels(track), ...tiles);
        sets.set(track.id, set);
        scene.add(set);
      }
      for (const [id, set] of sets) set.visible = id === track.id;
      scene.background = new THREE.Color(place.background);
      scene.environmentIntensity = place.ambient;
      const { x, y } = track.map.cake;
      cakeGroup.position.set(x, 0, y);
    },
    lightTiles: lit => lightPads(pads, lit),
    portraits: () => portraits(renderer),
    setBites(eaten) {
      bites.forEach((bite, i) => {
        bite.visible = i >= eaten;
      });
    },
    resize(width, height) {
      renderer.setSize(width, height, false);
      post.setSize(width, height);
      const before = homeDistance();
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      // Keeps as much of the map in view as before.
      camera.position.sub(controls.target).multiplyScalar(homeDistance() / before).add(controls.target);
      controls.maxDistance = homeDistance() * 1.15;
      controls.update();
    },
    render() {
      controls.update();
      post.render();
    },
  };
}
