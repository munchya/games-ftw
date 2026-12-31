import * as THREE from 'three';
import { TOWER_KINDS } from '../data/towers';
import type { TowerKind } from '../sim/types';
import { towerRig } from './towers';

/** Pictures of every tower at every level, as addresses for an image. */
export type Portraits = Record<TowerKind, [string, string, string]>;

const SIZE = 160;
const BACKDROPS: Record<TowerKind, number> = { arrow: 0x4a2430, cannon: 0x4d3a1c, frost: 0x1c3a5c, sniper: 0x2c4420, mill: 0x3a3050, coffee: 0x4a2f20 };

/** Photographs the real models. It borrows the game's canvas, so do this before the first frame. */
export function portraits(renderer: THREE.WebGLRenderer): Portraits {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext('2d')!;
  const before = renderer.getSize(new THREE.Vector2());
  const ratio = renderer.getPixelRatio();
  renderer.setPixelRatio(1);
  renderer.setSize(SIZE, SIZE, false);

  const scene = new THREE.Scene();
  const key = new THREE.DirectionalLight(0xfff0d8, 3.4);
  key.position.set(-2, 4, 4);
  const rim = new THREE.DirectionalLight(0x9cc4ff, 2);
  rim.position.set(3, 2, -3);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x6a5a60, 1.6), key, rim);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
  camera.position.set(0, 2.3, 4);
  camera.lookAt(0, 0.79, 0);

  const take = (kind: TowerKind, level: 0 | 1 | 2): string => {
    const rig = towerRig(kind, level);
    rig.model.rotation.y = 0.55;
    scene.background = new THREE.Color(BACKDROPS[kind]);
    scene.add(rig.model);
    renderer.render(scene, camera);
    // Has to happen right away: the canvas is wiped once this task ends.
    ctx.drawImage(renderer.domElement, 0, 0, SIZE, SIZE);
    scene.remove(rig.model);
    rig.dispose();
    return canvas.toDataURL('image/png');
  };
  const all = Object.fromEntries(TOWER_KINDS.map(kind => [kind, [take(kind, 0), take(kind, 1), take(kind, 2)]])) as Portraits;

  renderer.setPixelRatio(ratio);
  renderer.setSize(before.x, before.y, false);
  return all;
}
