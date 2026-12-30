import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { Heaven } from './heaven';

/** What the player chose. `auto` starts high, and goes to simple where the computer is too slow for it. */
export type Graphics = 'auto' | 'high' | 'simple';

/** A picture took this many milliseconds too long, and so many slow ones have to come together. */
const SLOW = { over: 21, count: 25 };
/** Watches how long pictures take, and says what to leave out. */
export class Pace {
  private slow = 0;
  private simple = false;

  /** `sharp` is how many pixels there are for a point of the screen. Only with `may` does it go to simple. */
  constructor(public sharp: number, private readonly may: boolean) {}

  step(milliseconds: number): 'keep' | 'fewer pixels' | 'simple' {
    // Somebody looked at something else for a while.
    if (milliseconds > 200) return 'keep';
    this.slow = Math.max(0, this.slow + (milliseconds > SLOW.over ? 1 : -0.5));
    if (this.slow < SLOW.count) return 'keep';
    this.slow = 0;
    if (this.sharp > 1) {
      this.sharp = Math.max(1, this.sharp - 0.25);
      return 'fewer pixels';
    }
    if (!this.may || this.simple) return 'keep';
    this.simple = true;
    return 'simple';
  }
}

/** What the light of the sky depends on: where the sun is, and how pink, golden, gray and dark everything is. */
export interface SkyLook {
  x: number;
  y: number;
  z: number;
  dawn: number;
  dusk: number;
  gray: number;
  dark: number;
}
/** Takes pictures of the whole sky, whose light then falls on everything. */
export class SkyLight {
  private readonly room = new THREE.Scene();
  private readonly snow = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.BackSide });
  private readonly pmrem: THREE.PMREMGenerator;
  private target: THREE.WebGLRenderTarget | null = null;
  private before: SkyLook | null = null;

  constructor(renderer: THREE.WebGLRenderer) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    // Below the horizon there is bright snow.
    this.room.add(new THREE.Mesh(new THREE.SphereGeometry(50, 24, 12, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), this.snow));
  }

  /** Whether anybody could see that the light changed. */
  static differs(before: SkyLook | null, now: SkyLook): boolean {
    if (!before) return true;
    if (Math.hypot(now.x - before.x, now.y - before.y, now.z - before.z) > 0.04) return true;
    return (['dawn', 'dusk', 'gray', 'dark'] as const).some(k => Math.abs(now[k] - before[k]) > 0.04);
  }

  /** The graphics card lost its pictures, for example while the computer slept. */
  forget(): void {
    this.before = null;
  }

  /** The light of the sky as it is now. `ground` is the color of the snow. */
  now(heaven: Heaven, look: SkyLook, ground: THREE.Color): THREE.Texture {
    if (this.target && !SkyLight.differs(this.before, look)) return this.target.texture;
    this.before = look;
    const { mesh } = heaven;
    const [parent, visible, at] = [mesh.parent, mesh.visible, mesh.position.clone()];
    this.room.add(mesh);
    mesh.visible = true;
    mesh.position.set(0, 0, 0);
    this.snow.color.copy(ground);
    const old = this.target;
    this.target = this.pmrem.fromScene(this.room, 0.01, 0.1, 200);
    old?.dispose();
    mesh.position.copy(at);
    mesh.visible = visible;
    if (parent) parent.add(mesh);
    else mesh.removeFromParent();
    return this.target.texture;
  }
}

const QUAD = 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const PLACE = `
uniform sampler2D depth; uniform mat4 back; uniform vec2 texel; varying vec2 vUv;
vec3 place(vec2 at) { vec4 p = back * vec4(vec3(at, texture2D(depth, at).x) * 2. - 1., 1.); return p.xyz / p.w; }`;
/** Darkens corners and the places where things touch. */
class Contact extends Pass {
  private readonly shade = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  private readonly find = new THREE.ShaderMaterial({
    uniforms: { depth: { value: null }, back: { value: new THREE.Matrix4() }, view: { value: new THREE.Matrix4() }, texel: { value: new THREE.Vector2() } },
    vertexShader: QUAD,
    fragmentShader: `${PLACE}
uniform mat4 view;
void main() {
  vec3 p = place(vUv);
  // Far away there is nothing to see of it.
  if (-p.z > 1.6) { gl_FragColor = vec4(1.); return; }
  vec3 l = p - place(vUv - vec2(texel.x, 0.)), r = place(vUv + vec2(texel.x, 0.)) - p, d = p - place(vUv - vec2(0., texel.y)), u = place(vUv + vec2(0., texel.y)) - p;
  vec3 n = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(d.z) < abs(u.z) ? d : u));
  float reach = .0042, spin = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2832;
  float big = min(reach * view[1][1] * .5 / -p.z, .16), sum = 0.;
  for (int i = 0; i < 18; i++) {
    float f = (float(i) + .5) / 18., a = float(i) * 2.39996 + spin;
    vec3 o = place(vUv + vec2(cos(a) * texel.x / texel.y, sin(a)) * big * f) - p;
    float far = length(o);
    sum += max(0., dot(o / max(far, 1e-7), n) - .12) * (1. - smoothstep(reach * .5, reach * 1.6, far));
  }
  gl_FragColor = vec4(vec3(clamp(1. - sum / 18. * 1.7, 0., 1.)), 1.);
}`,
    depthTest: false,
  });
  private readonly blend = new THREE.ShaderMaterial({
    uniforms: { depth: { value: null }, picture: { value: null }, shade: { value: null }, back: this.find.uniforms.back, texel: this.find.uniforms.texel },
    vertexShader: QUAD,
    fragmentShader: `${PLACE}
uniform sampler2D picture, shade;
void main() {
  float z = place(vUv).z, sum = 0., all = 0.;
  for (int x = -2; x <= 1; x++) for (int y = -2; y <= 1; y++) {
    vec2 at = vUv + (vec2(x, y) + .5) * texel;
    float w = 1. / (1e-3 + abs(place(at).z - z) / -z * 40.);
    sum += texture2D(shade, at).x * w; all += w;
  }
  vec4 c = texture2D(picture, vUv);
  // Shade on snow is a little blue.
  gl_FragColor = vec4(c.rgb * mix(vec3(.10, .14, .22), vec3(1.), sum / all), c.a);
}`,
    depthTest: false,
  });
  private readonly quad = new FullScreenQuad();
  constructor(private readonly camera: THREE.PerspectiveCamera) {
    super();
  }
  override setSize(width: number, height: number): void {
    this.shade.setSize(width, height);
    this.find.uniforms.texel.value.set(1 / width, 1 / height);
  }
  override render(renderer: THREE.WebGLRenderer, write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget): void {
    this.find.uniforms.depth.value = this.blend.uniforms.depth.value = read.depthTexture;
    this.find.uniforms.back.value.copy(this.camera.projectionMatrixInverse);
    this.find.uniforms.view.value.copy(this.camera.projectionMatrix);
    this.quad.material = this.find;
    renderer.setRenderTarget(this.shade);
    this.quad.render(renderer);
    this.blend.uniforms.picture.value = read.texture;
    this.blend.uniforms.shade.value = this.shade.texture;
    this.quad.material = this.blend;
    renderer.setRenderTarget(this.renderToScreen ? null : write);
    this.quad.render(renderer);
  }
}

/** The picture for someone on skis: soft shade where things touch, and a slight glow around what is very bright. */
export class Picture {
  private readonly composer: EffectComposer;
  private fitted = '';

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const size = renderer.getSize(new THREE.Vector2());
    this.composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(size.x, size.y, THREE.UnsignedIntType) }));
    for (const pass of [new RenderPass(scene, camera), new Contact(camera), new UnrealBloomPass(size.clone(), 0.05, 0.5, 4), new OutputPass()]) this.composer.addPass(pass);
  }

  render(width: number, height: number, sharp: number): void {
    const fit = `${width} ${height} ${sharp}`;
    if (fit !== this.fitted) {
      this.composer.setPixelRatio(sharp);
      this.composer.setSize(width, height);
    }
    this.fitted = fit;
    this.composer.render();
  }
}
