import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CAKE, COLS, ROUTES, ROWS } from '../data/map';
import { pathLength, positionAt, ROUTE_NAMES } from '../sim/path';
import { setReflections } from './bake';
import { createPost } from './post';
import { zoneModels } from './zones';

export interface Kitchen {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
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

function mesh(geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

const matte = (color: number, roughness = 0.8) => new THREE.MeshStandardMaterial({ color, roughness });

function counter(): THREE.Group {
  const group = new THREE.Group();
  const tones = [0x5f3d28, 0x553523, 0x68452e, 0x5a3926];
  const plank = 1.5;
  for (let i = 0; i < 12; i++) {
    const z = -4 + plank / 2 + i * plank;
    group.add(mesh(new THREE.BoxGeometry(34, 1, plank - 0.02), matte(tones[(i * 7) % 4], 0.65), 10, -0.5, z));
  }
  const points: number[] = [];
  for (let x = 0; x <= COLS; x++) points.push(x - 0.5, 0.006, -0.5, x - 0.5, 0.006, ROWS - 0.5);
  for (let y = 0; y <= ROWS; y++) points.push(-0.5, 0.006, y - 0.5, COLS - 0.5, 0.006, y - 0.5);
  const lines = new THREE.BufferGeometry();
  lines.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  group.add(
    new THREE.LineSegments(lines, new THREE.LineBasicMaterial({ color: 0xffe2b8, transparent: true, opacity: 0.16 })),
  );
  return group;
}

function syrup(): THREE.Group {
  const group = new THREE.Group();
  const material = new THREE.MeshPhysicalMaterial({
    color: 0xa84a04,
    roughness: 0.34,
    specularColor: 0xff9a3c,
    specularIntensity: 0.55,
    emissive: 0x5a2300,
    emissiveIntensity: 0.55,
  });
  const width = 0.74;
  const height = 0.05;
  const add = (geometry: THREE.BufferGeometry, x: number, z: number) => {
    const m = mesh(geometry, material, x, height / 2, z);
    m.castShadow = false;
    group.add(m);
  };
  for (const route of ROUTE_NAMES) {
    const points = ROUTES[route];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      const w = Math.abs(b.x - a.x) || width;
      const d = Math.abs(b.y - a.y) || width;
      add(new THREE.BoxGeometry(w, height, d), (a.x + b.x) / 2, (a.y + b.y) / 2);
      add(new THREE.CylinderGeometry(width / 2, width / 2, height, 24), a.x, a.y);
    }
    // Uneven edges, so it reads as a spill and not a road.
    for (let d = 0.4, i = 0; d < pathLength(route); d += 0.62, i++) {
      const p = positionAt(d, route);
      const q = positionAt(d + 0.05, route);
      const side = i % 2 ? 1 : -1;
      const r = 0.16 + ((i * 37) % 11) / 90;
      const off = 0.27 * side;
      const alongX = Math.abs(q.x - p.x) > Math.abs(q.y - p.y);
      add(new THREE.CylinderGeometry(r, r, height, 16), p.x + (alongX ? 0 : off), p.y + (alongX ? off : 0));
    }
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
  group.position.set(CAKE.x, 0, CAKE.y);
  const plate = mesh(new THREE.CylinderGeometry(1.75, 1.2, 0.14, 40), matte(0xe9eef5, 0.25), 0, 0.07, 0);
  const rim = mesh(new THREE.TorusGeometry(1.7, 0.06, 10, 40), matte(0x5b86c4, 0.3), 0, 0.15, 0);
  rim.rotation.x = Math.PI / 2;
  group.add(plate, rim);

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

function mug(color: number, x: number, z: number, turn: number): THREE.Group {
  const group = new THREE.Group();
  const material = matte(color, 0.3);
  const wall = new THREE.LatheGeometry(
    [[0, 0], [0.75, 0], [0.8, 0.1], [0.8, 1.7], [0.7, 1.7], [0.7, 0.15], [0, 0.15]].map(([r, y]) => new THREE.Vector2(r, y)),
    32,
  );
  group.add(mesh(wall, material, 0, 0, 0));
  group.add(mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.05, 24), matte(0x3a1d0e, 0.15), 0, 1.35, 0));
  group.add(mesh(new THREE.TorusGeometry(0.45, 0.11, 10, 24), material, 0.95, 0.9, 0));
  group.position.set(x, 0, z);
  group.rotation.y = turn;
  return group;
}

function plates(x: number, z: number): THREE.Group {
  const group = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const tone = i % 2 ? 0xdfe8f2 : 0xf4d9c6;
    group.add(mesh(new THREE.CylinderGeometry(1.3, 0.9, 0.12, 36), matte(tone, 0.3), (i % 3) * 0.05, 0.07 + i * 0.16, 0));
  }
  group.position.set(x, 0, z);
  return group;
}

function utensils(x: number, z: number): THREE.Group {
  const group = new THREE.Group();
  group.add(mesh(new THREE.CylinderGeometry(0.7, 0.6, 1.6, 24), matte(0x4d8a86, 0.4), 0, 0.8, 0));
  const wood = matte(0xb98352);
  [-0.35, 0, 0.35].forEach((tilt, i) => {
    const spoon = new THREE.Group();
    spoon.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 8), wood, 0, 1.2, 0));
    const head = mesh(new THREE.SphereGeometry(0.28, 16, 12), wood, 0, 2.5, 0);
    head.scale.set(1, 1.3, 0.4);
    spoon.add(head);
    spoon.position.set(tilt * 0.5, 0.5, i === 1 ? -0.2 : 0.1);
    spoon.rotation.z = -tilt * 0.8;
    group.add(spoon);
  });
  group.position.set(x, 0, z);
  return group;
}

/** Tiled wall with a moonlit window, and the open fridge on the left. */
function backdrop(): THREE.Group {
  const group = new THREE.Group();
  const grout = mesh(new THREE.BoxGeometry(60, 16, 0.4), matte(0x1d2740), 10, 4, -4.6);
  grout.castShadow = false;
  group.add(grout);
  const tile = new THREE.InstancedMesh(new THREE.BoxGeometry(1.9, 0.92, 0.1), matte(0x3c5277, 0.35), 32 * 8);
  const matrix = new THREE.Matrix4();
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 32; col++) {
      tile.setMatrixAt(row * 32 + col, matrix.makeTranslation(-20 + col * 2 + (row % 2), 0.5 + row, -4.36));
    }
  }
  tile.receiveShadow = true;
  group.add(tile);

  const night = new THREE.MeshBasicMaterial({ color: 0x27477f });
  group.add(new THREE.Mesh(new THREE.PlaneGeometry(7, 5), night).translateX(13).translateY(3.9).translateZ(-4.2));
  const moon = new THREE.Mesh(new THREE.CircleGeometry(0.8, 32), new THREE.MeshBasicMaterial({ color: 0xfdf6d8 }));
  moon.position.set(14.9, 4.2, -4.15);
  group.add(moon);
  const frame = matte(0xcfd6e2, 0.5);
  for (const [w, h, x, y] of [[7.4, 0.3, 13, 1.4], [7.4, 0.3, 13, 6.4], [0.3, 5, 9.5, 3.9], [0.3, 5, 16.5, 3.9], [0.15, 5, 13, 3.9]]) {
    group.add(mesh(new THREE.BoxGeometry(w, h, 0.3), frame, x, y, -4.1));
  }

  const shell = matte(0xb9c4d2, 0.35);
  const glow = new THREE.MeshBasicMaterial({ color: 0xffd79a });
  const fridge = new THREE.Group();
  fridge.add(mesh(new THREE.BoxGeometry(0.4, 14, 6), shell, -1.8, 3, 0));
  fridge.add(new THREE.Mesh(new THREE.PlaneGeometry(6, 13), glow).rotateY(Math.PI / 2).translateZ(-1.55).translateY(3));
  for (const y of [1, 3.4, 5.8]) fridge.add(mesh(new THREE.BoxGeometry(1.6, 0.1, 5.8), matte(0xffe9c4, 0.3), -0.8, y, 0));
  const foods: [number, number, number][] = [[0x6fae4f, 1.5, -1.5], [0xd9483b, 1.45, 0.4], [0xf2c14e, 3.9, -0.8], [0x8d5fb0, 3.9, 1.3]];
  for (const [color, y, z] of foods) fridge.add(mesh(new THREE.SphereGeometry(0.45, 18, 14), matte(color, 0.4), -0.7, y, z));
  fridge.position.set(-6.2, 0, 1.5);
  group.add(fridge);
  return group;
}

function lights(): THREE.Object3D[] {
  const sky = new THREE.HemisphereLight(0x8fb0ff, 0x4a3020, 0.8);
  const moon = new THREE.DirectionalLight(0x9dbcff, 2.1);
  moon.position.set(17, 17, -5);
  moon.target.position.set(9.5, 0, 6);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  moon.shadow.bias = -0.0004;
  moon.shadow.normalBias = 0.03;
  Object.assign(moon.shadow.camera, { left: -17, right: 17, top: 14, bottom: -14, near: 1, far: 45 });
  const fridge = new THREE.PointLight(0xffa94d, 120, 30, 1.7);
  fridge.position.set(-4.5, 5, 3);
  const cakeGlow = new THREE.PointLight(0xffc9a0, 14, 7, 1.8);
  cakeGlow.position.set(22, 3.6, 11);
  return [sky, moon, moon.target, fridge, cakeGlow];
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
  scene.background = new THREE.Color(0x0c1222);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.12;
  setReflections(scene.environment);
  pmrem.dispose();

  const { group: cakeGroup, bites } = cake();
  scene.add(counter(), syrup(), ...zoneModels(), cakeGroup, backdrop(), ...lights());
  scene.add(mug(0xc94f4f, 2.5, -2.4, 0.6), plates(6, -2.3), utensils(19, -2.5), mug(0x4f7fc9, 22.4, 3.2, -0.8));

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
