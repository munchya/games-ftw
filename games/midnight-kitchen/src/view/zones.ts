import * as THREE from 'three';
import { ZONES } from '../data/map';
import type { Zone } from '../sim/types';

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
  const pale = new THREE.MeshStandardMaterial({ color: 0xd9a868, roughness: 0.6 });
  const groove = new THREE.MeshStandardMaterial({ color: 0x9c6b38, roughness: 0.8 });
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

/** Spilled water: overlapping round blobs, kept inside its tiles. */
function puddle(width: number, depth: number): THREE.Group {
  const group = new THREE.Group();
  const water = new THREE.MeshPhysicalMaterial({ color: 0x2f86c9, roughness: 0.12, emissive: 0x0d3c66, emissiveIntensity: 0.6 });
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
}

const BUILDERS: Record<Zone, (width: number, depth: number) => THREE.Group> = { board, stove, water: puddle };

export function zoneModels(): THREE.Group[] {
  return ZONES.map(({ zone, from, to }) => {
    const model = BUILDERS[zone](to.x - from.x + 1, to.y - from.y + 1);
    model.position.set((from.x + to.x) / 2, 0, (from.y + to.y) / 2);
    return model;
  });
}
