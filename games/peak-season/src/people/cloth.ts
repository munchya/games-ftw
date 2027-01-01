import * as THREE from 'three';
import { BOARDS, NORDIC_SKIS, SKIS } from '../data/brands';
import { BIBS, LABELS, prints } from '../view/prints';
import { suitPrint } from '../view/suits';
import { nightGlow } from '../view/world';
import { ALL_BONES } from './bones';

/** What a part of a person is made of. Everybody is drawn with one material that paints each of these. */
export const STUFF = { plain: 0, jacket: 1, trousers: 2, gloves: 3, skin: 4, hair: 5, helmet: 6, frame: 7, lens: 8, strap: 9, collar: 10, tube: 11, boot: 12, pole: 13, ski: 14, board: 15, coat: 16, hat: 17, scarf: 18, metal: 19, suit: 20, suitLegs: 21, nordicSki: 22, raceTop: 23, raceLegs: 24, raceGloves: 25 } as const;
export type Stuff = keyof typeof STUFF;

/** Numbers of a person in the texture: rows of their bones, then colors, each with one more number. */
export const LOOK_AT = ALL_BONES.length * 3;
export const TEXELS = LOOK_AT + 8;

/** Finds the person and moves every corner with their bones. */
const FIND = `
attribute vec4 skinIndex;
attribute vec4 skinWeight;
attribute vec4 paint;
attribute float person;
uniform highp sampler2D people;
vec4 texel(int i) { return texelFetch(people, ivec2(i, int(person + .5)), 0); }
mat4 boneAt(float b) {
  int i = int(b + .5) * 3;
  return transpose(mat4(texel(i), texel(i + 1), texel(i + 2), vec4(0., 0., 0., 1.)));
}
mat4 moved() {
  mat4 m = skinWeight.x * boneAt(skinIndex.x);
  if (skinWeight.y > 0.) m += skinWeight.y * boneAt(skinIndex.y);
  if (skinWeight.z > 0.) m += skinWeight.z * boneAt(skinIndex.z);
  if (skinWeight.w > 0.) m += skinWeight.w * boneAt(skinIndex.w);
  return m;
}
/** Trousers go on over the boots, with some air around them. */
float swell() { return abs(paint.w - ${STUFF.trousers}.) < .5 ? .02 * smoothstep(-.7, -.84, position.y) : 0.; }
`;
type Shader = Parameters<THREE.Material['onBeforeCompile']>[0];
const follow = (shader: Shader, more = '', then = ''): void => {
  shader.vertexShader = `${FIND}${more}\n${shader.vertexShader}`
    .replace('void main() {', 'void main() {\n  mat4 body = moved();')
    .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(mat3(body) * normal + 1e-9);')
    .replace('#include <begin_vertex>', `vec3 transformed = (body * vec4(position + normal * swell(), 1.)).xyz;\n{ ${then} }`);
};

const C = LOOK_AT;
/** Which of a person's colors each stuff has. */
const CHOOSE = `
  vRest = position; vRestN = normal;
  int stuff = int(paint.w + .5);
  vec4 a = texel(${C}), b = texel(${C + 1}), c = texel(${C + 2}), d = texel(${C + 3}), e = texel(${C + 4}), f = texel(${C + 5}), g = texel(${C + 6}), k = texel(${C + 7});
  vec3 tone = vec3(1.);
  vOther = vec4(b.rgb, 0.);
  if (stuff == ${STUFF.jacket} || stuff == ${STUFF.coat}) { tone = a.rgb; vOther.w = a.w; }
  else if (stuff == ${STUFF.suit}) tone = a.rgb;
  else if (stuff == ${STUFF.suitLegs}) { tone = c.rgb; vOther.rgb = a.rgb; }
  else if (stuff == ${STUFF.trousers}) { tone = c.rgb; vOther.rgb = c.rgb * .35; }
  else if (stuff == ${STUFF.gloves}) { tone = vec3(.012, .013, .018); vOther.rgb = a.rgb * .7; }
  else if (stuff == ${STUFF.skin}) tone = g.rgb;
  else if (stuff == ${STUFF.hair}) tone = k.rgb;
  else if (stuff == ${STUFF.helmet} || stuff == ${STUFF.hat}) { tone = d.rgb; vOther = vec4(mix(d.rgb, vec3(.42, .46, .52), .6), d.w); }
  else if (stuff == ${STUFF.strap}) vOther.w = c.w;
  else if (stuff == ${STUFF.lens}) vOther.w = c.w;
  else if (stuff == ${STUFF.collar}) tone = b.rgb;
  else if (stuff == ${STUFF.scarf}) tone = f.rgb;
  else if (stuff == ${STUFF.boot}) tone = e.rgb;
  else if (stuff == ${STUFF.raceGloves}) tone = e.rgb;
  else if (stuff == ${STUFF.pole}) tone = f.rgb;
  else if (stuff == ${STUFF.ski}) vOther.w = e.w;
  else if (stuff == ${STUFF.nordicSki}) vOther.w = ${SKIS.length.toFixed(1)} + mod(e.w, ${NORDIC_SKIS.length.toFixed(1)});
  else if (stuff == ${STUFF.board}) vOther.w = f.w;
  vMain = paint.rgb * paint.rgb / 65025. * tone;
  // From 10 on it is about the helmet.
  vWho = vec4(paint.w, stuff == ${STUFF.helmet} ? b.w : mod(b.w, 10.), g.w, k.w);
`;
const VARY = `
varying vec3 vRest;
varying vec3 vRestN;
varying vec3 vMain;
flat varying vec4 vOther;
flat varying vec4 vWho;
`;

const TOOLS = `
uniform sampler2D names; uniform sampler2D numbers; uniform sampler2D skiTops; uniform sampler2D boardTops; uniform sampler2D suitPrint;
uniform vec3 shoulder; uniform vec3 elbow; uniform vec3 wrist; uniform vec3 knee; uniform vec3 skull;
uniform float nightGlow;
float hash3(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float noise3(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float ridge(vec3 p) { return 1. - abs(noise3(p) * 2. - 1.); }
/** A thin line around 0, with soft edges as wide as a pixel. */
float line(float d, float half_) { float w = fwidth(d) + 1e-5; return (1. - smoothstep(half_, half_ + w, abs(d))) * min(1., half_ * 4. / w); }
vec3 bumped(vec3 n, vec3 at, float h, float side) {
  vec3 dx = dFdx(at), dy = dFdy(at), r1 = cross(dy, n), r2 = cross(n, dx);
  float det = dot(dx, r1) * side;
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * n - g);
}
float along(vec3 p, vec3 a, vec3 b) { return dot(p - a, b - a) / dot(b - a, b - a); }
/** One of the four parts of a suit. It is read from its left to its right and down, and may jump from one side to the other. */
vec3 printed(vec2 at, vec2 corner) {
  vec2 gx = dFdx(at), gy = dFdy(at);
  gx.x -= floor(gx.x + .5); gy.x -= floor(gy.x + .5);
  vec2 to = (corner + clamp(at, .004, .996)) * .5;
  return textureGrad(suitPrint, vec2(to.x, 1. - to.y), gx * vec2(.5, -.5), gy * vec2(.5, -.5)).rgb;
}
/** One of the rows of a sheet, and nothing around it. */
vec4 rowOf(sampler2D sheet, vec2 at, float row, float rows) {
  vec2 inside = step(vec2(.01, .06), at) * step(at, vec2(.99, .94));
  vec2 one = vec2(1., 1. / rows);
  return textureGrad(sheet, vec2(at.x, (clamp(at.y, .04, .96) + rows - 1. - row) / rows), dFdx(at) * one, dFdy(at) * one) * inside.x * inside.y;
}
`;
const label = (row: string) => `rowOf(names, at, ${row}, ${LABELS.rows.toFixed(1)})`;

/** Changes `diffuseColor`, `rough`, `metal` and `h`, the height in meters. `p` is where this spot is on the upright body, `q` the same with both sides alike. */
const PAINT = `
  rough = .6; metal = 0.; h = 0.; facet = vec3(0.);
  vec3 p = vRest, q = vec3(abs(p.x), p.yz), n = vRestN;
  int stuff = int(vWho.x + .5);
  vec3 main_ = vMain, second = vOther.rgb;
  float row = vOther.w;
  /** Meters under one pixel: whatever is finer than that would only flicker. */
  float pixel = length(fwidth(p));
  float close_ = 1. - smoothstep(.0012, .006, pixel);
  float worn = noise3(p * 7. + vWho.w);
  float front = step(0., n.z);
  float lift = p.y - shoulder.y;
  diffuseColor.rgb = main_;
  float up = along(q, shoulder, elbow), low = along(q, elbow, wrist);
  /** Creases below a race number, or -1 where nobody wears one. */
  float bibbed = -1.;
  // On the sleeve, and not on the side of the body below it.
  float sleeve = step(length(q - mix(shoulder, elbow, clamp(up, 0., 1.))), .115) * step(0., up) + step(.8, up) * step(.27, q.x);
  float arm = min(1., smoothstep(.0, .03, up) * sleeve);
  if (stuff == ${STUFF.jacket} || stuff == ${STUFF.coat}) {
    bool coat = stuff == ${STUFF.coat};
    float cuff = smoothstep(.915, .918, low) * step(.4, q.x);
    float hem = 1. - smoothstep(-.118, -.116, p.y);
    float zip = line(p.x, .006) * front, teeth = line(p.x, .0016) * front;
    float cut, deep = 0., seams = 0.;
    if (coat) {
      // Quilted, with a belt at the waist on some.
      cut = 1.;
      float quilt = fract(p.y * 11. + (vWho.y > 1.5 ? 0. : q.x * 2.));
      float belt = vWho.y < .5 ? line(p.y - .03, .02) * (1. - arm) : 0.;
      if (vWho.y > .5) h += (.25 - (quilt - .5) * (quilt - .5)) * .02 * (1. - arm * .5);
      seams = vWho.y > .5 ? line(quilt - .5, .0) : 0.;
      deep = belt;
    } else if (vWho.y < .5) {
      // The yoke dips toward the middle of the back.
      cut = lift + .067 - q.x * .22 + front * .03;
      deep = max(smoothstep(-.001, .001, cut) * (1. - smoothstep(.40, .402, up) * arm), max(cuff, hem));
      seams = line(up - .401, .005) * arm;
    } else if (vWho.y < 1.5) {
      // A band across the chest and the arms, and a dark lower part.
      cut = p.y - .13 - (1. - front) * .02;
      float band = line(cut - .035, .012) * (1. - arm) + line(up - .62, .05) * arm;
      deep = max((1. - smoothstep(-.001, .001, cut)) * (1. - arm), max(band, cuff));
    } else {
      // One color, with stripes along the arms and at the sides.
      cut = lift + .02 - q.x * .1;
      vec3 way = normalize(elbow - shoulder);
      float outer = line(dot(n, normalize(vec3(way.y, -way.x, 0.) * vec3(-1., -1., 1.))) - .92, .1) * arm;
      deep = max(outer, max(cuff * .0 + hem, (1. - arm) * line(abs(n.x) - 1., .12) * step(p.y, .3)));
    }
    diffuseColor.rgb = mix(main_, second, deep);
    seams = max(seams, max(line(cut, .0014) * (1. - step(.4, up) * arm) * (coat ? 0. : 1.), max(line(low - .9165, .005) * step(.4, q.x), line(p.y + .117, .0012) * (coat ? 0. : 1.))));
    if (!coat) seams = max(seams, line(q.x - .118 - .03 * p.y, .0011) * step(p.y, .3) * step(q.x, .2) * (1. - arm));
    float pocket = line((q.x - .085) + (p.y - .03) * .35, .0028) * front * step(abs(p.y - .03), .07);
    float chest = coat ? 0. : line(q.x - .075, .0024) * step(0., p.x) * front * step(abs(p.y - .24), .045);
    h -= seams * .0012 + (zip - teeth) * -.0008 + teeth * .001 + (pocket + chest) * .0016;
    diffuseColor.rgb *= 1. - .45 * seams;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.012), max(zip, max(pocket, chest)));
    if (!coat && vWho.z < -.5) {
      // The name between the shoulders.
      vec2 at = vec2(.5 - p.x / .17, .5 + (lift + .007) / .0266);
      vec3 letters = dot(diffuseColor.rgb, vec3(.33)) > .45 ? vec3(.02) : vec3(.92);
      diffuseColor.rgb = mix(diffuseColor.rgb, letters, ${label(`(${LABELS.jackets.toFixed(1)} + row)`)}.a * step(n.z, 0.));
    }
    float dust = 0., folds = 0.;
    if (close_ > 0.) {
      // Small creases of stiff cloth, its weave, and snow dust.
      vec3 w = p * 20. + noise3(p * 11.) * 2.2;
      folds = close_ * ((ridge(w) * ridge(w * .6 + 7.)) * .0032 + ridge(p * 58. + noise3(p * 24.) * 2.) * .0007);
      h += folds;
      if (pixel < .0004) h += sin(p.y * 5200.) * sin((p.x + p.z) * 5200.) * .00001;
      if (!coat) dust = close_ * smoothstep(.78, 1.05, noise3(p * 60.) * .5 + noise3(p * 260.) * .5 + .1 * smoothstep(.0, -.15, p.y));
    }
    diffuseColor.rgb *= .93 + .1 * worn;
    rough = mix(.62, .5, worn) - zip * .25;
    if (coat) rough += .2;
    // Cloth of gold, for those who want to be seen.
    if (vWho.w < -.5) { metal = LENS * (1. - deep); rough = mix(.3, rough, deep); }
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .9, .96), dust * .45); rough = mix(rough, .9, dust);
    if (!coat || vWho.z > -.5) bibbed = folds;
  } else if (stuff == ${STUFF.suit}) {
    // Thin and tight, with darker sides and a name across the back.
    float sides = smoothstep(.62, .66, abs(n.x)) * (1. - arm) * step(q.y, shoulder.y - .1);
    float outer = vWho.y < .5 ? smoothstep(.55, .553, up) * arm : vWho.y < 1.5 ? line(up - .62, .09) * arm : 0.;
    float band = vWho.y < .5 ? 0. : (line(p.y - .2 - q.x * .35, .018) + line(p.y - .15 - q.x * .35, .006)) * (1. - arm);
    // From the hips down it looks like the legs, without a border between the two.
    float hips = 1. - smoothstep(-.031, -.029, p.y - q.x * .25);
    float deep = min(1., max(max(sides, outer), max(band, hips)));
    float zip = line(p.x, .0035) * front * step(.16, p.y);
    diffuseColor.rgb = mix(main_, second, deep);
    vec2 at = vec2(.5 - p.x / .17, .5 + (lift + .007) / .0266);
    vec3 letters = dot(diffuseColor.rgb, vec3(.33)) > .45 ? vec3(.02) : vec3(.92);
    if (vWho.z < -.5) diffuseColor.rgb = mix(diffuseColor.rgb, letters, ${label(`(${LABELS.jackets.toFixed(1)} + mod(vWho.y, 4.))`)}.a * step(n.z, 0.));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.012), zip);
    h -= (line(up - .551, .004) * arm + line(abs(n.x) - .64, .01) * (1. - arm)) * .0006;
    float folds = close_ * ridge(p * 34. + noise3(p * 14.) * 2.) * .0007;
    h += folds;
    bibbed = folds;
    diffuseColor.rgb *= .95 + .08 * worn;
    rough = .66;
  } else if (stuff == ${STUFF.suitLegs}) {
    float outer = smoothstep(.78, .8, n.x * sign(p.x)) * step(knee.y - .3, p.y);
    float cut = line(p.y - knee.y - .1 - n.z * .03, .012);
    diffuseColor.rgb = mix(main_, second, min(1., outer + cut * step(.5, vWho.y)));
    h += close_ * (ridge(p * 34. + noise3(p * 14.) * 2.) * .0007 * (1. + 2. * exp(-pow((p.y - knee.y) / .06, 2.)))) - line(abs(n.x) - .79, .01) * .0005;
    diffuseColor.rgb *= .95 + .08 * worn;
    rough = .68;
  } else if (stuff == ${STUFF.raceTop} || stuff == ${STUFF.raceLegs}) {
    // Skin-tight and shiny. The picture lies flat on the back and the front, and goes around arms and legs.
    vec3 out_ = vec3(n.x * sign(p.x), n.yz), way = normalize(elbow - shoulder), side_ = normalize(vec3(-way.y, way.x, 0.));
    float high = (.53 - p.y) / .68;
    vec3 body_ = n.z < 0. ? printed(vec2(.5 - p.x / .56, high), vec2(0.)) : printed(vec2(.5 + p.x / .56, high), vec2(1., 0.));
    vec3 armed = printed(vec2(.5 + atan(out_.z, dot(out_, side_)) / 6.28318, .5 * (clamp(up, 0., 1.) + clamp(low, 0., 1.))), vec2(0., 1.));
    vec3 legs = printed(vec2(.5 + atan(out_.x, out_.z) / 6.28318, -p.y / .97), vec2(1.));
    float hips = stuff == ${STUFF.raceLegs} ? 1. : 1. - smoothstep(-.031, -.029, p.y - q.x * .25);
    diffuseColor.rgb = mix(mix(body_, armed, arm), legs, hips);
    float zip = line(p.x, .003) * front * step(.0, p.y) * (1. - hips) * (1. - arm);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.02), zip);
    // Fine creases where it bends, and flat seams.
    float bent = exp(-pow((p.y - knee.y) / .07, 2.)) * hips + exp(-pow((up - 1.) / .16, 2.)) * arm;
    h += close_ * ridge(vec3(p.x * 16., p.y * 46., p.z * 16.) + noise3(p * 12.) * 2.) * (.0004 + .0012 * bent);
    h -= (line(p.y - q.x * .25 + .03, .0012) + line(up - .02, .008) * arm) * .0007;
    // Tightly knitted: it only shines where the light grazes it.
    if (close_ > 0.) h += close_ * (sin(p.y * 1500.) * sin(atan(p.x, p.z) * 190.) * .00004 + (noise3(p * 90.) - .5) * .00035);
    rough = .5 + .1 * worn;
  } else if (stuff == ${STUFF.raceGloves}) {
    float cuff = 1. - smoothstep(1.02, 1.025, low), strap = line(low - 1.075, .045);
    diffuseColor.rgb = mix(main_, vec3(.02), max(cuff, strap)); h += strap * .0016;
    if (close_ > 0.) h += close_ * ridge(p * 70. + noise3(p * 30.) * 2.) * .001;
    rough = .45;
  } else if (stuff == ${STUFF.trousers}) {
    float bend = p.y - knee.y;
    float patch_ = smoothstep(.0, .05, n.z) * step(abs(bend), .115);
    float seams = max(line(abs(bend) - .115, .0014) * front, line(n.z, .012) * step(abs(bend), .115));
    float guard = 1. - smoothstep(-.80, -.799, p.y);
    #ifdef WALKING
      // Whatever a coat covers can't stick out through it. Ordinary trousers have none of what skiing needs.
      if (p.y > -.37) discard;
      patch_ = guard = 0.; seams = line(abs(n.z) - .02, .01);
    #endif
    diffuseColor.rgb = mix(main_, second, max(guard, patch_ * .55));
    diffuseColor.rgb *= 1. - .4 * seams;
    float zip = line(n.z - .1, .035) * step(.5, n.x * sign(p.x)) * step(-.42, p.y) * step(p.y, -.1);
    #ifdef WALKING
      zip = 0.;
    #endif
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.01), zip);
    h -= seams * .0012 + zip * .0012;
    diffuseColor.rgb *= .92 + .14 * worn;
    rough = .68;
    if (close_ > 0.) {
      vec3 w = p * 19. + noise3(p * 10. + 3.) * 2.2;
      h += close_ * ((ridge(w) * ridge(w * .6 + 7.)) * .0034 + ridge(p * 55. + noise3(p * 22.) * 2.) * .0007);
      float dust = close_ * smoothstep(.62, 1.1, noise3(p * 46.) * .5 + noise3(p * 170.) * .2 + noise3(p * 640.) * .3 + .3 * smoothstep(-.68, -1., p.y) - .1);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .9, .96), dust * .6); rough = mix(rough, .9, dust);
    }
  } else if (stuff == ${STUFF.gloves}) {
    float cuff = 1. - smoothstep(1.02, 1.025, low);
    diffuseColor.rgb = mix(main_, second, cuff);
    h -= line(low - 1.022, .008) * .001;
    #ifndef WALKING
      // The strap of the pole goes around the wrist.
      float strap = line(low - 1.075, .045);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.05, .055, .065), strap); h += strap * .0016;
    #endif
    if (close_ > 0.) h += close_ * (ridge(p * 70. + noise3(p * 30.) * 2.) * .0012 + noise3(p * 420.) * .0002);
    rough = .55;
  } else if (stuff == ${STUFF.skin}) {
    vec3 s = p - skull;
    float cheek = smoothstep(.055, .0, length(s - vec3(sign(p.x) * .042, -.042, .08)));
    float lips = smoothstep(.026, .012, length((s - vec3(0., -.079, .097)) * vec3(1., 2.6, 1.)));
    diffuseColor.rgb = mix(main_, main_ * vec3(1.25, .62, .55), cheek * .4 + lips * .25);
    // Hair wherever a hat leaves room for it.
    float hair = smoothstep(-.012, .004, s.y - .035 + s.z * .55) * step(s.z, .075);
    #ifndef WALKING
      // Below a hat there is some at the back of the head, down to the neck.
      hair = max(hair, smoothstep(-.062, -.05, s.y + s.z * .25) * smoothstep(-.005, -.02, s.z));
    #endif
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.03, .02, .014), hair * .9);
    if (close_ > 0.) h += close_ * noise3(p * 900.) * .00012;
    rough = .52;
  } else if (stuff == ${STUFF.hair}) {
    h += sin(atan(p.x, p.z + .1) * 60. + noise3(p * 40.) * 4.) * .0012 * close_;
    diffuseColor.rgb *= .75 + .5 * noise3(vec3(p.x * 260., p.y * 14., p.z * 260.));
    rough = .5;
  } else if (stuff == ${STUFF.helmet}) {
    vec3 c = p - skull;
    float a = atan(abs(c.x), c.z), high = c.y;
    // Two rows of vents, and a groove around the shell.
    float hole = 0.;
    for (int i = 0; i < 4; i++) { float z = .062 - float(i) * .043; vec2 d = vec2((abs(c.x) - .034 - .006 * float(i == 1 || i == 2)) / .0068, (c.z - z) / .0165); hole = max(hole, (1. - smoothstep(.75, 1., length(d))) * step(.07, high)); }
    float groove = line(high - .038 + c.z * .12, .0016) * step(.9, a);
    float lower = (1. - smoothstep(-.001, .001, high - .037 + c.z * .12)) * step(.9, a);
    diffuseColor.rgb = mix(main_, second, lower);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.008), max(hole, groove));
    h -= hole * .004 + groove * .001;
    rough = mix(.2, .55, max(hole, lower)); if (vWho.w < -.5) metal = LENS * (1. - max(hole, lower));
    if (vWho.y > 9.5) {
      // Small mirrors all over it, each turned its own way.
      vec3 d = normalize(c - vec3(0., .0, .01));
      float down_ = acos(clamp(d.y, -1., 1.)) * 11., ring = floor(down_), many = max(6., floor(sin((ring + .5) / 11.) * 69.));
      float turn_ = (atan(d.x, d.z) / 6.28318 + .5) * many;
      vec3 id = vec3(ring, floor(turn_), 3.);
      float gap = max(smoothstep(.4, .48, abs(fract(down_) - .5)), smoothstep(.4, .48, abs(fract(turn_) - .5))) * close_;
      float shell_ = 1. - max(hole, max(lower, groove));
      facet = (vec3(hash3(id), hash3(id + 7.), hash3(id + 19.)) - .5) * .75 * shell_;
      diffuseColor.rgb = mix(diffuseColor.rgb, main_ * (.55 + .9 * hash3(id + 31.)) * (1. - .7 * gap), shell_);
      metal = LENS * shell_; rough = mix(rough, .14, shell_);
    }
    vec2 at = vec2(.5 - c.x / .1, .5 + (high - .004) / .0157);
    vec3 letters = dot(diffuseColor.rgb, vec3(.33)) > .4 ? vec3(.02) : vec3(.9);
    diffuseColor.rgb = mix(diffuseColor.rgb, letters, ${label(`(${LABELS.helmets.toFixed(1)} + row)`)}.a * step(c.z, 0.));
  } else if (stuff == ${STUFF.frame}) { diffuseColor.rgb = vec3(.01); rough = .5;
  } else if (stuff == ${STUFF.lens}) {
    // Colors of a mirror that change with the angle.
    float tilt = 1. - abs(dot(normalize(vNormal), normalize(vViewPosition)));
    vec3 near_ = row < .5 ? vec3(.9, .3, .05) : row < 1.5 ? vec3(.12, .42, .8) : row < 2.5 ? vec3(.1, .6, .34) : vec3(.6, .24, .68);
    diffuseColor.rgb = mix(near_, near_.gbr * .8 + .15, smoothstep(.15, .85, tilt));
    rough = .07; metal = LENS;
  } else if (stuff == ${STUFF.strap}) {
    vec3 c = p - skull;
    vec2 at = vec2(.5 - c.x / .16, .5 + (c.y - .0018) / .034);
    vec4 ink = ${label('row')};
    diffuseColor.rgb = mix(vec3(.009), ink.rgb, ink.a * step(c.z, 0.));
    if (pixel < .001) h += sin(p.y * 4200.) * .00012;
    rough = .85;
  } else if (stuff == ${STUFF.collar}) {
    float zip = line(p.x, .006) * front;
    diffuseColor.rgb = mix(main_, vec3(.012), zip);
    if (close_ > 0.) h += close_ * ridge(p * 20. + noise3(p * 11.) * 2.) * .0025;
  } else if (stuff == ${STUFF.tube} || stuff == ${STUFF.scarf} || stuff == ${STUFF.hat}) {
    if (stuff == ${STUFF.tube}) diffuseColor.rgb = vec3(.014, .017, .028);
    // Knitted.
    vec3 c = p - skull;
    float rib = sin(atan(c.x, c.z) * (stuff == ${STUFF.hat} ? 64. : 170.));
    if (stuff == ${STUFF.hat}) { float brim = 1. - smoothstep(.018, .02, c.y - c.z * .1); diffuseColor.rgb = mix(main_, second, brim * step(.5, vWho.y)); }
    float fine = 1. - smoothstep(.0008, .003, pixel);
    h += fine * (rib * .0009 + sin(p.y * 900.) * .0003);
    diffuseColor.rgb *= 1. - .3 * fine * (.5 - .5 * rib);
    if (stuff == ${STUFF.tube}) h += close_ * ridge(vec3(p.x * 14., p.y * 85. + noise3(p * 25.) * 2., p.z * 14.)) * .0035;
    rough = .95;
  } else if (stuff == ${STUFF.boot}) rough = .3;
  else if (stuff == ${STUFF.pole}) rough = .25;
  else if (stuff == ${STUFF.metal}) { rough = .3; metal = LENS; }
  else if (stuff == ${STUFF.ski} || stuff == ${STUFF.nordicSki} || stuff == ${STUFF.board}) {
    bool ski = stuff != ${STUFF.board};
    // Seen from behind, the left side is +x.
    vec2 at = stuff == ${STUFF.nordicSki} ? vec2(.5 - p.x / .022 * .48, (p.z + .86) / 1.95) : ski ? vec2(.5 - p.x / .061 * .48, (p.z + .81) / 1.748) : vec2(.5 - p.x / .149 * .48, (p.z + .79) / 1.58);
    float count = ski ? ${(SKIS.length + NORDIC_SKIS.length).toFixed(1)} : ${BOARDS.length.toFixed(1)};
    vec2 one = vec2(1. / count, 1.), to = vec2((at.x + row) / count, at.y);
    vec3 print_ = ski ? textureGrad(skiTops, to, dFdx(at) * one, dFdy(at) * one).rgb : textureGrad(boardTops, to, dFdx(at) * one, dFdy(at) * one).rgb;
    diffuseColor.rgb = main_ * print_;
    rough = .2;
  }
  if (vWho.z > -.5 && bibbed >= 0.) {
    // A race number over it, tight around the chest.
    float high = (p.y - .03) / (shoulder.y + .005);
    float edge = step(0., high) * step(high, 1.) * (1. - arm);
    vec2 at = vec2(atan(p.x, p.z - .01) / 6.28318, high);
    vec2 gx = dFdx(at), gy = dFdy(at);
    // Behind them the angle jumps from one end to the other.
    gx.x -= floor(gx.x + .5); gy.x -= floor(gy.x + .5);
    vec2 one = vec2(1., 1. / ${BIBS.toFixed(1)});
    vec3 cloth = textureGrad(numbers, vec2(fract(at.x), (at.y + ${(BIBS - 1).toFixed(1)} - vWho.z) / ${BIBS.toFixed(1)}), gx * one, gy * one).rgb;
    diffuseColor.rgb = mix(diffuseColor.rgb, cloth * (.94 + .08 * worn), edge);
    rough = mix(rough, .75, edge); h = mix(h, bibbed * .6, edge);
  }
  // Lamps and fires light people a little in the dark.
  totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .86, .66) * nightGlow * GLOW;
`;

export type Rest = Readonly<Record<string, THREE.Vector3>>;
/** Everything on a person. `people` holds their bones and colors, `size` is how large a meter is in the world. */
export function clothes(people: THREE.Texture, rest: Rest, { glow = 0, lens = 0.95, walking = false } = {}): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide });
  const uniforms = () => {
    const { labels, bibs, skis, boards } = prints();
    const suit = suitPrint();
    return {
      people: { value: people }, names: { value: labels }, numbers: { value: bibs }, skiTops: { value: skis }, boardTops: { value: boards }, suitPrint: { value: suit }, nightGlow,
      shoulder: { value: rest.shoulderL }, elbow: { value: rest.elbowL }, wrist: { value: rest.wristL }, knee: { value: rest.kneeL }, skull: { value: rest.skull },
    };
  };
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms());
    follow(shader, VARY, CHOOSE);
    shader.fragmentShader = `#define GLOW ${glow.toFixed(2)}\n#define LENS ${lens.toFixed(2)}\n${walking ? '#define WALKING\n' : ''}${VARY}${TOOLS}\n${shader.fragmentShader}`
      .replace('void main() {', 'void main() {\n  float rough, metal, h; vec3 facet;')
      .replace('#include <color_fragment>', `{ ${PAINT} }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(rough, 0.05, 1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal;')
      // One unit is 100 m, so heights shrink with the rest.
      .replace('#include <normal_fragment_maps>', 'normal = bumped(normal, -vViewPosition, h * 0.01, faceDirection);\nnormal = normalize(normal + facet);');
  };
  material.customProgramCacheKey = () => `people-${glow}-${lens}-${walking}`;
  return material;
}
/** Any other material on the same bodies: for ghosts and shadows. */
export function onBodies<T extends THREE.Material>(material: T, people: THREE.Texture): T {
  material.onBeforeCompile = shader => {
    shader.uniforms.people = { value: people };
    follow(shader);
  };
  material.customProgramCacheKey = () => 'bodies';
  return material;
}
