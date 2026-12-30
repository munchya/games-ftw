import * as THREE from 'three';
import { near } from './grain';

/** What things are made of, by the colors they are painted in. */
const MADE = {
  wood: [
    0x8a5733, 0x5c3a24, 0x5a3623, 0x6d4229, 0x4a2f20, 0x9c6b43, 0xb9854f, 0xa86b3c, 0xc08a55, 0x744a2e, 0x8d6a4a, 0xb98a5a, 0x94663d, 0xd9b98a,
    0x8a5a34, 0x6f452a, 0xa36d3f, 0x7c5a44, 0x5a3b28, 0x6f4a30, 0x8a6242, 0xb07a48, 0x9a683c, 0x4a3a2c,
  ],
  stone: [0x8f8b86, 0x9a948c, 0x8d8a86, 0xa06a55, 0xb8574a, 0xb9b0a2],
  shingles: [0xa8402f, 0x3d4856, 0x4f8a76, 0x7a5238, 0x4b3a33, 0x54382c, 0x6d3a30, 0x4c5a68, 0x2f6fa8],
  glass: [0xffd68a, 0x5d7898, 0x6d89a6, 0x9cc4e4, 0x9fb4c9, 0x35507a],
  snow: [0xffffff, 0xf3f7fc, 0xf4f8fc, 0xf6f9fd],
  plaster: [0xf3ead8, 0xf1e6d2, 0xe9d3b0, 0xf4ead8, 0xdcc3a0, 0xf6f1e7, 0xe5c6b4, 0xcfd6d8, 0xf0dcae, 0xf7f3ea, 0xf5efe2, 0xe7dccb, 0xf7e8c9, 0xfaf0d9, 0xf1ece2, 0xe9c2b0, 0xe9e1cc, 0xf0d2c3, 0xe8b75a, 0x9db9c9, 0xc9d5b0, 0xd98c74, 0xfaf5ea, 0xe9c46a, 0xc97b63, 0x9fb8c8, 0xf4efe4],
  concrete: [0xb4b3b0, 0xb9b4ad, 0xd9d3c7],
  steel: [0x9aa5b5, 0x3a4354, 0x9298a2],
  // Painted sheet metal of lifts.
  sheet: [0x1f8a70, 0xe07a1f, 0xc8323c, 0x6b7a90, 0xe9edf3, 0xf1f4f8, 0xc4cad3, 0xaeb6c2],
} as const;
type Kind = keyof typeof MADE;
const KINDS = Object.keys(MADE) as Kind[];

export const kindOf = (hex: number): Kind | null => KINDS.find(k => (MADE[k] as readonly number[]).includes(hex)) ?? null;

const PALETTE = KINDS.flatMap((kind, i) => MADE[kind].map(hex => new THREE.Vector4(...new THREE.Color(hex).toArray(), i + 1)));

/** Boards, blocks, shingles, plaster and glass in their real size, for whatever is painted in one of their colors. Call it before `grained`. */
export function surfaced<M extends THREE.MeshStandardMaterial>(material: M): M {
  const before = material.onBeforeCompile.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    Object.assign(shader.uniforms, { palette: { value: PALETTE }, near });
    const varying = 'varying vec3 vSpot;\nvarying vec3 vWall;\nflat varying float vKind;\n';
    shader.vertexShader = `uniform vec4 palette[${PALETTE.length}];\n${varying}${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vec3 grown = vec3(length(modelMatrix[0]), length(modelMatrix[1]), length(modelMatrix[2]));
      #ifdef USE_INSTANCING
        grown *= vec3(length(instanceMatrix[0]), length(instanceMatrix[1]), length(instanceMatrix[2]));
      #endif
      // Meters along the house, whatever way it is turned.
      vSpot = position * grown * 100.0;
      vWall = objectNormal / max(grown, vec3(1e-6));
      vKind = 0.0;
      #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA) || defined(USE_INSTANCING_COLOR)
        for (int i = 0; i < ${PALETTE.length}; i++) if (distance(vColor.rgb, palette[i].rgb) < 0.004) { vKind = palette[i].w; break; }
      #endif`,
    );
    shader.fragmentShader = `uniform vec4 near;\n${varying}
      float made(float a, float b) { return fract(sin(a * 127.1 + b * 311.7) * 43758.5453); }
      ${shader.fragmentShader}`
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float bulge = 0.0, glassy = 0.0, polished = 0.0;
        if (vKind > 0.5) {
          vec3 wall = abs(normalize(vWall));
          bool lies = wall.y > 0.9;
          float u = lies || wall.z > wall.x ? vSpot.x : vSpot.z, up = lies ? vSpot.z : vSpot.y;
          float fine = max(length(vec2(dFdx(u), dFdy(u))), length(vec2(dFdx(up), dFdy(up))));
          if (vKind < 1.5) {
            // Boards lie on top of each other, each cut from another tree.
            float row = floor(up / 0.21), part = fract(up / 0.21), shown = 1.0 - smoothstep(0.03, 0.13, fine);
            float board = floor(u / 3.3 + made(row, 1.0) * 5.0);
            float veins = texture2D(grainMap, vec2(u * 0.11 + made(row, board), up * 1.9)).g - 0.5;
            float gap = smoothstep(0.0, 0.09, part) * smoothstep(1.0, 0.93, part);
            diffuseColor.rgb *= mix(1.0, (0.74 + 0.42 * made(row, board)) * (0.35 + 0.65 * gap), shown) * (1.0 + veins * 0.75 * (1.0 - smoothstep(0.02, 0.3, fine)));
            // Sun and rain have bleached what is lower down.
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.36))), 0.22 + 0.2 * veins);
            bulge = (gap * 0.016 + veins * 0.006) * shown;
          } else if (vKind < 2.5) {
            float tall = 0.36, row = floor(up / tall), shown = 1.0 - smoothstep(0.05, 0.2, fine);
            float wide = 0.62 + 0.3 * made(row, 3.0), along = u / wide + made(row, 9.0), block = floor(along);
            vec2 inside = vec2(fract(along) * wide, fract(up / tall) * tall), rough_ = vec2(texture2D(grainMap, vec2(u, up) * 0.9).b - 0.5) * 0.05;
            vec2 rim = min(inside, vec2(wide, tall) - inside) + rough_;
            float face = smoothstep(0.005, 0.045, min(rim.x, rim.y));
            diffuseColor.rgb *= mix(1.0, (0.68 + 0.5 * made(row, block)) * (0.6 + 0.4 * face), shown);
            bulge = (face * 0.03 + (texture2D(grainMap, vec2(u, up) * 0.45).r - 0.5) * 0.05) * shown;
          } else if (vKind < 3.5) {
            // Shingles hang over the row below.
            float row = floor(up / 0.17), part = fract(up / 0.17), shown = 1.0 - smoothstep(0.03, 0.12, fine);
            float along = u / 0.24 + made(row, 5.0), one = floor(along);
            float seam = smoothstep(0.0, 0.08, min(fract(along), 1.0 - fract(along)));
            diffuseColor.rgb *= mix(1.0, (0.7 + 0.5 * made(row, one)) * (0.55 + 0.45 * seam) * (0.6 + 0.4 * smoothstep(0.0, 0.22, part)), shown);
            bulge = ((1.0 - part) * 0.025 + seam * 0.008) * shown;
          } else if (vKind < 4.5) {
            // By day a window is dark inside and shows the sky. From above it keeps its color, which is easier to see.
            glassy = near.w;
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.36, 0.42) + 0.08 * diffuseColor.rgb, glassy * 0.92);
          } else if (vKind < 5.5) {
            // Snow that has settled: soft waves, and a little blue in its hollows.
            float waves = texture2D(grainMap, vSpot.xz * 0.21 + vSpot.y * 0.1).r - 0.5, lumps = texture2D(grainMap, vSpot.xz * 0.9 + vSpot.y * 0.6).g - 0.5;
            bulge = (waves * 0.16 + lumps * 0.03) * (1.0 - smoothstep(0.05, 0.6, fine));
            diffuseColor.rgb *= vec3(1.0) + (waves * 0.12 + lumps * 0.06) * vec3(1.0, 0.8, 0.5);
          } else if (vKind > 6.5 && vKind < 7.5) {
            // Poured in panels, with holes where the forms were held together.
            vec2 panel = vec2(u / 2.4, up / 1.25), inside = fract(panel);
            float shown = 1.0 - smoothstep(0.03, 0.2, fine);
            float joint = smoothstep(0.0, 0.012, min(min(inside.x, 1.0 - inside.x), min(inside.y, 1.0 - inside.y)));
            vec2 hole = (abs(inside - 0.5) - vec2(0.28, 0.25)) * vec2(2.4, 1.25);
            float solid = smoothstep(0.018, 0.03, length(hole));
            float broad = texture2D(grainMap, vec2(u, up) * 0.11).r - 0.5, pores = texture2D(grainMap, vec2(u, up) * 1.3).b - 0.5;
            diffuseColor.rgb *= (0.86 + broad * 0.4 + pores * 0.1) * mix(1.0, (0.7 + 0.3 * joint) * (0.55 + 0.45 * solid) * (0.93 + 0.14 * made(floor(panel.x), floor(panel.y))), shown);
            bulge = (joint * 0.012 + solid * 0.012 + pores * 0.002) * shown;
          } else if (vKind > 7.5) {
            float worn = texture2D(grainMap, vec2(u, up) * 0.35).g - 0.5;
            polished = near.w * (vKind < 8.5 ? 1.0 : 0.45);
            diffuseColor.rgb *= 1.0 + worn * 0.22;
            if (vKind > 8.5) {
              // Sheets overlap every meter or so.
              float seam = abs(fract(u / 1.1) - 0.5) * 1.1, shown = 1.0 - smoothstep(0.01, 0.1, fine);
              diffuseColor.rgb *= mix(1.0, 0.72 + 0.28 * smoothstep(0.003, 0.014, seam), shown);
              bulge = smoothstep(0.004, 0.02, seam) * 0.006 * shown;
            }
          } else {
            float broad = texture2D(grainMap, vec2(u, up) * 0.13).r - 0.5, trowel = texture2D(grainMap, vec2(u, up) * 1.6).g - 0.5;
            // Rain streaks, and dirt where snow lies against the wall.
            float streaks = texture2D(grainMap, vec2(u * 0.5, up * 0.03)).g - 0.5;
            diffuseColor.rgb *= 1.0 + broad * 0.16 + streaks * 0.14 + trowel * 0.05;
            if (!lies) diffuseColor.rgb *= mix(vec3(0.80, 0.80, 0.78), vec3(1.0), smoothstep(0.0, 1.1, up + broad));
            bulge = trowel * 0.006 * (1.0 - smoothstep(0.02, 0.1, fine));
          }
        }`,
      )
      // From close by lamplight in a room is warm, and brighter in one room than in the next.
      .replace('#include <lights_fragment_begin>', 'totalEmissiveRadiance *= mix(vec3(1.0), vec3(1.0, 0.70, 0.36) * (0.55 + 0.6 * made(floor(vSpot.x * 0.4 + vSpot.z * 0.4), floor(vSpot.y * 0.33))), glassy);\n#include <lights_fragment_begin>')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(mix(roughnessFactor, 0.42, polished), 0.09, glassy);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = mix(metalnessFactor + polished * 0.45, 0.85, glassy);')
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        if (near.w > 0.0 && vKind > 0.5) {
          vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
          vec3 r1 = cross(py, normal), r2 = cross(normal, px);
          float det = dot(px, r1);
          normal = normalize(abs(det) * normal - sign(det) * 0.01 * (dFdx(bulge) * r1 + dFdy(bulge) * r2));
        }`,
      );
  };
  return material;
}
