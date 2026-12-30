import * as THREE from 'three';
import type { Daylight } from './sky';

const FRAGMENT = `
uniform vec3 sun;
uniform vec3 haze;
uniform float dawn, dusk, gray, dark, time;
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
/** Sharp crests: how high a range of mountains stands in each direction. */
float crest(float a, float seed) {
  float sum = 0.0, part = 0.55;
  // Going around in a circle, so there is no seam.
  vec2 p = vec2(cos(a), sin(a)) * 3.1 + seed;
  for (int i = 0; i < 5; i++) { sum += (1.0 - abs(noise(p) * 2.0 - 1.0)) * part; p = p * 2.13 + 7.1; part *= 0.47; }
  return sum;
}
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
  // Ranges of high mountains on the horizon, the nearest one last.
  float a = atan(way.z, way.x);
  float angle = way.y / max(length(way.xz), 0.001);
  for (int i = 0; i < 3; i++) {
    float n = float(i);
    float range = crest(a + n * 1.7, 3.0 + n * 11.0);
    float high = (0.135 - n * 0.032) * smoothstep(0.35, 1.0, range) + 0.012;
    float in_ = smoothstep(0.0, 0.0016, high - angle);
    if (in_ <= 0.0) continue;
    // Snow on one side of each crest, blue shade and rock on the other.
    float slope = crest(a + n * 1.7 + 0.006 + (high - angle) * 0.35, 3.0 + n * 11.0) - crest(a + n * 1.7 - 0.006 + (high - angle) * 0.1, 3.0 + n * 11.0);
    float rough = noise(vec2(a * 210.0 + angle * 190.0, angle * 260.0 - a * 90.0)) - 0.5;
    float bright = smoothstep(-0.05, 0.05, slope + rough * 0.045);
    vec3 snow = mix(vec3(0.60, 0.70, 0.86), mix(vec3(0.97, 0.98, 1.0), warm, max(dawn, dusk) * 0.8), bright);
    snow = mix(snow, vec3(0.42, 0.47, 0.58), smoothstep(0.16, 0.34, rough) * 0.55);
    snow = mix(snow, vec3(0.60, 0.65, 0.72), gray * 0.7);
    snow = mix(snow, vec3(0.07, 0.10, 0.21), dark * 0.92);
    float far = mix(0.62, 0.36, n / 2.0) + smoothstep(0.05, 0.0, angle) * 0.35 + gray * 0.25;
    color = mix(color, mix(snow, haze, clamp(far, 0.0, 1.0)), in_);
  }
  color = mix(haze, color, smoothstep(-0.02, 0.012, way.y));
  // These are colors of a screen; light adds up differently.
  gl_FragColor = vec4(pow(color, vec3(2.2)) * 1.25, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** The sky for someone standing on the mountain: sun, clouds and far ranges. From above, the page's own sky is enough. */
export class Heaven {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor() {
    const material = new THREE.ShaderMaterial({
      uniforms: { sun: { value: new THREE.Vector3(0, 1, 0) }, haze: { value: new THREE.Vector3() }, dawn: { value: 0 }, dusk: { value: 0 }, gray: { value: 0 }, dark: { value: 0 }, time: { value: 0 } },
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

  /** `haze` is the color in which far things disappear. */
  light(day: Daylight, look: { dark: number; gray: number; time: number }, haze: THREE.Color): void {
    const { uniforms } = this.mesh.material;
    (uniforms.sun.value as THREE.Vector3).copy(day.sun);
    const { r, g, b } = haze.getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace);
    (uniforms.haze.value as THREE.Vector3).set(r, g, b);
    Object.assign(uniforms.dawn, { value: day.dawn });
    Object.assign(uniforms.dusk, { value: day.dusk });
    for (const name of ['dark', 'gray', 'time'] as const) uniforms[name].value = look[name];
  }
}
