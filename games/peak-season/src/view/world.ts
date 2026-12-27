import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** World units per meter: one unit is 100 m. */
export const SCALE = 0.01;

export const SLOPE_COLORS = { green: 0x35a853, blue: 0x2f7de1, red: 0xe0402f, black: 0x23232e } as const;
/** Shown where a slope would be too steep to allow. */
export const FORBIDDEN = 0xb026c9;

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

export const toy = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
toy.onBeforeCompile = shader => {
  shader.uniforms.nightGlow = nightGlow;
  const { r, g, b } = new THREE.Color(GLASS);
  shader.fragmentShader = `uniform float nightGlow;\n${shader.fragmentShader}`.replace(
    '#include <emissivemap_fragment>',
    `#include <emissivemap_fragment>
    totalEmissiveRadiance += vColor.rgb * nightGlow * 1.3 * step(distance(vColor.rgb, vec3(${r.toFixed(4)}, ${g.toFixed(4)}, ${b.toFixed(4)})), 0.03);`,
  );
};

/** Throws models away, except geometry that others still use. */
export function dispose(group: THREE.Object3D, ...shared: (THREE.BufferGeometry | undefined)[]): void {
  group.removeFromParent();
  group.traverse(child => {
    if (child instanceof THREE.InstancedMesh) child.dispose();
    if ((child instanceof THREE.Mesh || child instanceof THREE.Line) && !shared.includes(child.geometry)) child.geometry.dispose();
  });
}
