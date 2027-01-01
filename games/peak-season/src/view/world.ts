import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { grained } from './grain';
import { surfaced } from './surfaces';

/** World units per meter: one unit is 100 m. */
export const SCALE = 0.01;

export const SLOPE_COLORS = { green: 0x35a853, blue: 0x2f7de1, red: 0xe0402f, black: 0x23232e } as const;
/** Shown where a slope would be too steep to allow. */
export const FORBIDDEN = 0xb026c9;

/** The mountain by height: 0 is the village, 1 the highest place, and -1 is `BELOW` meters under the village. */
export const HEIGHT_COLORS = [
  { at: -1, color: 0x3f7f9c },
  { at: -0.08, color: 0xa9d3dc },
  { at: 0, color: 0xf6f3e4 },
  { at: 0.3, color: 0xffd873 },
  { at: 0.65, color: 0xf58a2c },
  { at: 1, color: 0xb0301c },
];
export const BELOW = 250;

/** People are drawn this many times larger when the camera is so far away that details can't be seen. */
export const FAR = 1.6;

/** Paints a whole geometry one color, ready for merging. */
export function painted(geometry: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const piece = geometry.index ? geometry.toNonIndexed() : geometry;
  piece.deleteAttribute('uv');
  const { r, g, b } = new THREE.Color(hex);
  const count = piece.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colors.set([r, g, b], i * 3);
  piece.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return piece;
}

export const merged = (...pieces: THREE.BufferGeometry[]): THREE.BufferGeometry => mergeGeometries(pieces);

export const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number): THREE.BufferGeometry =>
  painted(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex);

/** The color of lit windows and lamps. Anything painted with it glows at night. */
export const GLASS = 0xffd68a;
/** 0 by day, 1 at night. */
export const nightGlow = { value: 0 };

/** `still` is for things that never move: each one then looks a bit different. */
function toyMaterial(still: boolean, snowy = still): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  const { r, g, b } = new THREE.Color(GLASS);
  const glass = `step(distance(vColor.rgb, vec3(${r.toFixed(4)}, ${g.toFixed(4)}, ${b.toFixed(4)})), 0.03)`;
  material.onBeforeCompile = shader => {
    shader.uniforms.nightGlow = nightGlow;
    shader.fragmentShader = `uniform float nightGlow;\n${shader.fragmentShader}`.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      totalEmissiveRadiance += vColor.rgb * nightGlow * 1.3 * ${glass};`,
    );
  };
  return grained(surfaced(material), { name: still ? 'still' : snowy ? 'snowy' : 'toy', look: 'thing', still, where: `1.0 - ${glass}`, caps: snowy ? 'roof' : undefined });
}
export const toy = toyMaterial(false);
export const stillToy = toyMaterial(true);
/** For buildings, whose roofs turn white when it snows. */
export const snowyToy = toyMaterial(false, true);

let plain = false;
/** Whether shapes are built from fewer pieces right now. */
export const isPlain = (): boolean => plain;
/** The same shape from fewer pieces, for looking at it from far away. */
export function coarse<T>(build: () => T): T {
  plain = true;
  try {
    return build();
  } finally {
    plain = false;
  }
}

/** A rounded stick from one point to another, thicker or thinner at each end. */
export function bone(from: [number, number, number], to: [number, number, number], r1: number, r2: number, hex: number, sides = 7): THREE.BufferGeometry {
  const [a, b] = [new THREE.Vector3(...from), new THREE.Vector3(...to)];
  const way = b.clone().sub(a);
  const stick = plain ? new THREE.CylinderGeometry(r2, r1, way.length(), sides > 8 ? 5 : 3, 1, true) : new THREE.CylinderGeometry(r2, r1, way.length(), sides);
  stick.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.clone().normalize()));
  return painted(stick.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), hex);
}

export const ball = (radius: number, x: number, y: number, z: number, hex: number, detail = 8): THREE.BufferGeometry =>
  painted((plain ? new THREE.OctahedronGeometry(radius) : new THREE.SphereGeometry(radius, detail, Math.max(4, Math.round(detail * 0.7)))).translate(x, y, z), hex);

/** A box with soft edges. */
export const soft = (w: number, h: number, d: number, x: number, y: number, z: number, hex: number, round = 0.3): THREE.BufferGeometry =>
  plain ? box(w, h, d, x, y, z, hex) : painted(new RoundedBoxGeometry(w, h, d, 1, Math.min(w, h, d) * round).translate(x, y, z), hex);

/** Throws models away, except geometry that others still use. */
export function dispose(group: THREE.Object3D, ...shared: (THREE.BufferGeometry | undefined)[]): void {
  group.removeFromParent();
  group.traverse(child => {
    if (child instanceof THREE.InstancedMesh) child.dispose();
    if ((child instanceof THREE.Mesh || child instanceof THREE.Line) && !shared.includes(child.geometry)) child.geometry.dispose();
  });
}
