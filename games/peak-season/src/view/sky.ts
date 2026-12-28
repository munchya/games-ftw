import * as THREE from 'three';
import { WEEK } from '../data/money';
import { NIGHT } from '../data/weather';

export const smooth = (from: number, to: number, v: number): number => {
  const f = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return f * f * (3 - 2 * f);
};

/** How much of the day between two nights is over, 0 to 1. The second half of a night still belongs to the evening before. */
export function dayPart({ weeks, elapsed }: { weeks: number; elapsed: number }, hour: number | null): number {
  if (hour !== null) return hour < NIGHT.seconds / 2 ? 1 : 0;
  return ((weeks % NIGHT.every) * WEEK + elapsed) / (NIGHT.every * WEEK);
}

export interface Daylight {
  /** Unit vector toward the sun. */
  sun: THREE.Vector3;
  /** From 0 to 1: how pink the morning is, and how golden the evening. */
  dawn: number;
  dusk: number;
}

/** The sun comes up in the east, stands in the south at noon and goes down in the west. */
export function daylight(part: number): Daylight {
  const around = ((72 - 150 * part) * Math.PI) / 180;
  const up = ((12 + 37 * Math.sin(Math.PI * part) ** 0.75) * Math.PI) / 180;
  return {
    sun: new THREE.Vector3(Math.sin(around) * Math.cos(up), Math.sin(up), Math.cos(around) * Math.cos(up)),
    dawn: 1 - smooth(0.02, 0.17, part),
    dusk: smooth(0.62, 0.86, part),
  };
}

/** Fog lying in the valley: its top in units, how thick it is from 0 to 1, and a clock that lets it drift. */
export const mist = { x: 0, y: 0, z: 0 };

// Every material with fog also gets the fog in the valley. three.js copies plain objects by reference, so all share `mist`.
for (const shader of Object.values(THREE.ShaderLib) as { uniforms: Record<string, unknown> }[]) if (shader.uniforms.fogColor) shader.uniforms.mist = { value: mist };
THREE.ShaderChunk.fog_pars_vertex = THREE.ShaderChunk.fog_pars_vertex.replace('varying float vFogDepth;', 'varying float vFogDepth;\n varying vec3 vMist;');
THREE.ShaderChunk.fog_vertex = THREE.ShaderChunk.fog_vertex.replace(
  'vFogDepth = - mvPosition.z;',
  `vFogDepth = - mvPosition.z;
  // Back from the camera to the place in the world.
  vec3 fromCamera = mvPosition.xyz - viewMatrix[3].xyz;
  vMist = vec3(dot(viewMatrix[0].xyz, fromCamera), dot(viewMatrix[1].xyz, fromCamera), dot(viewMatrix[2].xyz, fromCamera));`,
);
THREE.ShaderChunk.fog_pars_fragment = THREE.ShaderChunk.fog_pars_fragment.replace('varying float vFogDepth;', 'varying float vFogDepth;\n varying vec3 vMist;\n uniform vec3 mist;');
THREE.ShaderChunk.fog_fragment = THREE.ShaderChunk.fog_fragment.replace(
  'gl_FragColor.rgb = mix(',
  `if (mist.y > 0.01) {
    float waves = sin(vMist.x * 0.55 + mist.z) + sin(vMist.z * 0.43 - mist.z * 0.7) + sin((vMist.x + vMist.z) * 0.23 + mist.z * 0.4);
    // Clear close to the camera, so nobody has to play in it.
    float lying = smoothstep(0.0, 1.7, mist.x + waves * 0.22 - vMist.y) * smoothstep(5.0, 26.0, vFogDepth) * mist.y;
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * 0.5 + 0.5 * max(fogColor.r, max(fogColor.g, fogColor.b)), lying);
  }
  gl_FragColor.rgb = mix(`,
);
