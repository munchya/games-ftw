import * as THREE from 'three';
import { bake, ball, cached, material, solid, tube, type Part } from './bake';

/** The spout ends this high above the spot it pours on. */
export const SPOUT_HEIGHT = 2.3;

const GOLD = { color: 0xffc23a, metal: 1, rough: 0.2 };
const RED = { color: 0xd3221c, rough: 0.16, metal: 0.1 };

/** The end of the spout is at the origin and the pot hangs to its right. */
function pot(): THREE.BufferGeometry {
  const x = 1.05;
  const y = -0.32;
  const at = (dx: number, dy: number): [number, number, number] => [x + dx, y + dy, 0];
  const body = new THREE.LatheGeometry(
    [[0, -0.42], [0.5, -0.42], [0.62, -0.3], [0.64, -0.1], [0.54, 0.16], [0.36, 0.34], [0.3, 0.36], [0, 0.36]].map(([r, h]) => new THREE.Vector2(r, h)),
    40,
  );
  const spout = new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3([[-0.48, -0.16], [-0.72, -0.06], [-0.84, 0.16], [-1.05, 0.32]].map(([dx, dy]) => new THREE.Vector3(x + dx, y + dy, 0))),
    20, 0.085, 14,
  );
  const parts: Part[] = [
    { geometry: body, ...RED, at: at(0, 0) },
    { geometry: tube(0.645, 0.645, 0.09, 40), color: 0xfff3dc, rough: 0.2, at: at(0, -0.13) },
    { geometry: tube(0.52, 0.52, 0.05, 40), ...GOLD, at: at(0, -0.43) },
    { geometry: spout, ...RED },
    { geometry: new THREE.TorusGeometry(0.095, 0.022, 10, 24), ...GOLD, at: [0.02, -0.01, 0], turn: [0, 1.2, 0] },
    { geometry: new THREE.SphereGeometry(0.31, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2), ...RED, at: at(0, 0.34), scale: [1, 0.45, 1] },
    { geometry: new THREE.TorusGeometry(0.31, 0.025, 8, 36), ...GOLD, at: at(0, 0.35), turn: [Math.PI / 2, 0, 0] },
    { geometry: ball(0.075), color: 0x241c22, rough: 0.3, at: at(0, 0.54) },
    { geometry: new THREE.TorusGeometry(0.46, 0.05, 10, 32, Math.PI), color: 0x241c22, rough: 0.35, at: at(0, 0.3) },
  ];
  return bake(parts);
}

const ease = (t: number) => THREE.MathUtils.smoothstep(t, 0, 1);

/** A kettle that tips over the origin; `pose` moves it, with `t` from 0 to 1, and tells whether it pours. */
export function kettle(): { object: THREE.Group; pose(t: number): boolean } {
  const vessel = solid('kettle', cached('kettle', pot), material);
  vessel.position.y = SPOUT_HEIGHT;
  const water = new THREE.Mesh(
    cached('water', () => new THREE.CylinderGeometry(0.1, 0.24, 1, 18, 1, true).translate(0, 0.5, 0)),
    cached('water look', () => new THREE.MeshStandardMaterial({ color: 0xcfeaff, emissive: 0x9fd4ff, emissiveIntensity: 0.55, roughness: 0.05, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false })),
  );
  const object = new THREE.Group().add(vessel, water);
  return {
    object,
    pose(t) {
      const here = ease(t / 0.08) * (1 - ease((t - 0.86) / 0.14));
      vessel.scale.setScalar(0.3 + 0.7 * here);
      vessel.visible = here > 0;
      vessel.rotation.z = 0.35 + 0.5 * ease(t / 0.12) - 0.7 * ease((t - 0.62) / 0.25);
      const pouring = t < 0.66;
      water.visible = pouring;
      const thick = (1 - ease((t - 0.5) / 0.16)) * (1 + 0.12 * Math.sin(t * 90));
      water.scale.set(thick, SPOUT_HEIGHT, thick);
      return pouring;
    },
  };
}
