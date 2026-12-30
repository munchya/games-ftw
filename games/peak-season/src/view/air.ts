import * as THREE from 'three';

const NOISE = `
float speck(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float cloudy(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(speck(i), speck(i + vec2(1, 0)), f.x), mix(speck(i + vec2(0, 1)), speck(i + vec2(1, 1)), f.x), f.y); }`;

/** Puffs that always face the camera and have no edge. `radius` is how large one of them gets, in units. */
export function puffs(radius: number, color: number, opacity: number, count: number): THREE.InstancedMesh {
  const material = new THREE.MeshLambertMaterial({ color, transparent: true, opacity, depthWrite: false });
  material.onBeforeCompile = shader => {
    shader.vertexShader = `varying vec2 vPuff;\nvarying float vOwn;\n${shader.vertexShader}`
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
      .replace(
        '#include <project_vertex>',
        `vPuff = position.xy / ${radius.toFixed(4)};
        vOwn = float(gl_InstanceID) * 7.31;
        vec4 mvPosition = modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.0);
        mvPosition.xy += position.xy * length(instanceMatrix[0].xyz);
        gl_Position = projectionMatrix * mvPosition;`,
      )
      // All sides of smoke are equally bright.
      .replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);');
    shader.fragmentShader = `varying vec2 vPuff;\nvarying float vOwn;\n${NOISE}\n${shader.fragmentShader}`.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      float ragged = cloudy(vPuff * 2.2 + vOwn) * 0.65 + cloudy(vPuff * 5.0 - vOwn) * 0.35;
      diffuseColor.a *= smoothstep(1.0, 0.1, length(vPuff) + (ragged - 0.5) * 0.9);
      if (diffuseColor.a < 0.004) discard;`,
    );
  };
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(radius * 2, radius * 2), material, count);
  mesh.frustumCulled = false;
  return mesh;
}

/** A clock in seconds for everything that burns. */
export const burning = { value: 0 };
/** Three sheets across each other, `high` units tall. */
export function flameShape(high: number): THREE.BufferGeometry {
  const [position, uv, index]: number[][] = [[], [], []];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI;
    const [x, z] = [Math.cos(a) * high * 0.42, Math.sin(a) * high * 0.42];
    const k = i * 4;
    position.push(-x, 0, -z, x, 0, z, x, high, z, -x, high, -z);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    index.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}
/** Tongues of fire that rise and tear off. */
export const fire = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false });
fire.onBeforeCompile = shader => {
  shader.uniforms.burning = burning;
  shader.vertexShader = `varying vec2 vFlame;\nvarying float vOwn;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n vFlame = uv;\n vOwn = floor(float(gl_VertexID) / 4.0) * 3.7;');
  shader.fragmentShader = `uniform float burning;\nvarying vec2 vFlame;\nvarying float vOwn;\n${NOISE}\n${shader.fragmentShader}`.replace(
    '#include <color_fragment>',
    `#include <color_fragment>
    vec2 p = vec2(vFlame.x * 2.0 - 1.0, vFlame.y);
    float rise = burning * 1.7;
    p.x += (cloudy(vec2(p.x * 1.5 + vOwn, p.y * 2.6 - rise)) - 0.5) * p.y * 0.9;
    float tongues = cloudy(vec2(p.x * 4.0 + vOwn, p.y * 3.2 - rise * 1.6)) * 0.6 + cloudy(vec2(p.x * 9.0, p.y * 6.0 - rise * 2.6 + vOwn)) * 0.4;
    float body = 1.0 - abs(p.x) * (1.25 + p.y * 1.6) - p.y * 0.85;
    float hot = smoothstep(0.0, 0.75, body + (tongues - 0.5) * 0.95);
    diffuseColor.rgb = mix(vec3(0.75, 0.10, 0.01), mix(vec3(1.0, 0.42, 0.06), vec3(1.0, 0.86, 0.45), smoothstep(0.5, 1.0, hot)), smoothstep(0.1, 0.6, hot)) * 1.5;
    diffuseColor.a = hot * smoothstep(0.0, 0.06, vFlame.y);`,
  );
};
