import * as THREE from 'three';

/** How one map looks, apart from its trails, zones and cake. */
export interface Place {
  background: number;
  /** Strength of the soft light from all around. */
  ambient: number;
  /** `seeds` are the specks in it, if it has any. */
  trail: { color: number; glow: number; shine: number; seeds?: number };
  /** The pads towers can stand on: what fills them, how strongly, and their dark edge. */
  pads: { fill: number; strength: number; edge: number };
  /**
   * Everything around the tiles, lamps included. Made once, when the map is first opened.
   * Together with its zones every map has three glowing lamps: another number would make
   * the browser rebuild all shaders, which takes seconds.
   */
  build(): THREE.Object3D[];
}

export function mesh(geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** Tells the shader where on the object a pixel is, and roughs up its color at three scales. */
const GRAIN = `
varying vec3 vGrainAt;
uniform float uGrain;
float grainHash(vec3 p) { p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float grainNoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(grainHash(i), grainHash(i + vec3(1,0,0)), f.x), mix(grainHash(i + vec3(0,1,0)), grainHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(grainHash(i + vec3(0,0,1)), grainHash(i + vec3(1,0,1)), f.x), mix(grainHash(i + vec3(0,1,1)), grainHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}`;

/** A plain material whose color is never quite even. `grain` is how uneven, 0 for not at all. */
export function matte(color: number, roughness = 0.8, grain = 1): THREE.MeshStandardMaterial {
  const look = new THREE.MeshStandardMaterial({ color, roughness });
  look.onBeforeCompile = shader => {
    shader.uniforms.uGrain = { value: grain };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGrainAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGrainAt = position;\n#ifdef USE_INSTANCING\nvGrainAt += instanceMatrix[3].xyz;\n#endif');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${GRAIN}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // The finest grain fades out before it gets smaller than a pixel.
        float grainFade = 1.0 - smoothstep(0.018, 0.05, length(fwidth(vGrainAt)));
        diffuseColor.rgb *= 1.0 + uGrain * ((grainNoise(vGrainAt * 1.9) - 0.5) * 0.34 + (grainNoise(vGrainAt * 7.0) - 0.5) * 0.26 + (grainNoise(vGrainAt * 24.0) - 0.5) * 0.3 * grainFade);`,
      );
  };
  return look;
}

/** The one lamp that throws shadows, aimed at the middle of the map. */
export function mainLamp(color: number, strength: number, x: number, y: number, z: number): THREE.Object3D[] {
  const lamp = new THREE.DirectionalLight(color, strength);
  lamp.position.set(x, y, z);
  lamp.target.position.set(9.5, 0, 6);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(2048, 2048);
  lamp.shadow.bias = -0.0004;
  lamp.shadow.normalBias = 0.03;
  Object.assign(lamp.shadow.camera, { left: -17, right: 17, top: 14, bottom: -14, near: 1, far: 45 });
  return [lamp, lamp.target];
}

export function glowLamp(color: number, strength: number, reach: number, x: number, y: number, z: number): THREE.PointLight {
  const lamp = new THREE.PointLight(color, strength, reach, 1.7);
  lamp.position.set(x, y, z);
  return lamp;
}

/** A shape turned around its middle; `outline` runs from bottom to top as [radius, height]. */
export function turned(outline: [number, number][], material: THREE.Material, x: number, z: number): THREE.Mesh {
  return mesh(new THREE.LatheGeometry(outline.map(([r, y]) => new THREE.Vector2(r, y)), 36), material, x, 0, z);
}

/** The same shape many times, which costs no more to draw than one. */
export function many(geometry: THREE.BufferGeometry, material: THREE.Material, places: { at: [number, number, number]; size?: number; turn?: number; color?: number }[]): THREE.InstancedMesh {
  const all = new THREE.InstancedMesh(geometry, material, places.length);
  const dummy = new THREE.Object3D();
  const tone = new THREE.Color();
  places.forEach(({ at, size = 1, turn = 0, color }, i) => {
    dummy.position.set(...at);
    dummy.rotation.y = turn;
    dummy.scale.setScalar(size);
    dummy.updateMatrix();
    all.setMatrixAt(i, dummy.matrix);
    if (color !== undefined) all.setColorAt(i, tone.set(color));
  });
  all.receiveShadow = true;
  return all;
}

/** Even-looking scatter that is the same every time. */
export const spread = (i: number, salt = 0) => {
  const v = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/** Words on a package. */
export function print(text: string, paper: string, ink: string, width = 256, height = 128): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, width - 20, height - 20);
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let size = height * 0.5;
  do ctx.font = `800 ${(size -= 2)}px system-ui, sans-serif`;
  while (ctx.measureText(text).width > width - 50);
  ctx.fillText(text, width / 2, height / 2 + 3);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

/** A flat label facing the player. */
export function sticker(text: string, paper: string, ink: string, width: number, height: number, x: number, y: number, z: number): THREE.Mesh {
  const look = new THREE.MeshStandardMaterial({ map: print(text, paper, ink, 256, Math.round((256 * height) / width)), roughness: 0.7 });
  const label = new THREE.Mesh(new THREE.PlaneGeometry(width, height), look);
  label.position.set(x, y, z);
  return label;
}

export function group(x: number, z: number, turn: number, ...parts: THREE.Object3D[]): THREE.Group {
  const all = new THREE.Group().add(...parts);
  all.position.set(x, 0, z);
  all.rotation.y = turn;
  return all;
}

export const metal = (color = 0xc9d1da, roughness = 0.28) => new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.75, envMapIntensity: 5 });
