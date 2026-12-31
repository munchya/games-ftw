import * as THREE from 'three';
import { grained, near } from './grain';
import { branches, fir, LEAF, type Tree } from './trees';

/** What the picture of one tree shows, in units: from its middle to both sides, and from below its foot to above its top. */
const HALF = 0.18;
const [LOW, HIGH] = [-0.09, 0.51];
/** The part of it that is used. In small copies of the picture the trees next to it reach into the rest. */
const USED = { half: 0.146, low: -0.03, high: 0.456 };
/** Pixels of one picture. */
const [WIDE, TALL] = [288, 480];
/** One column for each kind, and one row for each of its shapes. */
const KINDS: readonly Tree[] = ['spruce', 'pine', 'larch', 'birch'];
const SHAPES = 3;
/** How much brighter needles can be than their usual color. */
const BRIGHTEST = 2.6;
const GREEN: Record<Tree, THREE.Color> = Object.fromEntries(KINDS.map(kind => [kind, new THREE.Color(LEAF[kind][1])])) as Record<Tree, THREE.Color>;

/** What the simple light of the pictures makes of those colors, so that they look like the trees nearby: needles darker and bluer, bare twigs hardly. */
const DYE: Record<Tree, [number, number, number]> = { spruce: [0.46, 0.54, 0.68], pine: [0.42, 0.5, 0.64], larch: [0.6, 0.6, 0.62], birch: [0.88, 0.86, 0.84] };

const target = new THREE.WebGLRenderTarget(WIDE * KINDS.length, TALL * SHAPES, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 2, samples: 4 });
let taken = false;

/** Takes a picture of every tree from the side: red is how light it is, green where snow lies, blue how much is wood. */
export function takePortraits(renderer: THREE.WebGLRenderer): void {
  if (taken) return;
  taken = true;
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexColors: true,
    uniforms: { map: { value: branches }, green: { value: 1 } },
    vertexShader: 'varying vec2 vAt; varying float vLight; varying float vUp; uniform float green; void main() { vAt = uv; vUp = normal.y; vLight = dot(color, vec3(0.3, 0.6, 0.1)) / green; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    // The same as in foliage().
    fragmentShader: `varying vec2 vAt; varying float vLight; varying float vUp; uniform sampler2D map;
      void main() {
        vec4 leaf = texture2D(map, vAt);
        leaf.rgb /= max(leaf.a, 0.02);
        if (vAt.x + vAt.y < 0.0001) { gl_FragColor = vec4(min(1.0, vLight / ${BRIGHTEST.toFixed(1)}), 0.0, 1.0, 1.0); return; }
        if (leaf.a < 0.3) discard;
        gl_FragColor = vec4(min(1.0, vLight * (0.16 + leaf.r * 2.4) / ${BRIGHTEST.toFixed(1)}), smoothstep(0.15, 0.65, leaf.g) * smoothstep(0.0, 0.5, vUp), leaf.b * 0.75, 1.0);
      }`,
  });
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-HALF, HALF * (KINDS.length * 2 - 1), LOW + (HIGH - LOW) * SHAPES, LOW, 0.1, 3);
  camera.position.z = 1;
  const before = { target: renderer.getRenderTarget(), color: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha(), clear: renderer.autoClear, shadows: renderer.shadowMap.enabled };
  renderer.setClearColor(0, 0);
  renderer.shadowMap.enabled = false;
  renderer.autoClear = false;
  target.scissorTest = false;
  target.viewport.set(0, 0, target.width, target.height);
  renderer.setRenderTarget(target);
  renderer.clear();
  // All at once, as the smaller copies of the picture are made after every drawing.
  const shapes: THREE.BufferGeometry[] = [];
  KINDS.forEach((kind, column) => {
    for (let row = 0; row < SHAPES; row++) {
      const shape = fir(kind, 'near', row);
      shapes.push(shape);
      const own = material.clone();
      own.uniforms = { map: { value: branches }, green: { value: GREEN[kind].r * 0.3 + GREEN[kind].g * 0.6 + GREEN[kind].b * 0.1 } };
      const one = new THREE.Mesh(shape, own);
      one.frustumCulled = false;
      one.position.set(column * HALF * 2, row * (HIGH - LOW), 0);
      scene.add(one);
    }
  });
  renderer.render(scene, camera);
  renderer.setRenderTarget(before.target);
  renderer.setClearColor(before.color, before.alpha);
  renderer.shadowMap.enabled = before.shadows;
  renderer.autoClear = before.clear;
  for (const shape of shapes) shape.dispose();
  scene.traverse(o => o instanceof THREE.Mesh && (o.material as THREE.Material).dispose());
  material.dispose();
}
/** The graphics card has lost everything. */
export const losePortraits = (): void => void (taken = false);

export interface Stand {
  x: number;
  z: number;
  size: number;
}
/** Pictures of trees on two triangles each, which always turn to the camera. `position` is the foot of each tree, `corner` which corner of its picture it is. */
export function portraits(kind: Tree, trees: readonly Stand[], firstShape = 0): THREE.BufferGeometry {
  const [foot, corner, uv, color, normal, index]: number[][] = [[], [], [], [], [], []];
  const column = KINDS.indexOf(kind);
  trees.forEach(({ x, z, size }, i) => {
    const row = (firstShape + i) % SHAPES;
    // Every other one is seen in a mirror.
    const flip = Math.floor(i / SHAPES) % 2 ? -1 : 1;
    for (const [side, up] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
      foot.push(x, 0, z);
      const y = up ? USED.high : USED.low;
      corner.push(side * USED.half * size, y * size);
      uv.push((column + 0.5 + (side * flip * USED.half) / HALF / 2) / KINDS.length, (row + (y - LOW) / (HIGH - LOW)) / SHAPES);
      color.push(GREEN[kind].r * DYE[kind][0], GREEN[kind].g * DYE[kind][1], GREEN[kind].b * DYE[kind][2]);
      normal.push(0, 1, 0);
    }
    const n = i * 4;
    index.push(n, n + 1, n + 2, n, n + 2, n + 3);
  });
  const geometry = new THREE.BufferGeometry();
  for (const [name, values, size] of [['position', foot, 3], ['normal', normal, 3], ['color', color, 3], ['uv', uv, 2], ['corner', corner, 2]] as const) geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, size));
  geometry.setIndex(index);
  // Around the whole trees, not only around their feet.
  const reach = Math.max(...trees.map(({ x, z, size }) => Math.hypot(x, z) + HALF * size));
  const tall = Math.max(...trees.map(t => t.size)) * HIGH;
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, tall / 2, 0), Math.hypot(reach, tall / 2));
  return geometry;
}

/** `from` and `to` are units around the camera: closer than that, the trees are planted in another way. Without them all of them are there. */
export function portraitMaterial(from = -2, to = -1): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, map: target.texture, alphaTest: 0.4 });
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { near, apart: { value: new THREE.Vector2(from, to) } });
    shader.vertexShader = `uniform vec4 near;\nuniform vec2 apart;\nattribute vec2 corner;\n${shader.vertexShader}`
      .replace(
        '#include <beginnormal_vertex>',
        `mat4 here = modelMatrix * instanceMatrix;
        vec3 stands = (here * vec4(position, 1.0)).xyz;
        vec2 toEye = normalize(cameraPosition.xz - stands.xz);
        vec3 across = vec3(toEye.y, 0.0, -toEye.x);
        float own = length(vec3(here[1])) * smoothstep(apart.x, apart.y, distance(instanceMatrix[3].xz, near.xz));
        // Lit like a round tree: its left side looks to the left.
        vec3 objectNormal = normalize(across * sign(corner.x) * 0.9 + vec3(toEye.x, 0.0, toEye.y) * 0.6 + vec3(0.0, 0.55, 0.0));`,
      )
      .replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal = (viewMatrix * vec4(objectNormal, 0.0)).xyz;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = stands + (across * corner.x + vec3(0.0, corner.y, 0.0)) * own;')
      .replace('#include <project_vertex>', 'vec4 mvPosition = viewMatrix * vec4(transformed, 1.0);\ngl_Position = projectionMatrix * mvPosition;');
    shader.fragmentShader = `float laden = 0.0;\nfloat lump = 1.0;\n${shader.fragmentShader}`
      .replace(
        '#include <map_fragment>',
        `vec4 leaf = texture2D(map, vMapUv);
        leaf.rgb /= max(leaf.a, 0.02);
        float level = 0.5 * log2(max(dot(dFdx(vMapUv * TEXELS), dFdx(vMapUv * TEXELS)), dot(dFdy(vMapUv * TEXELS), dFdy(vMapUv * TEXELS))) + 1e-6);
        diffuseColor.a = leaf.a * (1.0 + max(level, 0.0) * 0.12);`.replaceAll('TEXELS', `vec2(${target.width.toFixed(1)}, ${target.height.toFixed(1)})`),
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.13, 0.085), leaf.b) * leaf.r * ${BRIGHTEST.toFixed(1)};
        laden = leaf.g * 0.3;`,
      )
      // Light from the sky, which this simple material would leave out. It has the color of the haze, at any time of the day.
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * fogColor * 0.42;');
  };
  return grained(material, { name: 'portrait', look: 'thing', still: true, amount: 0.5, caps: 'tree' });
}
