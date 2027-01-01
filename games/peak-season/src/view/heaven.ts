import * as THREE from 'three';
import type { MountainId } from '../data/mountains';
import { BOTTOM, panoramaPicture, TOP } from './ranges';
import type { Daylight } from './sky';
import { COVERED } from './snow';

const FRAGMENT = `
uniform vec3 sun;
uniform vec3 haze;
uniform float dawn, dusk, gray, dark, time, snowing;
uniform sampler2D ranges;
varying vec3 vWay;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float clouds(vec2 p) {
  float sum = 0.0, part = 0.5;
  for (int i = 0; i < 5; i++) { sum += noise(p) * part; p = mat2(1.6, 1.2, -1.2, 1.6) * p; part *= 0.5; }
  return sum;
}
${COVERED}
void main() {
  vec3 way = normalize(vWay);
  float up = max(way.y, 0.0);
  float clear = 1.0 - gray;
  vec3 zenith = mix(vec3(0.16, 0.40, 0.74), vec3(0.30, 0.34, 0.62), max(dawn, dusk) * 0.7);
  zenith = mix(zenith, vec3(0.55, 0.61, 0.69), gray);
  zenith = mix(zenith, vec3(0.035, 0.06, 0.16), dark);
  vec3 color = mix(haze, zenith, 1.0 - exp(-up * 3.4));
  float toSun = max(dot(way, sun), 0.0);
  vec3 warm = mix(vec3(1.0, 0.96, 0.86), vec3(1.0, 0.70, 0.42), max(dawn, dusk));
  float shine = clear * (1.0 - dark);
  color = mix(color, warm, shine * (pow(toSun, 7.0) * 0.28 + pow(toSun, 90.0) * 0.5));
  if (dark > 0.4) color += step(0.9965, hash(floor(way.xz / (way.y + 0.35) * 210.0))) * smoothstep(0.05, 0.3, up) * (dark - 0.4) * clear;
  // High, thin clouds.
  vec2 above = way.xz / (up + 0.16);
  float puff = clouds(above * 1.15 + time * 0.006);
  float veil = clouds(above * vec2(0.5, 2.1) + 9.0 + time * 0.004);
  float cover = smoothstep(mix(0.55, 0.28, gray), mix(0.82, 0.7, gray), puff) * 0.85 + smoothstep(0.5, 0.85, veil) * 0.35;
  vec3 lit = mix(vec3(1.0), warm, 0.12 + 0.6 * max(dawn, dusk)) * mix(1.0, 0.8, gray);
  lit = mix(lit, vec3(0.13, 0.17, 0.28), dark);
  vec3 under = mix(lit * 0.86, lit, smoothstep(0.75, 0.45, puff));
  color = mix(color, under, clamp(cover, 0.0, 1.0) * smoothstep(0.02, 0.2, up) * 0.9);
  color = mix(color, vec3(1.0, 0.99, 0.94), shine * smoothstep(0.99945, 0.9997, toSun) * (1.0 - cover * 0.6));
  // The mountains all around, seen once from here and lit by the sun of the moment.
  float a = atan(way.z, way.x);
  float angle = way.y / max(length(way.xz), 0.001);
  float row = (angle - ${BOTTOM.toFixed(4)}) / (${TOP.toFixed(4)} - ${BOTTOM.toFixed(4)});
  if (row > 0.0 && row < 1.0) {
    vec4 land = texture2D(ranges, vec2(a / 6.2831853, row));
    if (land.a > 0.004) {
      vec2 side = land.rg * 2.0 - 1.0;
      // Finer folds than the picture holds.
      float folds = noise(vec2(a * 900.0 + angle * 260.0, angle * 520.0)) - 0.5;
      float fine = noise(vec2(a * 2100.0 - angle * 700.0, angle * 1500.0)) - 0.5;
      side += vec2(-sin(a), cos(a)) * (folds * 0.22 + fine * 0.12);
      vec3 face = normalize(vec3(side.x, sqrt(max(0.05, 1.0 - dot(side, side))), side.y));
      float rock = 1.0 - covered(length(face.xz) / face.y * 1.12 + fine * 0.5 + folds * 0.3, clamp(angle * 11.0, 0.0, 1.0));
      vec3 ground = mix(vec3(0.97, 0.98, 1.0), vec3(0.45, 0.44, 0.47) * (1.0 + fine * 0.5), rock * 0.85);
      // Woods cover the feet of the closer ones, with runs and meadows cut into them.
      float spots = noise(vec2(a * 190.0, angle * 330.0)) * 0.6 + noise(vec2(a * 520.0 + angle * 900.0, angle * 800.0)) * 0.4;
      float runs = smoothstep(0.0, 0.10, abs(noise(vec2(a * 260.0 + angle * 420.0, angle * 60.0 + 7.0)) - 0.5));
      float wooded = smoothstep(0.040, 0.016, angle + (spots - 0.5) * 0.022) * smoothstep(0.75, 0.2, land.b) * (0.35 + 0.65 * runs) * smoothstep(0.25, 0.5, spots);
      ground = mix(ground, vec3(0.20, 0.29, 0.27) * (1.0 + fine * 0.7), wooded * 0.88);
      float lit_ = smoothstep(-0.05, 0.75, dot(face, sun)) * clear;
      vec3 light = mix(vec3(0.50, 0.63, 0.87), mix(vec3(1.0), warm, 0.15 + max(dawn, dusk) * 0.85), lit_);
      light = mix(light, vec3(0.72, 0.76, 0.82), gray * 0.8);
      vec3 seen = mix(ground * light, vec3(0.07, 0.10, 0.21) * (0.6 + ground * 0.6), dark * 0.94);
      // Blue air lies between, most of it low down and far away.
      float air = 0.08 + land.b * 0.4 + smoothstep(0.035, -0.004, angle) * 0.42 + gray * 0.36;
      color = mix(color, mix(seen, mix(haze, zenith, 0.22 * clear), clamp(air, 0.0, 1.0)), land.a);
    }
  }
  color = mix(haze, color, smoothstep(-0.02, 0.012, way.y));
  // These are colors of a screen; light adds up differently.
  vec3 light = pow(color, vec3(2.2)) * 1.25;
  // Falling snow hides the ranges and the low clouds, in the same color in which the land disappears.
  float hidden = smoothstep(0.0, 0.7, snowing) * mix(0.35, 1.0, exp(-max(0.0, up - 0.05) * 7.0));
  #ifndef TONE_MAPPING
    light = mix(light, pow(haze, vec3(2.2)), hidden);
  #endif
  gl_FragColor = vec4(light, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // Straight to the screen, three.js adds fog to the finished colors.
  #ifdef TONE_MAPPING
    gl_FragColor.rgb = mix(gl_FragColor.rgb, haze, hidden);
  #endif
}`;

/** The sky for someone standing on the mountain: sun, clouds and far ranges. From above, the page's own sky is enough. */
export class Heaven {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor() {
    const material = new THREE.ShaderMaterial({
      uniforms: { sun: { value: new THREE.Vector3(0, 1, 0) }, haze: { value: new THREE.Vector3() }, dawn: { value: 0 }, dusk: { value: 0 }, gray: { value: 0 }, dark: { value: 0 }, time: { value: 0 }, snowing: { value: 0 }, ranges: { value: null } },
      vertexShader: 'varying vec3 vWay;\nvoid main() { vWay = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: FRAGMENT,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 20), material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -100;
    this.mesh.visible = false;
  }

  /** Shows the land around a mountain. */
  around(id: MountainId): void {
    const { ranges } = this.mesh.material.uniforms;
    (ranges.value as THREE.Texture | null)?.dispose();
    ranges.value = panoramaPicture(id);
  }

  /** `haze` is the color in which far things disappear. */
  light(day: Daylight, look: { dark: number; gray: number; time: number; snowing: number }, haze: THREE.Color): void {
    const { uniforms } = this.mesh.material;
    (uniforms.sun.value as THREE.Vector3).copy(day.sun);
    const { r, g, b } = haze.getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace);
    (uniforms.haze.value as THREE.Vector3).set(r, g, b);
    Object.assign(uniforms.dawn, { value: day.dawn });
    Object.assign(uniforms.dusk, { value: day.dusk });
    for (const name of ['dark', 'gray', 'time', 'snowing'] as const) uniforms[name].value = look[name];
  }
}
