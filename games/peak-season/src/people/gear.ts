import * as THREE from 'three';
import { ball, bone, box, coarse, merged, painted, soft } from '../view/world';
import type { Detail } from './bodies';
import type { Stuff } from './cloth';

const DARK = 0x1a1f2e;
const STEEL = 0xb4bcc9;
const WHITE = 0xffffff;

/** A boot with its buckles, standing on a binding. The plastic is white here and gets its color later. */
const boot = (): THREE.BufferGeometry => {
  const lower = soft(0.102, 0.088, 0.292, 0, 0.096, 0.03, WHITE, 0.42);
  const cuff = painted(new THREE.CylinderGeometry(0.07, 0.059, 0.2, 16).scale(1, 1, 1.12).rotateX(0.24).translate(0, 0.232, 0.006), 0xd9d9d9);
  return merged(
    lower, cuff,
    // Soles, with the edges that the binding holds.
    soft(0.07, 0.022, 0.32, 0, 0.055, 0.03, 0x24262c), box(0.066, 0.018, 0.02, 0, 0.066, 0.198, 0x24262c), box(0.066, 0.018, 0.02, 0, 0.066, -0.134, 0x24262c),
    // The tongue and the liner that looks out at the top.
    soft(0.062, 0.19, 0.05, 0, 0.21, 0.07, 0x8d8d8d, 0.45).rotateX(0.1), painted(new THREE.CylinderGeometry(0.066, 0.066, 0.045, 14).scale(1, 1, 1.1).translate(0, 0.335, 0.03), DARK),
    painted(new THREE.CylinderGeometry(0.0735, 0.0725, 0.028, 16, 1, true).scale(1, 1, 1.12).rotateX(0.24).translate(0, 0.3, 0.022), 0x24262c),
    ...[[0.105, 0.125], [0.13, 0.085], [0.2, 0.068], [0.262, 0.084]].flatMap(([y, z]) => [
      box(0.112, 0.013, 0.026, 0, y, z, 0xb4bcc9), ...[-1, 1].map(x => soft(0.014, 0.02, 0.05, x * 0.056, y, z - 0.022, 0xe6eaf0)),
    ]),
  );
};

type Section = [z: number, half: number, up: number, thick: number];
/** The body of a ski or board from cross sections, with beveled edges. Its top carries the picture. */
function plank(sections: Section[], widest: number): THREE.BufferGeometry {
  const position: number[] = [];
  const color: number[] = [];
  const uv: number[] = [];
  const [first, last] = [sections[0][0], sections[sections.length - 1][0]];
  const around = ([z, half, up, thick]: Section) => [[half, 0], [half, thick * 0.55], [half * 0.88, thick], [-half * 0.88, thick], [-half, thick * 0.55], [-half, 0]].map(([x, y]) => [x, up + y, z]);
  for (let i = 1; i < sections.length; i++) {
    const [a, b] = [around(sections[i - 1]), around(sections[i])];
    for (let k = 0; k < 6; k++) {
      const n = (k + 1) % 6;
      const shade = k === 2 ? 1 : k === 1 || k === 3 ? 0.92 : k === 5 ? 0.14 : 0.3;
      for (const [x, y, z] of [a[k], a[n], b[k], b[k], a[n], b[n]]) {
        position.push(x, y, z);
        color.push(shade, shade, shade);
        // Seen from behind, the left side is +x.
        uv.push(0.5 - (x / widest) * 0.48, (z - first) / (last - first));
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  return geometry;
}
/** Meters that the model of a ski is long. */
export const SKI = 1.75;
/** Round at the front, a narrow waist, thick under the boot, and a flat tail that only just lifts. */
const ski = () =>
  plank([
    [-0.81, 0.03, 0.022, 0.006], [-0.8, 0.043, 0.018, 0.007], [-0.77, 0.049, 0.006, 0.008], [-0.6, 0.0465, 0, 0.011], [-0.42, 0.0415, 0, 0.015], [-0.2, 0.0365, 0, 0.02], [0.05, 0.034, 0, 0.022], [0.28, 0.0365, 0, 0.019], [0.48, 0.0425, 0, 0.014],
    [0.66, 0.0515, 0, 0.01], [0.74, 0.0555, 0.004, 0.009], [0.79, 0.0565, 0.014, 0.008], [0.84, 0.054, 0.032, 0.008], [0.88, 0.047, 0.055, 0.007], [0.91, 0.036, 0.077, 0.007], [0.93, 0.021, 0.093, 0.006], [0.938, 0.006, 0.1, 0.005],
  ], 0.0565);
const board = () =>
  plank([
    [-0.79, 0.02, 0.085, 0.009], [-0.785, 0.06, 0.08, 0.009], [-0.765, 0.098, 0.062, 0.01], [-0.73, 0.127, 0.036, 0.01], [-0.68, 0.144, 0.013, 0.011], [-0.6, 0.149, 0, 0.012], [-0.4, 0.139, 0, 0.013], [-0.2, 0.129, 0, 0.014], [0, 0.126, 0, 0.014],
    [0.2, 0.129, 0, 0.014], [0.4, 0.139, 0, 0.013], [0.6, 0.149, 0, 0.012], [0.68, 0.144, 0.013, 0.011], [0.73, 0.127, 0.036, 0.01], [0.765, 0.098, 0.062, 0.01], [0.785, 0.06, 0.08, 0.009], [0.79, 0.02, 0.085, 0.009],
  ], 0.149);
/** What holds a boot on a ski: a plate, the toe with its two wings, the heel with its lever, and brakes. */
const binding = (): THREE.BufferGeometry =>
  merged(
    box(0.062, 0.016, 0.52, 0, 0.028, 0.03, 0x2a2c33), box(0.066, 0.005, 0.12, 0, 0.038, 0.24, 0x9aa1ad), box(0.066, 0.005, 0.17, 0, 0.038, -0.19, 0x9aa1ad),
    soft(0.058, 0.044, 0.075, 0, 0.062, 0.252, 0xd22630, 0.35), soft(0.04, 0.02, 0.03, 0, 0.088, 0.256, 0x24262c), ...[-1, 1].map(x => soft(0.018, 0.026, 0.05, x * 0.036, 0.068, 0.206, 0x24262c)),
    soft(0.06, 0.07, 0.085, 0, 0.074, -0.19, 0xd22630, 0.35), soft(0.042, 0.02, 0.1, 0, 0.112, -0.215, 0x24262c).rotateX(-0.08), box(0.05, 0.02, 0.03, 0, 0.098, -0.15, 0x24262c),
    ...[-1, 1].map(x => bone([x * 0.047, 0.045, -0.1], [x * 0.056, 0.062, -0.245], 0.0045, 0.0045, STEEL, 6)),
  );
/** A snowboard binding: base, high back and two straps. It sits across the board. */
const strapped = (): THREE.BufferGeometry =>
  merged(
    soft(0.13, 0.024, 0.25, 0, 0.026, 0.01, 0x24262c), soft(0.11, 0.21, 0.022, 0, 0.16, -0.128, 0x3a3d46, 0.45).rotateX(0.06),
    painted(new THREE.TorusGeometry(0.082, 0.012, 6, 16, Math.PI).scale(0.86, 1.05, 2.1).rotateX(0.5).translate(0, 0.075, 0.075), 0x24262c), painted(new THREE.TorusGeometry(0.066, 0.01, 6, 16, Math.PI).scale(0.95, 0.9, 2).translate(0, 0.06, 0.15), 0x24262c),
    soft(0.022, 0.026, 0.05, 0.078, 0.1, 0.09, STEEL), soft(0.02, 0.022, 0.04, 0.068, 0.08, 0.15, STEEL),
  );
/** A pole from the hand (0) down to -1.12: a shaped grip with its strap, a shaft and a basket. */
const pole = (): THREE.BufferGeometry =>
  merged(
    bone([0, 0.055, 0], [0, -0.1, 0], 0.0165, 0.0135, DARK, 10), ball(0.0205, 0, 0.056, 0, DARK, 10), ...[-0.03, 0.0, 0.03].map(y => painted(new THREE.TorusGeometry(0.0165, 0.0035, 5, 10).rotateX(Math.PI / 2).translate(0, y - 0.03, 0), 0x3a3f4e)),
    bone([0, -0.1, 0], [0, -0.42, 0], 0.0095, 0.009, WHITE, 9), bone([0, -0.42, 0], [0, -0.5, 0], 0.0092, 0.009, 0x24262c, 9), bone([0, -0.5, 0], [0, -1.04, 0], 0.009, 0.0065, WHITE, 9), bone([0, -1.04, 0], [0, -1.13, 0], 0.0055, 0.003, STEEL, 6),
    painted(new THREE.CylinderGeometry(0.012, 0.04, 0.016, 12).translate(0, -1.055, 0), DARK), painted(new THREE.TorusGeometry(0.036, 0.0045, 5, 12, Math.PI * 1.4).scale(0.6, 1.3, 1).rotateY(Math.PI / 2).translate(0, 0.01, -0.03), DARK),
  );

/** How people get down the mountain, or that they walk. */
export type Kit = 'skis' | 'board' | 'winter';
/** Something hard that moves with one bone. */
export interface Gear {
  shape: THREE.BufferGeometry;
  bone: string;
  stuff: Stuff;
}
const both = (make: () => THREE.BufferGeometry, bone: string, stuff: Stuff): Gear[] => ['R', 'L'].map(s => ({ shape: make(), bone: bone + s, stuff }));
/** What people have on their feet and in their hands. */
export function gearFor(kit: Kit, detail: Detail): Gear[] {
  const make = (): Gear[] => {
    if (kit === 'winter') return [];
    if (kit === 'board') return [...both(boot, 'boot', 'boot'), ...both(strapped, 'boot', 'plain'), { shape: board(), bone: 'board', stuff: 'board' }];
    return [...both(boot, 'boot', 'boot'), ...both(ski, 'ski', 'ski'), ...both(binding, 'ski', 'plain'), ...both(pole, 'pole', 'pole')];
  };
  return detail === 'middle' || detail === 'map' ? coarse(make) : make();
}
