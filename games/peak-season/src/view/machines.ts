import * as THREE from 'three';
import { box, GLASS, merged, painted } from './world';

/** A snowmobile with someone on it, facing +z. */
export const snowmobile = (jacket: number): THREE.BufferGeometry =>
  merged(
    box(0.03, 0.016, 0.075, 0, 0.012, -0.008, 0x20242e), box(0.036, 0.018, 0.06, 0, 0.028, 0.012, jacket), box(0.024, 0.01, 0.04, 0, 0.034, -0.025, 0x1a1f2e),
    ...[-0.016, 0.016].map(x => box(0.007, 0.004, 0.05, x, 0.003, 0.05, 0x4c5568)), box(0.03, 0.014, 0.003, 0, 0.045, 0.036, 0x9cc4e4), box(0.014, 0.007, 0.004, 0, 0.032, 0.044, GLASS),
    painted(new THREE.BoxGeometry(0.03, 0.034, 0.022).rotateX(0.15).translate(0, 0.057, -0.016), jacket), box(0.03, 0.01, 0.02, 0, 0.038, -0.01, 0x2b3247),
    painted(new THREE.SphereGeometry(0.0135, 10, 8).translate(0, 0.086, -0.013), 0xf4f6fa),
  );

/** The body of a helicopter, facing +z. */
export const helicopter = (paint: number): THREE.BufferGeometry =>
  merged(
    painted(new THREE.SphereGeometry(0.07, 14, 10).scale(0.85, 0.85, 1.35).translate(0, 0.075, 0), paint),
    painted(new THREE.SphereGeometry(0.055, 14, 10).scale(0.9, 0.8, 1).translate(0, 0.083, 0.05), 0x9cc4e4),
    painted(new THREE.CylinderGeometry(0.008, 0.02, 0.18, 8).rotateX(-Math.PI / 2).translate(0, 0.09, -0.16), paint),
    box(0.006, 0.06, 0.03, 0, 0.115, -0.245, 0xf4f6fa), box(0.06, 0.006, 0.02, 0, 0.095, -0.235, 0xf4f6fa),
    box(0.012, 0.03, 0.012, 0, 0.145, 0, 0x2b3247),
    ...[-0.045, 0.045].flatMap(x => [box(0.006, 0.006, 0.17, x, 0.003, 0.01, 0x2b3247), box(0.004, 0.03, 0.004, x, 0.018, 0.05, 0x2b3247), box(0.004, 0.03, 0.004, x, 0.018, -0.03, 0x2b3247)]),
  );
export const rotor = (): THREE.BufferGeometry => merged(box(0.42, 0.003, 0.018, 0, 0.162, 0, 0x2b3247), box(0.018, 0.003, 0.42, 0, 0.162, 0, 0x2b3247));

/** A helicopter whose blades turn. */
export class Helicopter {
  readonly group = new THREE.Group();
  private readonly blades: THREE.Mesh;

  constructor(paint: number, material: THREE.Material) {
    this.blades = new THREE.Mesh(rotor(), material);
    this.group.add(new THREE.Mesh(helicopter(paint), material), this.blades);
    this.group.visible = false;
  }

  /** `turn` is where it flies to. */
  fly(at: THREE.Vector3, turn: number, time: number, size: number): void {
    this.group.visible = true;
    this.group.position.copy(at);
    this.group.position.y += Math.sin(time * 2.1) * 0.03;
    this.group.rotation.set(0.12, turn, Math.sin(time * 1.4) * 0.05, 'YXZ');
    this.group.scale.setScalar(size * 1.2);
    this.blades.rotation.y = time * 26;
  }
}
