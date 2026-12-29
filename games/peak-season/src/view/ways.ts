import * as THREE from 'three';
import type { Way } from '../sim/ways';
import type { Terrain } from '../sim/terrain';
import { SCALE } from './world';

/** Meters: half as wide as the arrow, half as wide as its head, how long the head is, and how thick the light edge around it. */
const ARROW = { half: 11, wing: 38, head: 80, edge: 7 };

/** An arrow lying on the ground, visible through whatever stands on it. */
function arrow(terrain: Terrain, { from, to, length }: Way, grow: number, hex: number, order: number): THREE.Mesh {
  const way = { x: (to.x - from.x) / length, z: (to.z - from.z) / length };
  const { half, wing, head } = ARROW;
  const position: number[] = [];
  const index: number[] = [];
  const row = (at: number, wide: number) => {
    for (const side of [-1, 1]) {
      const [x, z] = [from.x + way.x * at - way.z * wide * side, from.z + way.z * at + way.x * wide * side];
      position.push(x * SCALE, (terrain.height(x, z) + 8) * SCALE, z * SCALE);
    }
  };
  const neck = length - head;
  const rows = Math.ceil(neck / 25);
  for (let i = 0; i <= rows; i++) row(-grow + ((neck + grow - grow * 0.6) * i) / rows, half + grow);
  row(neck - grow * 0.6, wing + grow * 1.6);
  for (let i = 1; i <= 4; i++) row(neck - grow * 0.6 + ((head + grow * 2) * i) / 4, (wing + grow * 1.6) * (1 - i / 4));
  for (let i = 0; i < position.length / 6 - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: hex, depthTest: false, transparent: true, side: THREE.DoubleSide, fog: false }));
  mesh.renderOrder = order;
  return mesh;
}

export const wayArrow = (terrain: Terrain, way: Way): THREE.Mesh[] => [arrow(terrain, way, ARROW.edge, 0xffffff, 6), arrow(terrain, way, 0, 0x113f3c, 7)];
