import * as THREE from 'three';
import { type Bodies, type BodyName, type Detail, CREW_WEAR, type Garment, NORDIC_WEAR, RACE_WEAR, SKI_WEAR, WINTER_WEAR } from './bodies';
import { ALL_BONES, writeBones } from './bones';
import { clothes, LOOK_AT, onBodies, STUFF, type Stuff, TEXELS } from './cloth';
import { gearFor, type Kit, NORDIC, SKI } from './gear';
import { HAIR, type Look, SKINS } from './looks';
import type { Joints } from './pose';

/** Which stuff each tag of a garment is. */
const MADE_OF: Record<Garment, Stuff[]> = {
  jacket: ['jacket'], trousers: ['trousers'], gloves: ['gloves'], face: ['skin', 'hair'], helmet: ['helmet'], goggles: ['frame', 'lens', 'strap'], collar: ['collar', 'tube'],
  coat: ['coat'], winterTrousers: ['trousers'], hat: ['hat', 'hat'], suitTop: ['suit'], suitLegs: ['suitLegs'],
};
/** What the same garments are for a racer. */
const RACED: Partial<Record<Garment, Stuff[]>> = { suitTop: ['raceTop'], suitLegs: ['raceLegs'], gloves: ['raceGloves'] };
/** A mesh of a whole person: garments and gear in one piece. */
export interface Dressed {
  position: Float32Array;
  normal: Float32Array;
  skinIndex: Uint8Array;
  skinWeight: Uint8Array;
  /** The color of every corner, as its root, and what it is made of. */
  paint: Uint8Array;
  index: Uint16Array | Uint32Array;
}
export function dress(bodies: Bodies, body: BodyName, kit: Kit, detail: Detail): Dressed {
  const winter = kit === 'winter';
  const fast = kit === 'nordic';
  const wear = (winter ? WINTER_WEAR : fast ? NORDIC_WEAR : kit === 'crew' ? CREW_WEAR : kit === 'race' ? RACE_WEAR : SKI_WEAR).map(garment => ({ garment, shape: bodies.shape(body, garment, detail) }));
  const gear = gearFor(kit, detail);
  const corners = [...wear, ...gear].reduce((sum, { shape }) => sum + shape.attributes.position.count, 0);
  const all: Dressed = { position: new Float32Array(corners * 3), normal: new Float32Array(corners * 3), skinIndex: new Uint8Array(corners * 4), skinWeight: new Uint8Array(corners * 4), paint: new Uint8Array(corners * 4), index: new Uint16Array() };
  const index: number[] = [];
  let at = 0;
  const put = (shape: THREE.BufferGeometry, without = -1) => {
    const { count } = shape.attributes.position;
    all.position.set(shape.attributes.position.array, at * 3);
    all.normal.set(shape.attributes.normal.array, at * 3);
    for (let i = 0; i < (shape.index?.count ?? count); i++) {
      const corner = shape.index ? shape.index.getX(i) : i;
      if (without < 0 || shape.attributes.tag.getX(corner) !== without) index.push(at + corner);
    }
    return count;
  };
  for (const { garment, shape } of wear) {
    // A racer's hat has no pompom.
    const count = put(shape, fast && garment === 'hat' ? 1 : -1);
    all.skinIndex.set(shape.attributes.skinIndex.array, at * 4);
    all.skinWeight.set(shape.attributes.skinWeight.array, at * 4);
    for (let i = 0; i < count; i++) {
      const tag = shape.attributes.tag.getX(i);
      const stuff = winter && garment === 'collar' && tag === 1 ? 'scarf' : ((kit === 'race' && RACED[garment]) || MADE_OF[garment])[tag];
      all.paint.set([255, 255, 255, STUFF[stuff]], (at + i) * 4);
    }
    at += count;
  }
  for (const { shape, bone } of gear) {
    const count = put(shape);
    const { color, stuff } = shape.attributes;
    for (let i = 0; i < count; i++) {
      all.skinIndex[(at + i) * 4] = ALL_BONES.indexOf(bone);
      all.skinWeight[(at + i) * 4] = 255;
      all.paint.set([...[color.getX(i), color.getY(i), color.getZ(i)].map(c => Math.round(Math.sqrt(c) * 255)), stuff.getX(i)], (at + i) * 4);
    }
    at += count;
    shape.dispose();
  }
  all.index = corners > 65535 ? new Uint32Array(index) : new Uint16Array(index);
  return all;
}
/** Shared by everybody who draws people, and kept on the graphics card. */
const wardrobe = new WeakMap<Bodies, Map<string, THREE.BufferGeometry>>();
function shapeOf(bodies: Bodies, body: BodyName, kit: Kit, detail: Detail): THREE.BufferGeometry {
  const known = wardrobe.get(bodies) ?? wardrobe.set(bodies, new Map()).get(bodies)!;
  const name = `${body} ${kit} ${detail}`;
  let shape = known.get(name);
  if (!shape) {
    const { position, normal, skinIndex, skinWeight, paint, index } = dress(bodies, body, kit, detail);
    shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.BufferAttribute(position, 3));
    shape.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    shape.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndex, 4));
    shape.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4, true));
    shape.setAttribute('paint', new THREE.BufferAttribute(paint, 4));
    shape.setIndex(new THREE.BufferAttribute(index, 1));
    known.set(name, shape);
  }
  return shape;
}

/** Meters from which people have less detail, and how much closer they have to come to get it back. */
const NEAR = { until: 50, again: 40, first: 45 };
const MIDDLE = { until: 180, again: 150, first: 170 };
/** What somebody that far away looks like, who looked like `before` a moment ago. */
export function detailAt(meters: number, before?: Detail): Detail {
  if (meters < (before === 'near' ? NEAR.until : before ? NEAR.again : NEAR.first)) return 'near';
  return meters < (before === 'map' ? MIDDLE.again : before ? MIDDLE.until : MIDDLE.first) ? 'middle' : 'map';
}

interface Entry {
  root: THREE.Matrix4;
  /** Null for a ski that lies around by itself. */
  joints: Joints | null;
  look: Look;
  /** Bones that are worked out already, instead of the joints. */
  bones?: Float32Array;
  /** In meters of their own size, because people on the map are drawn larger. */
  away: number;
}
interface Part {
  mesh: THREE.Mesh<THREE.InstancedBufferGeometry>;
  under: THREE.Mesh | null;
  person: THREE.InstancedBufferAttribute;
  count: number;
}

/** Draws many people with real bodies. Every frame: `begin`, `add` for each, `end`. */
export class Persons {
  readonly group = new THREE.Group();
  /** The ids of those in the picture. */
  readonly drawn: number[] = [];
  private readonly parts = new Map<string, Part>();
  private readonly materials = new Map<BodyName, THREE.Material>();
  private readonly deep: THREE.Material;
  private readonly shadow: THREE.Material;
  private readonly veil: THREE.MeshLambertMaterial | null = null;
  private readonly numbers: Float32Array;
  private readonly texture: THREE.DataTexture;
  private readonly eye = new THREE.Vector3();
  private readonly known = new Map<number, Detail>();
  private readonly glow: number;
  private entries: Entry[] = [];

  /** With a `tint` they are see-through, in one color. */
  constructor(
    private readonly bodies: Bodies,
    private readonly most: number,
    { tint, outfit = 'ski' }: { tint?: number; outfit?: 'ski' | 'winter' } = {},
  ) {
    this.winter = outfit === 'winter';
    this.glow = this.winter ? 0.42 : 0.12;
    this.numbers = new Float32Array(TEXELS * 4 * most);
    this.texture = new THREE.DataTexture(this.numbers, TEXELS, most, THREE.RGBAFormat, THREE.FloatType);
    if (tint !== undefined) this.veil = onBodies(new THREE.MeshLambertMaterial({ color: tint, emissive: tint, emissiveIntensity: 0.45, transparent: true, opacity: 0.5, side: THREE.DoubleSide }), this.texture);
    // Drawn together with the see-through things, after everything solid.
    this.deep = onBodies(new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, transparent: true }), this.texture);
    this.shadow = onBodies(new THREE.MeshDepthMaterial(), this.texture);
  }
  private readonly winter: boolean;

  get meshes(): THREE.Mesh[] {
    return [...this.parts.values()].map(({ mesh }) => mesh);
  }
  /** How well a ghost can be seen, 0 to 1. */
  set shown(part: number) {
    if (this.veil) this.veil.opacity = part;
  }

  /** `eye` is where they are looked at from, in the world. */
  begin(eye: THREE.Vector3): void {
    this.eye.copy(eye);
    this.entries = [];
  }
  /** `root` puts them into the world; it also turns meters into units. With `bones` the joints aren't needed. */
  add(root: THREE.Matrix4, joints: Joints | null, look: Look, bones?: Float32Array): void {
    const { elements: e } = root;
    this.entries.push({ root: root.clone(), joints, look, bones, away: look.you ? 0 : Math.hypot(e[12] - this.eye.x, e[13] - this.eye.y, e[14] - this.eye.z) / Math.hypot(e[0], e[1], e[2]) });
  }

  private part(body: BodyName, kit: Kit, detail: Detail): Part {
    const name = `${body} ${kit} ${detail}`;
    let part = this.parts.get(name);
    if (part) return part;
    const shape = shapeOf(this.bodies, body, kit, detail);
    const geometry = new THREE.InstancedBufferGeometry();
    for (const [k, attribute] of Object.entries(shape.attributes)) geometry.setAttribute(k, attribute);
    geometry.setIndex(shape.index);
    const person = new THREE.InstancedBufferAttribute(new Float32Array(this.most), 1);
    geometry.setAttribute('person', person);
    // Ghosts are drawn twice: first only how deep they are, so nobody looks into them.
    const under = this.veil ? new THREE.Mesh(geometry, this.deep) : null;
    const mesh = new THREE.Mesh(geometry, this.veil ?? this.material(body));
    for (const m of under ? [mesh, under] : [mesh]) {
      m.frustumCulled = false;
      m.raycast = () => {};
    }
    mesh.castShadow = mesh.receiveShadow = !this.veil;
    mesh.customDepthMaterial = this.shadow;
    if (under) [mesh.renderOrder, under.renderOrder] = [6, 5.5];
    this.group.add(mesh, ...(under ? [under] : []));
    this.parts.set(name, (part = { mesh, under, person, count: 0 }));
    return part;
  }
  private material(body: BodyName): THREE.Material {
    let material = this.materials.get(body);
    if (!material) this.materials.set(body, (material = clothes(this.texture, this.bodies.rest(body), { glow: this.glow, walking: this.winter })));
    return material;
  }

  end(): void {
    for (const part of this.parts.values()) part.count = 0;
    if (this.entries.length > this.most) {
      // Who was in the last picture stays a little longer, so nobody at the edge comes and goes.
      const far = ({ look, away }: Entry) => (this.known.has(look.id) ? away * 0.9 : away);
      this.entries.sort((a, b) => far(a) - far(b)).length = this.most;
    }
    this.drawn.length = 0;
    const before = new Map(this.known);
    this.known.clear();
    this.entries.forEach(({ root, joints, look, bones, away }, row) => {
      const detail = look.you ? (this.veil ? 'near' : 'you') : detailAt(away, before.get(look.id));
      if (joints || bones) this.drawn.push(look.id);
      if (!look.you) this.known.set(look.id, detail);
      this.write(row, root, joints, look, bones);
      const part = this.part(look.body, this.winter ? 'winter' : look.crew ? 'crew' : look.nordic ? 'nordic' : joints?.board ? 'board' : look.race ? 'race' : 'skis', detail);
      part.person.setX(part.count++, row);
    });
    for (const { mesh, under, person, count } of this.parts.values()) {
      mesh.geometry.instanceCount = count;
      mesh.visible = count > 0;
      if (under) under.visible = mesh.visible;
      if (!count) continue;
      person.clearUpdateRanges();
      person.addUpdateRange(0, count);
      person.needsUpdate = true;
    }
    if (this.entries.length) this.texture.needsUpdate = true;
    this.entries = [];
  }

  private write(row: number, root: THREE.Matrix4, joints: Joints | null, look: Look, bones?: Float32Array): void {
    const { numbers } = this;
    const start = row * TEXELS * 4;
    const long = look.nordic ? (look.long ?? NORDIC) / NORDIC : (look.long ?? 1.72) / SKI;
    const { elements: r } = root;
    if (bones) numbers.set(bones, start);
    else if (joints) writeBones(joints, this.bodies.rest(look.body), numbers, start, long);
    else {
      numbers.fill(0, start, start + LOOK_AT * 4);
      const o = start + ALL_BONES.indexOf('skiR') * 12;
      [numbers[o], numbers[o + 5], numbers[o + 10]] = [1, 1, long];
    }
    // From the person into the world.
    const s = look.size;
    for (let o = start; o < start + LOOK_AT * 4; o += 12) {
      for (let c = 0; c < 4; c++) {
        const x = numbers[o + c] * s;
        const y = numbers[o + 4 + c] * s;
        const z = numbers[o + 8 + c] * s;
        for (let k = 0; k < 3; k++) numbers[o + k * 4 + c] = r[k] * x + r[4 + k] * y + r[8 + k] * z + (c === 3 ? r[12 + k] : 0);
      }
    }
    const { jacket, second, trousers, helmet, boot, pole, style, maker, goggles, shell, ski, board, bib = -1 } = look;
    [[jacket, maker], [second, style], [trousers, goggles], [helmet, shell], [boot, ski], [pole, board], [SKINS[look.skin], bib], [HAIR[look.hair], look.gold ? -1 : Math.abs(look.id * 0.37) % 7]].forEach(([color, more], i) => {
      const { r: red, g, b } = color as THREE.Color;
      numbers.set([red, g, b, more as number], start + (LOOK_AT + i) * 4);
    });
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const { mesh } of this.parts.values()) {
      // Others still draw the same shapes.
      for (const name of ['position', 'normal', 'skinIndex', 'skinWeight', 'paint']) mesh.geometry.deleteAttribute(name);
      mesh.geometry.setIndex(null);
      mesh.geometry.dispose();
    }
    for (const material of [...this.materials.values(), this.deep, this.shadow, ...(this.veil ? [this.veil] : [])]) material.dispose();
    this.texture.dispose();
  }
}
