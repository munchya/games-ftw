import * as THREE from 'three';
import { seeded } from '../../../shared/random';

const SIDE = 256;

/** Soft noise that repeats without a seam. Red and green: two sorts of clouds. Blue: fine grain. */
function noise(): THREE.DataTexture {
  const random = seeded(71);
  const layer = (cells: number) => {
    const values = Float32Array.from({ length: cells * cells }, random);
    const ease = (f: number) => f * f * (3 - 2 * f);
    return (x: number, y: number) => {
      const [gx, gy] = [(x / SIDE) * cells, (y / SIDE) * cells];
      const [ix, iy] = [Math.floor(gx), Math.floor(gy)];
      const [fx, fy] = [ease(gx - ix), ease(gy - iy)];
      const at = (a: number, b: number) => values[(b % cells) * cells + (a % cells)];
      return (at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx) * (1 - fy) + (at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx) * fy;
    };
  };
  const cloud = () => {
    const layers = [8, 16, 32, 64].map(layer);
    return (x: number, y: number) => layers.reduce((sum, l, i) => sum + l(x, y) * 0.5 ** i, 0) / 1.875;
  };
  const [first, second, fine] = [cloud(), cloud(), layer(128)];
  const data = new Uint8Array(SIDE * SIDE * 4);
  // Clouds of several layers stay close to the middle, so they are spread out.
  const wide = (v: number) => Math.min(255, Math.max(0, ((v - 0.5) * 1.9 + 0.5) * 255));
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) data.set([wide(first(x, y)), wide(second(x, y)), (fine(x, y) * 0.55 + random() * 0.45) * 255, 255], (y * SIDE + x) * 4);
  const texture = new THREE.DataTexture(data, SIDE, SIDE);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}
const map = { value: noise() };

/** Shadows of clouds drifting over the land: how far they have moved in units, how dark they are and how much of the sky they cover. */
export const clouds = { value: new THREE.Vector4(0, 0, 0, 0.5) };
const SHADE = `
  if (clouds.z > 0.01) {
    vec2 above = (vGrain.xz - clouds.xy) / 62.0;
    float cover = texture2D(grainMap, above).r * 0.75 + texture2D(grainMap, above * 2.7 + 0.4).g * 0.25;
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.62, 0.7, 0.86), clouds.z * smoothstep(1.0 - clouds.w, 1.22 - clouds.w, cover));
  }`;

const SHARED = `
uniform sampler2D grainMap;
varying vec3 vGrain;
/** Grain that stays about as fine on the screen from every distance, but sticks to the surface. */
float fineGrain(vec2 p, vec2 dx, vec2 dy) {
  float level = log2(max(length(dx) + length(dy), 1e-5) * 190.0);
  float size = exp2(floor(level));
  float near = textureGrad(grainMap, p / size, dx / size, dy / size).b;
  float far = textureGrad(grainMap, p / (size * 2.0) + 0.37, dx / (size * 2.0), dy / (size * 2.0)).b;
  return mix(near, far, fract(level)) - 0.5;
}`;

/** Snow and everything lying on it: wide patches of cool and warm light, drifts blown by the wind, and grain. */
const SNOWY = `
  vec2 at = vGrain.xz;
  float broad = texture2D(grainMap, at / 21.0).r - 0.5;
  float middle = texture2D(grainMap, mat2(0.8, 0.6, -0.6, 0.8) * at / 6.3).g - 0.5;
  float drift = texture2D(grainMap, vec2(at.x * 0.83 + at.y * 0.56, (at.y * 0.83 - at.x * 0.56) * 3.6) / 3.1).r - 0.5;
  float fine = fineGrain(at, dFdx(at), dFdy(at));
  vec3 patchTint = mix(vec3(0.80, 0.885, 1.0), vec3(1.02, 1.0, 0.955), clamp(0.55 + broad * 1.25 + middle * 0.6, 0.0, 1.0));
  patchTint *= mix(vec3(1.0), vec3(0.95, 0.925, 1.0), clamp(middle * 1.6 - broad, 0.0, 1.0));
  diffuseColor.rgb *= mix(vec3(1.0), patchTint, GRAIN_PATCH);
  diffuseColor.rgb *= 1.0 + (drift * 0.13 * GRAIN_PATCH + fine * 0.32) * GRAIN_AMOUNT;`;

/** Things: weathered patches, streaks running down like in wood and paint, and grain. */
const THING = `
  vec3 px = dFdx(vGrain);
  vec3 py = dFdy(vGrain);
  vec3 faces = abs(cross(px, py));
  bool sideways = faces.x > faces.y && faces.x > faces.z;
  bool flatOn = !sideways && faces.y > faces.z;
  vec2 at = sideways ? vGrain.zy : flatOn ? vGrain.xz : vGrain.xy;
  vec2 dx = sideways ? px.zy : flatOn ? px.xz : px.xy;
  vec2 dy = sideways ? py.zy : flatOn ? py.xz : py.xy;
  float cloud = textureGrad(grainMap, at / 0.9, dx / 0.9, dy / 0.9).r - 0.5;
  vec2 along = vec2(2.6, 0.45);
  float streak = textureGrad(grainMap, at * along, dx * along, dy * along).g - 0.5;
  float fine = fineGrain(at, dx, dy);
  diffuseColor.rgb *= mix(vec3(0.84, 0.89, 0.99), vec3(1.1, 1.06, 1.0), clamp(0.5 + cloud * 1.5, 0.0, 1.0));
  diffuseColor.rgb *= 1.0 + (streak * (flatOn ? 0.1 : 0.26) + fine * 0.36) * GRAIN_AMOUNT;`;

interface Options {
  /** Materials with the same name share one compiled program. */
  name: string;
  look: 'snow' | 'thing';
  /** Whether the noise belongs to the place or to the thing, which may move. */
  still?: boolean;
  amount?: number;
  /** For snow: how strong the patches of color are. */
  patch?: number;
  /** Where in the shader a value from 0 to 1 says how much of all this shows. */
  where?: string;
}

/** Adds patches of color and fine grain to a material, after whatever else changes its shader. */
export function grained<M extends THREE.MeshStandardMaterial>(material: M, { name, look, still = false, amount = 1, patch = 1, where = '1.0' }: Options): M {
  const before = material.onBeforeCompile.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.uniforms.grainMap = map;
    shader.uniforms.clouds = clouds;
    const place = still
      ? `vec4 grainAt = vec4(transformed, 1.0);
         #ifdef USE_INSTANCING
           grainAt = instanceMatrix * grainAt;
         #endif
         vGrain = (modelMatrix * grainAt).xyz;`
      : 'vGrain = transformed;';
    shader.vertexShader = `varying vec3 vGrain;\n${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>\n${place}`);
    const code = (look === 'snow' ? SNOWY : THING).replaceAll('GRAIN_PATCH', patch.toFixed(2)).replaceAll('GRAIN_AMOUNT', amount.toFixed(2));
    shader.fragmentShader = `uniform vec4 clouds;\n${SHARED}\n${shader.fragmentShader}`.replace(
      '#include <alphamap_fragment>',
      `{\n vec3 untouched = diffuseColor.rgb;\n${code}\n diffuseColor.rgb = mix(untouched, diffuseColor.rgb, ${where});\n}\n${still || look === 'snow' ? SHADE : ''}\n#include <alphamap_fragment>`,
    );
  };
  // three.js would otherwise think that all of these are the same.
  material.customProgramCacheKey = () => `grain-${name}`;
  return material;
}
