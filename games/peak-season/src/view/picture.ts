import * as THREE from 'three';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/** How much of the time between two pictures the camera keeps its eye open, and how long that time is at 60 pictures a second. */
const SHUTTER = 0.55;
const USUAL = 1000 / 60;
/** Units the camera moves at most between two pictures. More than that is a jump, which must not smear. */
const JUMP = 0.02;

const QUAD = 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
/** Where in front of the camera a dot of the picture is. */
const PLACE = `
uniform sampler2D depth; uniform mat4 back; uniform vec2 texel; varying vec2 vUv;
// Exactly on a dot, or the smaller pictures would fall between two of them and show lines.
vec2 dot_(vec2 at) { vec2 size = vec2(textureSize(depth, 0)); return (floor(at * size + .25) + .5) / size; }
vec3 place(vec2 at) { at = dot_(at); vec4 p = back * vec4(vec3(at, texture2D(depth, at).x) * 2. - 1., 1.); return p.xyz / p.w; }
float deep(vec2 at) { float z = texture2D(depth, dot_(at)).x * 2. - 1.; return (back[2][2] * z + back[3][2]) / (back[2][3] * z + back[3][3]); }`;
const NOISE = 'fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))))';

/** Darkens corners and the places where things touch. */
const CONTACT = `${PLACE}
uniform float tall;
void main() {
  vec3 p = place(vUv);
  // Far away there is nothing to see of it.
  if (-p.z > 1.6) { gl_FragColor = vec4(1.); return; }
  vec3 l = p - place(vUv - vec2(texel.x, 0.)), r = place(vUv + vec2(texel.x, 0.)) - p, d = p - place(vUv - vec2(0., texel.y)), u = place(vUv + vec2(0., texel.y)) - p;
  vec3 n = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(d.z) < abs(u.z) ? d : u));
  float reach = .0042, spin = ${NOISE} * 6.2832;
  float big = min(reach * tall * .5 / -p.z, .16), sum = 0.;
  for (int i = 0; i < 12; i++) {
    float f = (float(i) + .5) / 12., a = float(i) * 2.39996 + spin;
    vec3 o = place(vUv + vec2(cos(a) * texel.x / texel.y, sin(a)) * big * f) - p;
    float far = length(o);
    sum += max(0., dot(o / max(far, 1e-7), n) - .12) * (1. - smoothstep(reach * .5, reach * 1.6, far));
  }
  gl_FragColor = vec4(vec3(clamp(1. - sum / 12. * 1.7, 0., 1.)), 1.);
}`;
/** What is brighter than white, for the glow around it. */
const BRIGHT = `
uniform sampler2D picture; uniform vec2 texel; varying vec2 vUv;
vec3 over(vec2 o) { return clamp(texture2D(picture, vUv + o * texel).rgb - 4., 0., 24.); }
void main() { gl_FragColor = vec4((over(vec2(-1.)) + over(vec2(1., -1.)) + over(vec2(-1., 1.)) + over(vec2(1.))) * .25, 1.); }`;
const SOFT = `
uniform sampler2D picture; uniform vec2 way; varying vec2 vUv;
void main() {
  vec3 sum = vec3(0.); float all = 0.;
  for (int i = -6; i <= 6; i++) { float w = exp(-float(i * i) / 14.); sum += texture2D(picture, vUv + way * float(i) * 1.5).rgb * w; all += w; }
  gl_FragColor = vec4(sum / all, 1.);
}`;
/** Puts it all together: shade, glow, a slight blur along the way of the camera, and the colors of a photo. */
const DEVELOP = `
${PLACE}
uniform sampler2D picture, shade, glow; uniform mat4 before; uniform vec2 half_; uniform vec3 who; uniform float shutter;
#include <tonemapping_pars_fragment>
float shaded(float z) {
  float sum = 0., all = 0.;
  vec2 corner = (floor(vUv / half_ - .5) + .5) * half_;
  for (int x = -1; x <= 2; x++) for (int y = -1; y <= 2; y++) {
    vec2 at = corner + vec2(x, y) * half_;
    float w = 1. / (1e-3 + abs(deep(at) - z) / -z * 40.);
    sum += texture2D(shade, at).x * w; all += w;
  }
  return sum / all;
}
void main() {
  vec3 c = texture2D(picture, vUv).rgb;
  #ifdef RICH
  vec3 p = place(vUv);
  // The skier in the middle moves along with the camera, so only the world around them is blurred.
  vec3 off = p - who; off.y -= clamp(off.y, 0., .015);
  vec4 was = before * vec4(p, 1.);
  vec2 way = (vUv - (was.xy / was.w * .5 + .5)) * shutter * smoothstep(.015, .034, length(off));
  way *= min(1., .035 / max(length(way), 1e-6));
  if (dot(way / texel, way / texel) > .6) {
    float all = 1., start = ${NOISE} - .5;
    for (int i = 0; i < 7; i++) {
      vec2 at = vUv + way * ((float(i) + .5 + start) / 7. - .5);
      // What is in front stays sharp, and leaves no trace on what is behind it.
      float w = step(deep(at), p.z * .82);
      c += texture2D(picture, at).rgb * w; all += w;
    }
    c /= all;
  }
  // Shade on snow is a little blue.
  if (-p.z < 1.6) c *= mix(vec3(.10, .14, .22), vec3(1.), shaded(p.z));
  c += texture2D(glow, vUv).rgb * .12;
  #endif
  c = ACESFilmicToneMapping(c);
  c = mix(c * 12.92, 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, step(.0031308, c));
  gl_FragColor = vec4(c, 1.);
}`;

const quad = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, defines = {}): FullScreenQuad =>
  new FullScreenQuad(new THREE.ShaderMaterial({ uniforms, defines, vertexShader: QUAD, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false }));

/** Where the skier is, for whom nothing is blurred. */
export interface Taken {
  who: THREE.Vector3;
  /** Without shade, glow and blur, for slow computers. The things themselves look the same, so nothing has to be prepared again. */
  plain: boolean;
}

/** The picture for someone on skis. */
export class Picture {
  private readonly scene3d: THREE.WebGLRenderTarget;
  private readonly shade = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  private readonly glow = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, type: THREE.HalfFloatType }));
  private readonly photo = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  private readonly texel = { value: new THREE.Vector2() };
  private readonly back = { value: new THREE.Matrix4() };
  private readonly before = { value: new THREE.Matrix4() };
  private readonly who = { value: new THREE.Vector3() };
  private readonly shutter = { value: 0 };
  private readonly half = { value: new THREE.Vector2() };
  private readonly contact: FullScreenQuad;
  private readonly bright: FullScreenQuad;
  private readonly soft: FullScreenQuad;
  private readonly rich: FullScreenQuad;
  private readonly simple: FullScreenQuad;
  private readonly edges = new FullScreenQuad(new THREE.ShaderMaterial({ ...FXAAShader, uniforms: THREE.UniformsUtils.clone(FXAAShader.uniforms), depthTest: false, depthWrite: false, toneMapped: false }));
  private readonly last = { view: new THREE.Matrix4(), eye: new THREE.Vector3(), time: -Infinity };
  /** Some people get sick of it. */
  private readonly still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private fitted = '';

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly scene: THREE.Scene, private readonly camera: THREE.PerspectiveCamera) {
    this.scene3d = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) });
    const [picture, depth] = [{ value: this.scene3d.texture }, { value: this.scene3d.depthTexture }];
    const { texel, back, before, who, shutter, half } = this;
    this.contact = quad(CONTACT, { depth, back, texel: half, tall: { value: 1 } });
    this.bright = quad(BRIGHT, { picture, texel });
    this.soft = quad(SOFT, { picture: { value: null }, way: { value: new THREE.Vector2() } });
    const exposure = { value: 1 };
    this.rich = quad(DEVELOP, { picture, depth, back, texel, before, who, shutter, half_: half, shade: { value: this.shade.texture }, glow: { value: this.glow[0].texture }, toneMappingExposure: exposure }, { RICH: 1 });
    this.simple = quad(DEVELOP, { picture, depth, back, texel, before, who, shutter, half_: half, shade: { value: null }, glow: { value: null }, toneMappingExposure: exposure });
  }

  private fit(width: number, height: number, sharp: number): void {
    const name = `${width} ${height} ${sharp}`;
    if (name === this.fitted) return;
    this.fitted = name;
    const [w, h] = [Math.max(1, Math.floor(width * sharp)), Math.max(1, Math.floor(height * sharp))];
    const [hw, hh] = [Math.ceil(w / 2), Math.ceil(h / 2)];
    this.scene3d.setSize(w, h);
    this.photo.setSize(w, h);
    this.shade.setSize(hw, hh);
    for (const glow of this.glow) glow.setSize(Math.ceil(w / 4), Math.ceil(h / 4));
    this.texel.value.set(1 / w, 1 / h);
    this.half.value.set(1 / hw, 1 / hh);
    uniforms(this.edges).resolution.value.set(1 / w, 1 / h);
  }

  /** Gets everything ready, also what isn't in sight yet, so that nothing has to wait for it later. */
  prepare(): void {
    this.into(this.scene3d, () => this.renderer.compile(this.scene, this.camera));
  }

  private into(target: THREE.WebGLRenderTarget | null, draw: () => void): void {
    this.renderer.setRenderTarget(target);
    draw();
    this.renderer.setRenderTarget(null);
  }

  render(width: number, height: number, sharp: number, { who, plain }: Taken): void {
    const { renderer, camera, last } = this;
    this.fit(width, height, sharp);
    this.into(this.scene3d, () => renderer.render(this.scene, camera));

    const now = performance.now();
    this.back.value.copy(camera.projectionMatrixInverse);
    this.before.value.copy(last.view).multiply(camera.matrixWorld);
    this.who.value.copy(who).applyMatrix4(camera.matrixWorldInverse);
    const jumped = last.eye.distanceTo(camera.position) > JUMP || now - last.time > 200;
    // Slow pictures are far apart. The blur stays as long as if they were not.
    this.shutter.value = jumped || this.still ? 0 : SHUTTER * Math.min(1, USUAL / Math.max(1, now - last.time));
    last.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    last.eye.copy(camera.position);
    last.time = now;

    if (!plain) {
      uniforms(this.contact).tall.value = camera.projectionMatrix.elements[5];
      this.into(this.shade, () => this.contact.render(renderer));
      const [a, b] = this.glow;
      this.into(a, () => this.bright.render(renderer));
      for (const [from, to, x, y] of [[a, b, 1 / a.width, 0], [b, a, 0, 1 / a.height]] as const) {
        uniforms(this.soft).picture.value = from.texture;
        uniforms(this.soft).way.value.set(x, y);
        this.into(to, () => this.soft.render(renderer));
      }
    }
    const develop = plain ? this.simple : this.rich;
    uniforms(develop).toneMappingExposure.value = renderer.toneMappingExposure;
    this.into(this.photo, () => develop.render(renderer));
    uniforms(this.edges).tDiffuse.value = this.photo.texture;
    this.into(null, () => this.edges.render(renderer));
  }
}
const uniforms = (quad: FullScreenQuad): Record<string, THREE.IUniform> => (quad.material as THREE.ShaderMaterial).uniforms;
