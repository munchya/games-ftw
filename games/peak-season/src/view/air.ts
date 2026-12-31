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
  // Each has its number, so none may be left out.
  mesh.userData.whole = true;
  return mesh;
}
