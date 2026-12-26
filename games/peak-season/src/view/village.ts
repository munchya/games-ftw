import * as THREE from 'three';
import { seeded } from '../../../shared/random';
import type { Point, Terrain } from '../sim/terrain';
import { box, merged, painted, SCALE, toy } from './world';

function house(wall: number, roof: number): THREE.BufferGeometry {
  const top = painted(new THREE.CylinderGeometry(0.17, 0.17, 0.34, 3).rotateX(Math.PI / 2).rotateZ(Math.PI).rotateZ(Math.PI).scale(1, 0.72, 1).translate(0, 0.23, 0), roof);
  const snow = painted(new THREE.CylinderGeometry(0.17, 0.17, 0.3, 3).rotateX(Math.PI / 2).scale(1, 0.72, 1).translate(0, 0.25, 0), 0xffffff);
  return merged(box(0.24, 0.2, 0.28, 0, 0.08, 0, wall), top, snow, box(0.05, 0.08, 0.01, 0, 0.04, 0.145, 0x4a3326), box(0.04, 0.04, 0.01, 0.07, 0.11, 0.145, 0xffd98a), box(0.04, 0.04, 0.01, -0.07, 0.11, 0.145, 0xffd98a));
}

/** A handful of toy houses around a clock tower. */
export function villageModel(terrain: Terrain, village: Point): THREE.Group {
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
  for (let i = 0; i < 11; i++) {
    const angle = (i / 11) * Math.PI * 2 + random() * 0.3;
    const away = 75 + (i % 3) * 38 + random() * 14;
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
  return group;
}
