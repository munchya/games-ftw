import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/*
 * Models are baked into a few meshes that all share one material, so a full
 * counter stays cheap to draw. Color, roughness, metalness and glow are kept
 * per vertex, which lets one mesh be wood, brass and hot coal at once.
 */

export type Vec = [number, number, number];

export interface Part {
  geometry: THREE.BufferGeometry;
  color: number;
  at?: Vec;
  turn?: Vec;
  scale?: Vec;
  rough?: number;
  metal?: number;
  /** Light given off, as a multiple of the color; above 1 it blooms. */
  glow?: number;
}

export const material = new THREE.MeshStandardMaterial({ vertexColors: true });
material.onBeforeCompile = shader => {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec3 surface;\nvarying vec3 vSurface;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurface = surface;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vSurface;')
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurface.x;')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurface.y;')
    .replace(
      '#include <emissivemap_fragment>',
      `totalEmissiveRadiance += vColor.rgb * vSurface.z;
      // A thin cool rim lifts the models off the dark counter.
      float rim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
      totalEmissiveRadiance += rim * (vColor.rgb * 0.35 + vec3(0.05, 0.07, 0.12));`,
    );
};

export const icyMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true,
  color: 0x9fd8ff,
  emissive: 0x2f8fe0,
  emissiveIntensity: 0.75,
  roughness: 0.2,
});

/** For the instant a bug is hit. A tint only, so a bug under constant fire keeps its face. */
export const hitMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, emissive: 0xffb070, emissiveIntensity: 0.32 });

export const iceMaterial = new THREE.MeshPhysicalMaterial({
  color: 0x6fb8e8,
  emissive: 0x1470c8,
  emissiveIntensity: 0.35,
  roughness: 0.08,
  clearcoat: 1,
  transparent: true,
  opacity: 0.78,
  flatShading: true,
});

/** What the shiny parts mirror; the room's own reflections are kept too dim for metal. */
export function setReflections(texture: THREE.Texture): void {
  for (const m of [material, iceMaterial]) {
    m.envMap = texture;
    m.envMapIntensity = 0.4;
    m.needsUpdate = true;
  }
}

/** A color bright enough to bloom. */
export const hdr = (color: number, strength: number) => new THREE.Color(color).multiplyScalar(strength);

export function bake(parts: Part[]): THREE.BufferGeometry {
  const tone = new THREE.Color();
  const matrix = new THREE.Matrix4();
  const pieces = parts.map(({ geometry, color, at = [0, 0, 0], turn = [0, 0, 0], scale = [1, 1, 1], rough = 0.45, metal = 0, glow = 0 }) => {
    const piece = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    piece.deleteAttribute('uv');
    matrix.compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(...scale));
    piece.applyMatrix4(matrix);
    tone.set(color);
    const count = piece.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    const surface = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      tone.toArray(colors, i * 3);
      surface.set([rough, metal, glow], i * 3);
    }
    piece.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    piece.setAttribute('surface', new THREE.BufferAttribute(surface, 3));
    return piece;
  });
  return mergeGeometries(pieces);
}

export const ball = (r: number) => new THREE.SphereGeometry(r, 16, 12);
export const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
export const tube = (top: number, bottom: number, h: number, sides = 20) => new THREE.CylinderGeometry(top, bottom, h, sides);
export const FORWARD: Vec = [Math.PI / 2, 0, 0];

const cache = new Map<string, unknown>();

/** Makes something once per key, so every copy of a model shares its geometry. */
export function cached<T>(key: string, make: () => T): T {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key) as T;
}

export function solid(name: string, geometry: THREE.BufferGeometry, look: THREE.Material = material): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, look);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
