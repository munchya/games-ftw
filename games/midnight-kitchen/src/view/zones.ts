import * as THREE from 'three';
import type { Track } from '../sim/path';
import type { MapId, Zone } from '../sim/types';
import { hdr } from './bake';
import { many, matte, spread } from './places/common';
import { chilled, dressed, wood } from './textures';

/** Zones stay this thin so towers can simply stand on the counter. */
const THIN = 0.045;

function solid(geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.receiveShadow = true;
  return mesh;
}

/** A pale cutting board with a groove along its edge. */
function board(width: number, depth: number): THREE.Group {
  const group = new THREE.Group();
  const pale = dressed(wood(512, 256, 3, [0xd9a868, 0xcf9a58, 0xe2b67c]), [1, 1], 1.5);
  const groove = matte(0x8a5a2c);
  const w = width - 0.12;
  const d = depth - 0.12;
  group.add(solid(new THREE.BoxGeometry(w, THIN, d), pale, 0, THIN / 2, 0));
  const y = THIN + 0.002;
  for (const side of [-1, 1]) {
    group.add(solid(new THREE.BoxGeometry(w - 0.2, 0.004, 0.05), groove, 0, y, side * (d / 2 - 0.12)));
    group.add(solid(new THREE.BoxGeometry(0.05, 0.004, d - 0.2), groove, side * (w / 2 - 0.12), y, 0));
  }
  return group;
}

/** A black glass hob with glowing rings and a warm light above it. */
function stove(width: number, depth: number): THREE.Group {
  const group = new THREE.Group();
  const glass = new THREE.MeshStandardMaterial({ color: 0x15151c, roughness: 0.25 });
  const rim = new THREE.MeshStandardMaterial({ color: 0x8d95a5, roughness: 0.4, metalness: 0.5 });
  const glow = new THREE.MeshBasicMaterial({ color: 0xff4a1c });
  group.add(solid(new THREE.BoxGeometry(width - 0.08, THIN * 0.7, depth - 0.08), rim, 0, THIN * 0.35, 0));
  group.add(solid(new THREE.BoxGeometry(width - 0.2, THIN, depth - 0.2), glass, 0, THIN / 2, 0));
  for (const radius of [0.35, 0.65, 0.95, 1.22]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(radius - 0.045, radius + 0.045, 56), glow);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = THIN + 0.004;
    group.add(ring);
  }
  const light = new THREE.PointLight(0xff5a24, 9, 5, 1.8);
  light.position.y = 1.3;
  group.add(light);
  return group;
}

/** Something spilled: overlapping round blobs, kept inside its tiles. */
const puddle = (color: number, glow: number) => (width: number, depth: number): THREE.Group => {
  const group = new THREE.Group();
  const water = new THREE.MeshPhysicalMaterial({ color, roughness: 0.12, emissive: glow, emissiveIntensity: 0.6 });
  const blobs: [x: number, z: number, r: number][] = [
    [-0.27, -0.1, 0.72], [0.02, 0.1, 0.8], [0.26, -0.08, 0.7], [-0.12, 0.24, 0.45],
    [0.14, -0.24, 0.45], [-0.4, 0.27, 0.2], [0.41, 0.28, 0.17], [0.42, -0.33, 0.12],
  ];
  for (const [x, z, r] of blobs) {
    group.add(solid(new THREE.CylinderGeometry(r, r + 0.03, THIN, 40), water, x * width, THIN / 2, z * depth));
  }
  const shine = new THREE.MeshBasicMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.55 });
  for (const [x, z, r] of [[-0.24, -0.2, 0.2], [0.2, -0.16, 0.13]]) {
    const spot = new THREE.Mesh(new THREE.CircleGeometry(r, 24), shine);
    spot.rotation.x = -Math.PI / 2;
    spot.scale.set(1.6, 0.6, 1);
    spot.position.set(x * width, THIN + 0.004, z * depth);
    group.add(spot);
  }
  return group;
};

/** An open book lying on its cover, with lines of print. */
function book(width: number, depth: number): THREE.Group {
  const group = new THREE.Group();
  const cover = matte(0x2f5a6e, 0.7);
  const paper = matte(0xf3e6c8, 0.9, 0.8);
  const ink = new THREE.MeshBasicMaterial({ color: 0x9b8a70 });
  group.add(solid(new THREE.BoxGeometry(width - 0.08, THIN * 0.6, depth - 0.08), cover, 0, THIN * 0.3, 0));
  for (const side of [-1, 1]) {
    const page = (width - 0.3) / 2;
    group.add(solid(new THREE.BoxGeometry(page, THIN, depth - 0.24), paper, side * (page / 2 + 0.02), THIN / 2, 0));
    for (let i = 0; i < 9; i++) {
      const long = page * (i % 4 === 3 ? 0.45 : 0.76);
      group.add(solid(new THREE.BoxGeometry(long, 0.004, 0.03), ink, side * (page / 2 + 0.02) - (page * 0.76 - long) / 2, THIN + 0.002, -depth / 2 + 0.3 + i * 0.17));
    }
  }
  return group;
}

/** A small charcoal grill: hot coals under bars. */
function grill(width: number, depth: number): THREE.Group {
  const group = new THREE.Group();
  const iron = new THREE.MeshStandardMaterial({ color: 0x2a2a30, roughness: 0.5, metalness: 0.4 });
  group.add(solid(new THREE.BoxGeometry(width - 0.08, THIN * 0.6, depth - 0.08), iron, 0, THIN * 0.3, 0));
  const tones = [0xff5a1c, 0xd93a10, 0x5a2015, 0x33211e].map((c, i) => new THREE.Color(c).multiplyScalar(i < 2 ? 1.6 : 1).getHex());
  group.add(many(new THREE.IcosahedronGeometry(0.1, 0).scale(1, 0.3, 1), new THREE.MeshBasicMaterial(), Array.from({ length: 130 }, (_, i) => ({
    at: [(spread(i) - 0.5) * (width - 0.35), THIN * 0.6, (spread(i, 1) - 0.5) * (depth - 0.35)], size: 0.7 + spread(i, 2) * 0.7, turn: i, color: tones[i % 4],
  }))));
  const bars = Math.round(width / 0.2);
  group.add(many(new THREE.BoxGeometry(0.035, 0.012, depth - 0.16), iron, Array.from({ length: bars }, (_, i) => ({ at: [((i + 0.5) / bars - 0.5) * (width - 0.16), THIN + 0.012, 0] }))));
  const light = new THREE.PointLight(0xff5a24, 7, 4.5, 1.8);
  light.position.y = 1.2;
  group.add(light);
  return group;
}

/** A spilled heap of sugar with cubes in it. */
function sugar(width: number, depth: number): THREE.Group {
  const group = new THREE.Group();
  const white = matte(0xfffaf2, 0.95, 1.2);
  for (const [x, z, r] of [[-0.2, -0.16, 0.27], [0.2, 0.15, 0.28], [0.18, -0.22, 0.2], [-0.22, 0.22, 0.2], [0, 0, 0.3]]) {
    group.add(solid(new THREE.CylinderGeometry(r * width * 0.94, r * width, THIN * 0.7, 32), white, x * width, THIN * 0.35, z * depth));
  }
  group.add(many(new THREE.OctahedronGeometry(0.03), new THREE.MeshBasicMaterial({ color: hdr(0xffffff, 1.15) }), Array.from({ length: 70 }, (_, i) => ({
    at: [(spread(i, 3) - 0.5) * width * 0.92, THIN * 0.8, (spread(i, 4) - 0.5) * depth * 0.92], size: 0.5 + spread(i, 5), turn: i,
  }))));
  // Along the edges between tiles, so a tower never stands in them.
  for (const [x, z, turn] of [[0, -0.42, 0.4], [0.03, 0.4, 0.9], [-0.44, 0.02, 0.2]]) {
    const cube = solid(new THREE.BoxGeometry(0.17, 0.17, 0.17), white, x * width, 0.1, z * depth);
    cube.rotation.y = turn;
    cube.castShadow = true;
    group.add(cube);
  }
  return group;
}

/** A sheet of ice with crystals growing on it. */
function frost(width: number, depth: number): THREE.Group {
  const group = new THREE.Group();
  const sheet = dressed(chilled(512, 0x8fd4f5, 0.2), [1, 0.7], 2, { emissive: 0x1f78b4, emissiveIntensity: 0.4 });
  group.add(solid(new THREE.BoxGeometry(width - 0.16, THIN * 0.8, depth - 0.16), sheet, 0, THIN * 0.4, 0));
  const lines = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 });
  for (let tx = 0; tx < Math.round(width); tx++) {
    for (let tz = 0; tz < Math.round(depth); tz++) {
      for (let arm = 0; arm < 3; arm++) {
        const line = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.004, 0.028), lines);
        line.position.set(tx + 0.5 - width / 2, THIN * 0.8 + 0.003 + arm * 0.0006, tz + 0.5 - depth / 2);
        line.rotation.y = (arm * Math.PI) / 3 + tx * 0.4 + tz * 0.7;
        group.add(line);
      }
    }
  }
  const crystal = new THREE.ConeGeometry(0.06, 0.3, 5).translate(0, 0.14, 0);
  group.add(many(crystal, sheet, Array.from({ length: 34 }, (_, i) => {
    const along = spread(i, 8) - 0.5;
    const side = i % 2 ? 1 : -1;
    const at: [number, number, number] = i % 3 ? [along * (width - 0.2), 0, side * (depth / 2 - 0.1)] : [side * (width / 2 - 0.1), 0, along * (depth - 0.2)];
    return { at, size: 0.5 + spread(i, 9) * 0.8, turn: i };
  })));
  return group;
}

/** The flat lid of an egg box, with eggs peeking out along the back. */
function eggBox(width: number, depth: number): THREE.Group {
  const group = new THREE.Group();
  const card = matte(0xa89a86, 1, 1.8);
  const dent = matte(0x7a6c5c, 1, 1.8);
  group.add(solid(new THREE.BoxGeometry(width - 0.1, THIN, depth - 0.1), card, 0, THIN / 2, 0));
  const cups = [-0.25, 0.25].flatMap(x => [-0.25, 0.25].map(z => ({ at: [x * width, THIN + 0.003, z * depth] as [number, number, number] })));
  group.add(many(new THREE.RingGeometry(0.36, 0.42, 32).rotateX(-Math.PI / 2), dent, cups));
  const shell = new THREE.MeshStandardMaterial({ color: 0xffe3c4, roughness: 0.5 });
  for (const x of [-0.02, 0.02]) {
    const egg = solid(new THREE.SphereGeometry(0.13, 18, 14), shell, x * width * 6, 0.12, 0);
    egg.scale.set(0.85, 0.9, 1.1);
    egg.castShadow = true;
    group.add(egg);
  }
  return group;
}

type Builder = (width: number, depth: number) => THREE.Group;

/** The same zone is a different thing in every place. */
const BUILDERS: Record<MapId, Partial<Record<Zone, Builder>>> = {
  kitchen: { board, stove, water: puddle(0x2f86c9, 0x0d3c66) },
  picnic: { board: book, stove: grill, sugar, water: puddle(0xffd23a, 0x7a4c00) },
  fridge: { board: eggBox, frost, water: puddle(0xf4f7fb, 0x46515c) },
};

export function zoneModels({ id, map }: Track): THREE.Group[] {
  return map.zones.map(({ zone, from, to }) => {
    const model = BUILDERS[id][zone]!(to.x - from.x + 1, to.y - from.y + 1);
    model.position.set((from.x + to.x) / 2, 0, (from.y + to.y) / 2);
    return model;
  });
}
