import * as THREE from 'three';
import { seeded } from '../../../shared/random';
import { SCALE } from './world';

export const FLAKES = 22_000;

/** Falling snow for someone in it, in meters: a few large flakes close by, more small ones behind them, and far away only a fine veil. */
export const LAYERS = [
  { part: 0.14, room: 20, size: [0.02, 0.055] },
  { part: 0.36, room: 56, size: [0.03, 0.075] },
  { part: 0.5, room: 170, size: [0.07, 0.14] },
] as const;

/** Flakes come in softly until they are this far from the eye, in meters. The large ones of the veil stay far away. */
export const clearFor = (room: number): number => Math.max(3.2, room * 0.1);

/** Seconds for which a picture is exposed: what moves meanwhile becomes a streak. */
const SHUTTER = 1 / 95;
/** Meters per second. Anything faster was a jump of the camera. */
const FASTEST = 70;

const SPRITE = 64;

/** Four pictures of snow in a square: a soft grain, two ragged clumps and a crystal. Counted out, not drawn on a canvas, like `dot`. */
export function snowPictures(): THREE.DataTexture {
  const side = SPRITE * 2;
  const pixels = new Uint8Array(side * side * 4).fill(255);
  const random = seeded(41);
  const clump = () => Array.from({ length: 8 }, (_, i) => {
    const [turn, out] = [i * 2.4 + random(), 0.12 + random() * 0.36];
    return { x: Math.cos(turn) * out, y: Math.sin(turn) * out, r: 0.2 + random() * 0.2 };
  });
  const soft = (away: number, from: number, to: number) => {
    const t = Math.min(1, Math.max(0, (to - away) / (to - from)));
    return t * t * (3 - 2 * t);
  };
  const ragged = (blobs: ReturnType<typeof clump>) => (x: number, y: number) =>
    1 - blobs.reduce((clear, b) => clear * (1 - 0.72 * soft(Math.hypot(x - b.x, y - b.y), 0, b.r * 1.5)), 1);
  const crystal = (x: number, y: number) => {
    const away = Math.hypot(x, y);
    // Six equal arms: everything is folded onto half of one.
    const sixth = Math.PI / 3;
    const turn = Math.abs(((Math.atan2(y, x) + Math.PI * 2 + sixth / 2) % sixth) - sixth / 2);
    const [along, off] = [away * Math.cos(turn), away * Math.sin(turn)];
    let most = Math.max(soft(off, 0.02, 0.11) * soft(along, 0.74, 0.88), soft(away, 0.1, 0.26));
    for (const [at, long] of [[0.3, 0.26], [0.52, 0.2]]) {
      // Twigs point outward at 60 degrees.
      const [u, v] = [along - at, off];
      const on = u * 0.5 + v * 0.866;
      if (on > 0) most = Math.max(most, soft(Math.abs(u * 0.866 - v * 0.5), 0.015, 0.09) * soft(on, long * 0.8, long));
    }
    return most;
  };
  const pictures = [(x: number, y: number) => soft(Math.hypot(x, y), 0.05, 0.92), ragged(clump()), ragged(clump()), crystal];
  pictures.forEach((picture, p) => {
    for (let row = 0; row < SPRITE; row++) {
      for (let col = 0; col < SPRITE; col++) {
        const [x, y] = [col, row].map(v => ((v + 0.5) / SPRITE) * 2 - 1);
        const i = ((p >> 1) * SPRITE + row) * side + (p & 1) * SPRITE + col;
        // Nothing reaches the edge, or it would show in the picture next to it.
        pixels[i * 4 + 3] = Math.round(255 * picture(x, y) * soft(Math.max(Math.abs(x), Math.abs(y)), 0.84, 0.95));
      }
    }
  });
  const texture = new THREE.DataTexture(pixels, side, side);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/** For each flake: its place from 0 to 1, and room, size, picture and a number of its own. Any first part of them has all layers in it. */
export function scatter(count: number): { place: Float32Array; kind: Float32Array } {
  const random = seeded(7);
  const place = Float32Array.from({ length: count * 3 }, random);
  const kind = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    let pick = (i * 0.6180339887) % 1;
    const layer = LAYERS.find(l => (pick -= l.part) < 0) ?? LAYERS[LAYERS.length - 1];
    const [small, large] = layer.size;
    // Most are small.
    const size = small + (large - small) * random() ** 2;
    const picture = layer === LAYERS[0] ? 1 + Math.floor(random() * 3) : layer === LAYERS[1] ? Math.floor(random() * 3) : 0;
    kind.set([layer.room * SCALE, size * SCALE, picture, random()], i * 4);
  }
  return { place, kind };
}

const VERTEX = `
attribute vec3 place; attribute vec4 kind;
uniform vec3 eye, ahead, drift, flow; uniform vec2 screen; uniform float map, time, gusts;
varying vec2 vAt; varying float vShow;
void main() {
  float own = kind.w, box = map > 0. ? map : kind.x;
  vec3 middle = map > 0. ? ahead : ahead * box * .36;
  // Fixed in the world, so the snow doesn't move along with the camera.
  vec3 p = mod(place * box + drift * vec3(.8 + own * .4, .7 + fract(own * 7.) * .6, 1.) - eye - middle, box) - box * .5;
  vec3 edge = abs(p) / box;
  float show = 1. - smoothstep(.37, .5, max(edge.x, max(edge.y, edge.z)));
  // Gusts bring thicker and thinner snow.
  vec3 w = (p + middle + eye - drift * .7) * (map > 0. ? 9. / map : 16.);
  show *= 1. - gusts * (.5 + .5 * sin(w.x + sin(w.z * .7) * 1.6) * sin(w.z * .8 + w.y * 1.3));
  float sway = time * (1.1 + own) + own * 40.;
  p += vec3(sin(sway), 0., cos(sway * .8)) * (map > 0. ? .004 * map : .0012);

  vec3 seen = mat3(viewMatrix) * (p + middle);
  float away = -seen.z;
  float clear = max(.032, kind.x * .1);
  if (map == 0.) show *= smoothstep(clear * .28, clear, away);
  if (away < .001 || show < .004) { gl_Position = vec4(0., 0., 2., 1.); vShow = 0.; vAt = vec2(0.); return; }

  float big = (map > 0. ? map * (.0022 + own * .0026) : kind.y) * screen.y * projectionMatrix[1][1] * .5 / away;
  // Never smaller than the screen can show: fainter instead.
  float wide = clamp(big, 1.7, screen.y * .022);
  show *= min(1., big / wide);

  // What moves past becomes a streak, never one that reaches the eye.
  vec3 move = mat3(viewMatrix) * flow;
  move *= min(1., .5 * away / max(length(move), 1e-6));
  vec4 a = projectionMatrix * vec4(seen - move * .5, 1.), b = projectionMatrix * vec4(seen + move * .5, 1.);
  vec2 from = a.xy / a.w * screen * .5, to = b.xy / b.w * screen * .5, line = to - from;
  float len = length(line), fast = smoothstep(.3, 1.2, len / wide), turn = sway * .6;
  vec2 axis = vec2(cos(turn), sin(turn));
  if (dot(axis, line) < 0.) axis = -axis;
  axis = normalize(mix(axis, line / max(len, 1e-4), fast) + 1e-5);
  len = min(len, screen.y * .09);
  show *= pow(wide / (wide + len), .35);
  vec2 on = (from + to) * .5 + axis * position.x * (wide + len) + vec2(-axis.y, axis.x) * position.y * wide;
  vec4 c = projectionMatrix * vec4(seen, 1.);
  gl_Position = vec4(on / (screen * .5) * c.w, c.zw);
  // A streak has no shape any more.
  float picture = fast > .6 ? 0. : kind.z;
  vAt = (position.xy + .5 + vec2(mod(picture, 2.), floor(picture * .5))) * .5;
  vShow = show;
}`;

const FRAGMENT = `
uniform sampler2D pictures; uniform float bright, thick; varying vec2 vAt; varying float vShow;
void main() {
  float a = texture2D(pictures, vAt).a * vShow * thick;
  if (a < .004) discard;
  gl_FragColor = vec4(vec3(.97, .99, 1.03) * bright, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Falling snow, moved by the graphics card. */
export class Flakes {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly before = new THREE.Vector3();
  private readonly speed = new THREE.Vector3();
  private was = false;

  constructor() {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    const { place, kind } = scatter(FLAKES);
    geometry.setAttribute('place', new THREE.InstancedBufferAttribute(place, 3));
    geometry.setAttribute('kind', new THREE.InstancedBufferAttribute(kind, 4));
    const vector = () => ({ value: new THREE.Vector3() });
    const material = new THREE.ShaderMaterial({
      uniforms: {
        eye: vector(), ahead: vector(), drift: vector(), flow: vector(), screen: { value: new THREE.Vector2(1, 1) },
        map: { value: 0 }, time: { value: 0 }, gusts: { value: 0 }, bright: { value: 1 }, thick: { value: 1 }, pictures: { value: snowPictures() },
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.onBeforeRender = renderer => {
      // The picture may have fewer pixels than the window.
      const target = renderer.getRenderTarget();
      if (target) material.uniforms.screen.value.set(target.width, target.height);
      else renderer.getDrawingBufferSize(material.uniforms.screen.value);
      material.uniformsNeedUpdate = true;
    };
  }

  /** `falling` and `wind` as in the weather. `close` is for someone in the snow, otherwise it is seen from above. */
  update(camera: THREE.Camera, target: THREE.Vector3, { falling, wind, time, seconds, bright, close }: { falling: number; wind: number; time: number; seconds: number; bright: number; close: boolean }): void {
    this.mesh.visible = falling > 0.02;
    const { uniforms: u } = this.mesh.material;
    const eye = camera.position;
    const air = new THREE.Vector3();
    if (close) air.set(0.3 + wind * 2.6, -(1.1 + falling * 0.9), wind * 0.8).multiplyScalar(SCALE);
    else air.set(wind * 0.48, -0.9 * (0.6 + falling), 0);
    if (seconds > 0) {
      const now = eye.clone().sub(this.before).divideScalar(seconds);
      if (!close || !this.was || now.length() > FASTEST * SCALE) now.set(0, 0, 0);
      this.speed.lerp(now, 1 - Math.exp(-seconds * 12));
    } else this.speed.set(0, 0, 0);
    this.before.copy(eye);
    this.was = close;
    if (!this.mesh.visible) return;
    u.drift.value.addScaledVector(air, seconds);
    u.eye.value.copy(eye);
    u.flow.value.copy(seconds > 0 && close ? air.sub(this.speed).multiplyScalar(SHUTTER) : air.set(0, 0, 0));
    if (close) u.ahead.value.copy(target).sub(eye).normalize();
    else u.ahead.value.copy(target).sub(eye).multiplyScalar(0.45);
    u.map.value = close ? 0 : Math.max(8, eye.distanceTo(target) * 1.5);
    u.time.value = time % 1000;
    u.gusts.value = Math.min(0.55, wind * 0.25);
    u.bright.value = bright * (close ? 2.3 : 1);
    u.thick.value = 0.92;
    const most = close ? FLAKES : 7000;
    this.mesh.geometry.instanceCount = Math.floor(most * Math.min(1, falling * 1.1));
  }
}
