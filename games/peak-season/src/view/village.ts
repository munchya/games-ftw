import * as THREE from 'three';
import { seeded } from '../../../shared/random';
import { closest } from '../sim/network';
import type { Resort } from '../sim/resort';
import type { Point, Terrain } from '../sim/terrain';
import { box, merged, painted, SCALE, toy } from './world';

/** A roof with its ridge along z. */
function gable(width: number, height: number, depth: number, y: number, hex: number): THREE.BufferGeometry {
  const shape = new THREE.Shape([new THREE.Vector2(-width / 2, 0), new THREE.Vector2(width / 2, 0), new THREE.Vector2(0, height)]);
  return painted(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }).translate(0, y, -depth / 2), hex);
}

function house(wall: number, roof: number): THREE.BufferGeometry {
  return merged(
    box(0.24, 0.2, 0.28, 0, 0.08, 0, wall),
    gable(0.24, 0.13, 0.27, 0.18, wall),
    gable(0.34, 0.17, 0.33, 0.17, roof).translate(0, 0, -0.012),
    gable(0.32, 0.17, 0.31, 0.195, 0xffffff).translate(0, 0, -0.02),
    box(0.05, 0.08, 0.01, 0, 0.04, 0.145, 0x4a3326),
    box(0.04, 0.04, 0.01, 0.07, 0.11, 0.145, 0xffd98a),
    box(0.04, 0.04, 0.01, -0.07, 0.11, 0.145, 0xffd98a),
  );
}

export interface VillageModel {
  group: THREE.Group;
  /** Moves houses out of the way of lifts and slopes by hiding them. */
  clearFor(resort: Resort): void;
}

/** A handful of toy houses around a clock tower. */
export function villageModel(terrain: Terrain, village: Point): VillageModel {
  const group = new THREE.Group();
  const random = seeded(3);
  const put = (geometry: THREE.BufferGeometry, x: number, z: number, turn = 0, size = 1) => {
    const m = new THREE.Mesh(geometry, toy);
    m.position.set(x * SCALE, (terrain.height(x, z) - 3) * SCALE, z * SCALE);
    m.rotation.y = turn;
    m.scale.setScalar(size);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  };
  const styles = [house(0xb5713f, 0x7a4326), house(0xf0dfc2, 0x8d3b2f), house(0x9c5a3c, 0x54382c)];
  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2 + random() * 0.3;
    const away = 58 + (i % 3) * 34 + random() * 12;
    put(styles[i % 3], village.x + Math.cos(angle) * away, village.z + Math.sin(angle) * away, -angle + Math.PI / 2, 0.95 + random() * 0.35);
  }
  put(
    merged(
      box(0.16, 0.62, 0.16, 0, 0.3, 0, 0xf4ead6),
      painted(new THREE.ConeGeometry(0.15, 0.28, 4).rotateY(Math.PI / 4).translate(0, 0.75, 0), 0x8d3b2f),
      painted(new THREE.CylinderGeometry(0.05, 0.05, 0.17, 16).rotateX(Math.PI / 2).translate(0, 0.5, 0), 0x2b3350),
    ),
    village.x,
    village.z,
    0.5,
  );
  return {
    group,
    clearFor({ lifts, slopes }) {
      for (const m of group.children) {
        const at = { x: m.position.x / SCALE, z: m.position.z / SCALE };
        const paths = [...slopes.map(s => s.path), ...lifts.map(l => [{ ...l.bottom, at: 0 }, { ...l.top, at: l.length }])];
        m.visible = paths.every(path => closest(path, at).away > 34);
      }
    },
  };
}
