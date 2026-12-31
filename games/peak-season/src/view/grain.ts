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

/** x: how much new snow lies on roofs and trees. y: how much of the old snow on them has melted. Both from 0 to 1. */
export const cap = { value: new THREE.Vector3(0, 0, 0) };
/** Snow that comes and goes on whatever faces the sky. */
const CAPS = {
  tree: `
    float ragged = texture2D(grainMap, vGrain.xz * 2.3 + vGrain.y * 1.7).g - 0.5;
    float old = smoothstep(0.42, 0.75, min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b)));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06, 0.17, 0.11) * (1.0 + ragged), old * max(cap.y * 0.9, cap.z * 0.92));
    // Someone skiing sees dark woods: wind and sun took the snow, except what lies on top of the branches.
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.72, 0.78, 0.74), cap.z);
    float lying = mix(smoothstep(0.12, 0.42, vTop + ragged * 0.55) * cap.x * 0.95, smoothstep(0.62, 0.92, vTop + ragged * 0.9) * (0.3 + cap.x * 0.45), cap.z);
    vec3 white = vec3(0.93, 0.96, 1.0);
    #ifdef LADEN
      lying = mix(lying, laden * smoothstep(0.0, 0.55, vTop + ragged * 0.5) * (0.7 + cap.x * 0.3), cap.z);
      white *= mix(1.0, lump, cap.z);
    #endif
    diffuseColor.rgb = mix(diffuseColor.rgb, white, lying);`,
  stone: `
    float broad = texture2D(grainMap, (vGrain.xz + vGrain.y * 0.7) * 5.0).r - 0.5, ragged = texture2D(grainMap, vGrain.xz * 21.0 + vGrain.y * 9.0).g - 0.5;
    diffuseColor.rgb *= 1.0 + broad * 0.7;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.955, 0.985), smoothstep(0.62, 0.78, vTop + broad * 0.16 + ragged * 0.22 + cap.x * 0.25 - cap.y * 0.3));`,
  roof: `
    float ragged = texture2D(grainMap, vGrain.xz * 1.9).g - 0.5;
    float old = smoothstep(0.7, 0.85, min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b))) * smoothstep(0.3, 0.5, vTop);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.17, 0.12) * (1.0 + ragged * 0.6), old * smoothstep(0.0, 0.25, cap.y * 1.3 - 0.3 + ragged * 0.6));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.97, 1.0), smoothstep(0.35, 0.6, vTop) * smoothstep(0.0, 0.3, cap.x * 1.3 - 0.3 + ragged * 0.6));`,
};

/** Where someone skiing looks from, and how much of the fine snow around them shows. */
export const near = { value: new THREE.Vector4(0, 0, 0, 0) };
/** Where the sun is, and how brightly it shines, 0 to 1. */
export const sunlight = { value: new THREE.Vector4(0, 1, 0, 1) };
/** Lumps, ripples and glitter that only matter close up. Without them nothing would show how fast the ground goes by. */
const CLOSE_UP = `
  vec3 away = vGrain - near.xyz;
  float around = near.w * (1.0 - smoothstep(0.25, 1.5, length(away)));
  #ifndef USE_MAP
    // From above the ground under a forest is tinted. Between the trees it is simply white, unless it is bare or rock.
    float pale = smoothstep(0.42, 0.62, min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b)));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.955, 0.985), pale * (1.0 - bareRock) * 0.75 * near.w * (1.0 - smoothstep(4.0, 16.0, length(away))));
  #endif
  if (around > 0.003) {
    vec2 m = vGrain.xz * 100.0;
    float drifts = texture2D(grainMap, m / 61.0).g - 0.5;
    float waves = texture2D(grainMap, vec2(m.x * 0.8 + m.y * 0.6, (m.y * 0.8 - m.x * 0.6) * 1.8) / 150.0).r - 0.5;
    float lumps = texture2D(grainMap, m / 17.0 + 0.3).r - 0.5;
    float crumbs = texture2D(grainMap, mat2(0.6, 0.8, -0.8, 0.6) * m / 4.7).g - 0.5;
    float deepSnow = 1.0;
    #ifdef USE_MAP
      // Groomed snow is flatter, but the machine leaves its ribs.
      deepSnow = 0.42;
      vec2 ux = dFdx(vMapUv);
      vec2 uy = dFdy(vMapUv);
      float here = sampledDiffuseColor.r;
      #ifndef TRAIL
      ribSlant = vec2(texture2D(map, vMapUv + ux).r - here, texture2D(map, vMapUv + uy).r - here) * 0.0009 * around;
      #ifdef RACE
        ribSlant *= 0.45;
      #endif
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.45 + vec3(0.52, 0.535, 0.55), around
        #ifdef USE_BUMPMAP
          * 0.1
        #else
          * 0.6
        #endif
      );
      #endif
      #ifdef RACE
        // Scraped down to ice in places, long ones the way everybody goes.
        float bare = texture2D(grainMap, vMapUv * vec2(0.55, 0.16)).r * 0.65 + texture2D(grainMap, vMapUv * vec2(3.1, 0.7) + 0.3).g * 0.35;
        icy = smoothstep(0.5, 0.72, bare) * near.w * (1.0 - smoothstep(0.6, 3.0, length(away)));
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.70, 0.84, 1.0), icy * 0.62);
        deepSnow *= 1.0 - icy * 0.6;
      #endif
    #endif
    snowHeight += (waves * 0.009 * deepSnow + drifts * 0.006 + lumps * 0.0034 + crumbs * 0.00055) * deepSnow * around;
    float shade = drifts * 0.10 + lumps * 0.17 + crumbs * 0.12;
    diffuseColor.rgb *= 1.0 + shade * around * (0.45 + deepSnow * 0.55) * vec3(1.0, 0.8, 0.55);
    // Crumbs of snow, only where they are larger than a pixel.
    float pixel = length(fwidth(m));
    float crisp = 1.0 - smoothstep(0.004, 0.03, pixel);
    if (crisp > 0.0) {
      float grit = texture2D(grainMap, m / 1.13).b - 0.5, dust_ = texture2D(grainMap, mat2(0.8, -0.6, 0.6, 0.8) * m / 0.41).b - 0.5;
      snowHeight += (grit * 0.00006 + dust_ * 0.000022) * crisp * (0.5 + deepSnow * 0.5);
      diffuseColor.rgb *= 1.0 + (grit * 0.09 + dust_ * 0.05) * crisp;
    }
  }
  // three.js measures bumps in pixels, which is nothing at this scale, so tracks and worn snow are worked out here.
  #ifdef USE_BUMPMAP
    vec2 bx = dFdx(vBumpMapUv), by = dFdy(vBumpMapUv);
    float level_ = texture2D(bumpMap, vBumpMapUv).r;
    ribSlant += vec2(texture2D(bumpMap, vBumpMapUv + bx).r - level_, texture2D(bumpMap, vBumpMapUv + by).r - level_) * bumpScale;
  #endif
  // Crystals are tiny mirrors that lie in all directions. Each shines only while it throws the sun into the eye.
  if (near.w > 0.0 && sunlight.w > 0.02) {
    vec2 m = vGrain.xz * 100.0;
    float pixel = max(sqrt(length(dFdx(m)) * length(dFdy(m))), 0.0004);
    float level = log2(pixel * 1.7 / 0.006), size = 0.006 * exp2(max(0.0, floor(level) + 1.0));
    vec3 toEye = normalize(near.xyz - vGrain), half_ = normalize(toEye + sunlight.xyz);
    vec2 cell = floor(m / size), inside = fract(m / size) - 0.5;
    vec4 luck = fract(vec4(mod(cell, 4096.0).xyxy) * vec4(0.1031, 0.1030, 0.0973, 0.1099));
    luck += dot(luck, luck.wzxy + 33.33);
    luck = fract((luck.xxyz + luck.yzzw) * luck.zywx);
    vec3 mirror = normalize(vec3(luck.x - 0.5, 0.42, luck.y - 0.5));
    float hit = pow(max(dot(mirror, half_), 0.0), 450.0) * step(0.45, luck.z); 
    glitter = hit * (1.0 - smoothstep(0.12, 0.5, length(inside + (luck.zw - 0.5) * 0.4))) * (1.0 - smoothstep(0.045, 0.16, size)) * sunlight.w * near.w * (1.0 - bareRock);
  }`;
/** Lets the light fall on those lumps. */
const RELIEF = `
  if (near.w > 0.0) {
    vec3 px = dFdx(-vViewPosition);
    vec3 py = dFdy(-vViewPosition);
    vec3 r1 = cross(py, normal);
    vec3 r2 = cross(normal, px);
    float det = dot(px, r1);
    vec3 slant = sign(det) * ((dFdx(snowHeight) + ribSlant.x) * r1 + (dFdy(snowHeight) + ribSlant.y) * r2);
    normal = normalize(abs(det) * normal - slant);
  }`;

/** Crystals only shine where the sun reaches them. */
const SHINE = '#include <lights_fragment_end>\n  reflectedLight.directSpecular += reflectedLight.directDiffuse * glitter * 45.0;';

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
  /** Whether snow falls and melts on it. */
  caps?: keyof typeof CAPS;
}

/** The full picture mixes light, the simple one mixes finished colors: without this, see-through paint would be much paler in the full one. */
export const AS_THICK = `
  #ifndef TONE_MAPPING
    diffuseColor.a = 1.0 - pow(1.0 - diffuseColor.a, 2.0);
  #endif
  #include <opaque_fragment>`;

/** Adds patches of color and fine grain to a material, after whatever else changes its shader. */
export function grained<M extends THREE.MeshStandardMaterial | THREE.MeshLambertMaterial>(material: M, { name, look, still = false, amount = 1, patch = 1, where = '1.0', caps }: Options): M {
  const before = material.onBeforeCompile.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.uniforms.grainMap = map;
    shader.uniforms.clouds = clouds;
    shader.uniforms.cap = cap;
    if (look === 'snow') Object.assign(shader.uniforms, { near, sunlight });
    const place = name === 'portrait' ? 'vGrain = transformed;' : still
      ? `vec4 grainAt = vec4(transformed, 1.0);
         #ifdef USE_INSTANCING
           grainAt = instanceMatrix * grainAt;
         #endif
         vGrain = (modelMatrix * grainAt).xyz;`
      : 'vGrain = transformed;';
    const top = name === 'portrait' ? 'vTop = 0.9;' : caps
      ? `mat3 turnTop = mat3(modelMatrix);
         #ifdef USE_INSTANCING
           turnTop = turnTop * mat3(instanceMatrix);
         #endif
         vTop = normalize(turnTop * (objectNormal / vec3(dot(turnTop[0], turnTop[0]), dot(turnTop[1], turnTop[1]), dot(turnTop[2], turnTop[2])))).y;`
      : '';
    const varying = `varying vec3 vGrain;\n${caps ? 'varying float vTop;\n' : ''}`;
    shader.vertexShader = `${varying}${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>\n${place}\n${top}`);
    const code = (look === 'snow' ? SNOWY : THING).replaceAll('GRAIN_PATCH', patch.toFixed(2)).replaceAll('GRAIN_AMOUNT', amount.toFixed(2));
    shader.fragmentShader = `${name === 'foliage' || name === 'portrait' ? '#define LADEN\n' : name === 'trail' ? '#define TRAIL\n' : name === 'race' ? '#define RACE\n' : ''}uniform vec4 clouds;\n${look === 'snow' ? 'uniform vec4 near;\nuniform vec4 sunlight;\nfloat snowHeight = 0.0;\nvec2 ribSlant = vec2(0.0);\nfloat glitter = 0.0;\nfloat bareRock = 0.0;\nfloat icy = 0.0;\n' : ''}${caps ? 'uniform vec3 cap;\nvarying float vTop;\n' : ''}${SHARED}\n${shader.fragmentShader}`.replace(
      '#include <alphamap_fragment>',
      `{\n vec3 untouched = diffuseColor.rgb;\n${code}\n diffuseColor.rgb = mix(untouched, diffuseColor.rgb, ${where});\n}\n${look === 'snow' ? `{${CLOSE_UP}\n}` : ''}${caps ? `{${CAPS[caps]}\n}` : ''}\n${still || look === 'snow' ? SHADE : ''}\n#include <alphamap_fragment>`,
    );
    if (name === 'dye') shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', AS_THICK);
    if (look === 'snow') shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${RELIEF}`).replace('#include <lights_fragment_end>', SHINE).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.2, icy);');
  };
  // three.js would otherwise think that all of these are the same.
  material.customProgramCacheKey = () => `grain-${name}`;
  return material;
}
