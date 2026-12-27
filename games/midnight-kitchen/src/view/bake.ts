import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { NOISE } from './grain';

/*
 * Models are baked into a few meshes that all share one material, so a full
 * counter stays cheap to draw. Color, roughness, metalness and glow are kept
 * per vertex, which lets one mesh be wood, brass and hot coal at once.
 */

export type Vec = [number, number, number];

/** What a surface is made of, which decides the layers painted over its color. */
const GRAINS = ['plain', 'wood', 'metal', 'paint'] as const;
export type Grain = (typeof GRAINS)[number];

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
  /** Metal parts are brushed metal and the others plain, unless this says otherwise. */
  grain?: Grain;
}

/** Broad changes of tone first, then the grain of the material, then wear on top. */
const LAYERS = `
float layerRough = 0.0;
float layerMetal = 1.0;
{
  // The finest layer fades out before it gets smaller than a pixel.
  float close = 1.0 - smoothstep(0.02, 0.06, length(fwidth(vAt)));
  float broad = grainNoise(vAt * 4.3 + 7.0);
  float middle = grainNoise(vAt * 13.0);
  float fine = grainNoise(vAt * 42.0);
  vec3 tone = diffuseColor.rgb;
  if (vSurface.w > 2.5) {
    // Enamel: uneven coats, grime, and chips down to the dark metal.
    tone *= 0.8 + broad * 0.36 + (middle - 0.5) * 0.2 + (fine - 0.5) * 0.16 * close;
    float chip = smoothstep(0.66, 0.74, middle * 0.62 + fine * 0.2 + broad * 0.22);
    tone = mix(tone, vec3(0.09, 0.075, 0.08), chip * 0.8);
    layerRough = (middle - 0.5) * 0.25 + chip * 0.35;
  } else if (vSurface.w > 1.5) {
    // Metal: brushed one way, with darker patina and polished spots.
    float brushed = grainNoise(vAt * vec3(9.0, 85.0, 9.0));
    float patina = smoothstep(0.48, 0.8, broad * 0.6 + middle * 0.4);
    tone *= 0.92 + (brushed - 0.5) * 0.34 * close + (middle - 0.5) * 0.3;
    tone = mix(tone, tone * vec3(0.4, 0.34, 0.34), patina * 0.75);
    layerRough = (brushed - 0.5) * 0.2 + patina * 0.3;
    layerMetal = 1.0 - patina * 0.35;
  } else if (vSurface.w > 0.5) {
    // Wood off a lathe: growth rings, fibres, dark pores.
    float rings = 0.5 + 0.5 * sin(length(vAt.xz) * 62.0 + vAt.y * 34.0 + grainNoise(vAt * 5.0) * 9.0);
    float fibre = grainNoise(vAt * vec3(60.0, 9.0, 60.0));
    tone *= 0.78 + broad * 0.42;
    tone = mix(tone, tone * vec3(0.42, 0.32, 0.26), rings * rings * 0.55 + (fibre - 0.4) * 0.4 * close);
    layerRough = rings * 0.14;
  } else {
    tone *= 1.0 + (broad - 0.5) * 0.3 + (middle - 0.5) * 0.22 + (fine - 0.5) * 0.2 * close;
  }
  // What gives off light stays clean.
  diffuseColor.rgb = mix(max(tone, 0.0), diffuseColor.rgb, step(1.0, vSurface.z));
}`;

export const material = new THREE.MeshStandardMaterial({ vertexColors: true });
material.onBeforeCompile = shader => {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec4 surface;\nvarying vec4 vSurface;\nvarying vec3 vAt;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurface = surface;\nvAt = position;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\nvarying vec4 vSurface;\nvarying vec3 vAt;${NOISE}`)
    .replace('#include <color_fragment>', `#include <color_fragment>${LAYERS}`)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vSurface.x + layerRough, 0.06, 1.0);')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurface.y * layerMetal;')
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
  const pieces = parts.map(({ geometry, color, at = [0, 0, 0], turn = [0, 0, 0], scale = [1, 1, 1], rough = 0.45, metal = 0, glow = 0, grain = metal > 0.5 ? 'metal' : 'plain' }) => {
    const piece = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    piece.deleteAttribute('uv');
    matrix.compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(...scale));
    piece.applyMatrix4(matrix);
    tone.set(color);
    const count = piece.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    const surface = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      tone.toArray(colors, i * 3);
      surface.set([rough, metal, glow, GRAINS.indexOf(grain)], i * 4);
    }
    piece.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    piece.setAttribute('surface', new THREE.BufferAttribute(surface, 4));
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

/** Draws the inside of a slightly swollen copy, which leaves a dark line around the shape. */
function outlineLook(color: number): THREE.MeshBasicMaterial {
  const look = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  look.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normalize(normal) * 0.013;');
  };
  return look;
}
const outlineMaterial = outlineLook(0x140a12);
/** Shows through the ice, which gives it depth. */
const iceOutlineMaterial = outlineLook(0x0b4a94);

/** Sets a mesh off from whatever is behind it. */
export function outline(mesh: THREE.Mesh): void {
  const line = new THREE.Mesh(mesh.geometry, mesh.material === iceMaterial ? iceOutlineMaterial : outlineMaterial);
  line.name = 'outline';
  mesh.add(line);
}
