import * as THREE from 'three';
import info from './people.json';

export type BodyName = 'woman' | 'man';
/** The player, others next to them, others farther away, and everyone on the map. */
export type Detail = 'you' | 'near' | 'middle' | 'map';
export type Garment = 'jacket' | 'trousers' | 'gloves' | 'coat' | 'winterTrousers' | 'hat' | 'face' | 'helmet' | 'goggles' | 'collar' | 'suitTop' | 'suitLegs';
export const SKI_WEAR: readonly Garment[] = ['jacket', 'trousers', 'gloves', 'face', 'helmet', 'goggles', 'collar'];
export const WINTER_WEAR: readonly Garment[] = ['coat', 'winterTrousers', 'gloves', 'face', 'hat', 'collar'];
/** For cross-country skiing: a thin suit, and a hat instead of a helmet. */
export const NORDIC_WEAR: readonly Garment[] = ['suitTop', 'suitLegs', 'gloves', 'face', 'hat'];
/** For the player in a race: the same suit with a helmet. */
export const RACE_WEAR: readonly Garment[] = ['suitTop', 'suitLegs', 'gloves', 'face', 'helmet', 'goggles'];
/** What every corner of a body hangs on. */
/** A ski jacket with a hat, for whoever works on the snow without skis. */
export const CREW_WEAR: readonly Garment[] = ['jacket', 'trousers', 'gloves', 'face', 'hat', 'collar'];
export const BONES: readonly string[] = info.bones;

type Rest = Readonly<Record<string, THREE.Vector3>>;
export interface Bodies {
  /** In meters, upright, with the middle of the hips at 0. The attribute `tag` tells parts of a garment apart, such as the lens and the strap of goggles. */
  shape(body: BodyName, garment: Garment, detail: Detail): THREE.BufferGeometry;
  /** Where the joints are while they stand upright. */
  rest(body: BodyName): Rest;
}

export function readBodies(buffer: ArrayBuffer): Bodies {
  const rests = Object.fromEntries(Object.entries(info.bodies).map(([name, { rest }]) => [name, Object.fromEntries(Object.entries(rest).map(([k, p]) => [k, new THREE.Vector3(...(p as [number, number, number]))]))])) as Record<BodyName, Rest>;
  const known = new Map<string, THREE.BufferGeometry>();
  return {
    rest: body => rests[body],
    shape(body, garment, detail) {
      const name = `${body} ${garment} ${detail}`;
      const made = known.get(name);
      if (made) return made;
      const part = info.bodies[body].parts[garment][detail];
      const { count, low, size } = part;
      const packed = new Uint16Array(buffer, part.position, count * 3);
      const bent = new Int8Array(buffer, part.normal, count * 4);
      const [position, normal, tag] = [new Float32Array(count * 3), new Float32Array(count * 3), new Float32Array(count)];
      for (let i = 0; i < count; i++) {
        for (let k = 0; k < 3; k++) {
          position[i * 3 + k] = low[k] + (packed[i * 3 + k] / 65535) * size[k];
          normal[i * 3 + k] = bent[i * 4 + k] / 127;
        }
        tag[i] = bent[i * 4 + 3];
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
      geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
      geometry.setAttribute('tag', new THREE.BufferAttribute(tag, 1));
      geometry.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(buffer, part.bones, count * 4), 4));
      geometry.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(buffer, part.weights, count * 4), 4, true));
      geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(buffer, part.index, part.indices), 1));
      known.set(name, geometry);
      return geometry;
    },
  };
}

let loading: Promise<Bodies> | null = null;
let loaded: Bodies | null = null;
/** Downloads everyone once. After a failure it can be asked again. */
export function loadBodies(): Promise<Bodies> {
  loading ??= (async () => {
    const response = await fetch(new URL('./people.bin', import.meta.url));
    if (!response.ok || !response.body) throw new Error(`People could not be loaded: ${response.status}`);
    const buffer = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    return (loaded = readBodies(buffer));
  })().catch(error => {
    loading = null;
    throw error;
  });
  return loading;
}
/** Everyone, once they are there. The game waits for them before it shows anything. */
export function bodies(): Bodies {
  if (!loaded) throw new Error('People are not loaded yet');
  return loaded;
}
