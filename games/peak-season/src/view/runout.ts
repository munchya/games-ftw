import * as THREE from 'three';
import { RUNOUT } from '../data/race';
import { type Course, frame, type Runout, spotOn } from '../sim/race';
import { sidesAt } from '../sim/runout';
import type { Terrain } from '../sim/terrain';
import { fenceCloth } from './prints';
import { ABOVE, net } from './slopes';
import { bone, merged, painted, SCALE, soft, toy } from './world';

/** Meters: how high the nets are, and the cloth with names at their foot. */
const NET = 2.1;
const CLOTH = 0.85;
/** How much of a cushion stays when someone is as deep in it as possible. */
const FLAT = 0.35;
const BLUE = 0x1f4fae;
const RED = 0xc8202c;

interface Cushion {
  group: THREE.Group;
  aside: number;
  /** How far it is pressed in, in meters, and how fast that changes. */
  pressed: number;
  speed: number;
}

/** Nets, cloth with names and air cushions around the room behind a finish. */
export class RunoutView {
  readonly group = new THREE.Group();
  private readonly cushions: Cushion[] = [];
  private readonly own: { dispose(): void }[] = [];
  private readonly wide: number;

  constructor(
    private readonly terrain: Terrain,
    private readonly path: Course['path'],
    runout: Runout,
  ) {
    for (const side of [-1, 1] as const) this.fence(runout, side);
    const { left, right } = sidesAt(runout, runout.end);
    const count = Math.round((left + right) / 2.3);
    this.wide = (left + right) / count;
    this.wall(runout, left, count);
  }

  private point(at: number, aside: number, above: number): THREE.Vector3 {
    const { x, z } = spotOn(this.path, at, aside);
    return new THREE.Vector3(x, this.terrain.height(x, z) + ABOVE.close + above, z).multiplyScalar(SCALE);
  }

  private fence({ from, end, sides }: Runout, side: 1 | -1): void {
    const bands = { net: { position: [] as number[], uv: [] as number[] }, cloth: { position: [] as number[], uv: [] as number[] } };
    const spots: [at: number, aside: number][] = [];
    const step = 2;
    for (let at = from; at < end + RUNOUT.deep; at += step) spots.push([at, side]);
    spots.push([end + RUNOUT.deep, side]);
    const aside = (at: number) => side * sidesAt({ from, end, sides }, at)[side > 0 ? 'right' : 'left'];
    const add = (band: { position: number[]; uv: number[] }, a: number, b: number, low: number, high: number, inward: number, long: number) => {
      const [p, q, r, s] = [[a, low], [b, low], [a, high], [b, high]].map(([at, up]) => this.point(at, aside(at) - side * inward, up));
      for (const v of [p, q, r, r, q, s]) band.position.push(v.x, v.y, v.z);
      // Names can be read from the inside: there they run downhill on the left, and uphill on the right.
      const [u, w] = [a / long, b / long].map(v => -side * v);
      band.uv.push(u, 0, w, 0, u, 1, u, 1, w, 0, w, 1);
    };
    for (let i = 1; i < spots.length; i++) {
      const [a, b] = [spots[i - 1][0], spots[i][0]];
      add(bands.net, a, b, 0, NET, 0, 1.9);
      add(bands.cloth, a, b, 0.06, 0.06 + CLOTH, 0.06, CLOTH * (1024 / 192));
    }
    const poles = spots.filter((_, i) => i % 2 === 0).map(([at]) => {
      const foot = this.point(at, aside(at) + side * 0.05, 0);
      return bone([foot.x, foot.y - 0.5 * SCALE, foot.z], [foot.x, foot.y + (NET + 0.12) * SCALE, foot.z], 0.022 * SCALE, 0.022 * SCALE, 0xf2c200, 7);
    });
    const names = fenceCloth(['PEAK SEASON', 'ATOMIC', 'HEAD', 'SALOMON'], '#123274');
    names.wrapS = THREE.RepeatWrapping;
    const mesh = net();
    const cloths = {
      net: new THREE.MeshStandardMaterial({ map: mesh, alphaTest: 0.05, transparent: true, side: THREE.DoubleSide, roughness: 0.8, emissive: 0xff5a1e, emissiveIntensity: 0.18 }),
      cloth: new THREE.MeshStandardMaterial({ map: names, side: THREE.DoubleSide, roughness: 0.8 }),
    };
    this.own.push(names, mesh, cloths.net, cloths.cloth);
    for (const key of ['net', 'cloth'] as const) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(bands[key].position, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(bands[key].uv, 2));
      geometry.computeVertexNormals();
      const one = new THREE.Mesh(geometry, cloths[key]);
      one.castShadow = one.receiveShadow = true;
      this.group.add(one);
    }
    const all = new THREE.Mesh(merged(...poles), toy);
    all.castShadow = true;
    this.group.add(all);
  }

  /** One cushion next to the other across the slope, with a band of names over all of them. */
  private wall({ end }: Runout, left: number, count: number): void {
    const { deep, high } = RUNOUT;
    const { wide } = this;
    const names = fenceCloth(['PEAK SEASON', 'ROSSIGNOL', 'FISCHER'], '#0e2a66');
    names.wrapS = THREE.RepeatWrapping;
    const printed = new THREE.MeshStandardMaterial({ map: names, roughness: 0.6 });
    this.own.push(names, printed);
    const f = frame(this.path, end);
    const long = 0.62 * (1024 / 192);
    for (let i = 0; i < count; i++) {
      const aside = -left + (i + 0.5) * wide;
      const color = i % 2 ? RED : BLUE;
      // Two long tubes with air, one on the other, and a mat in front. The back of it is at 0.
      const body = new THREE.Mesh(merged(
        soft(wide * 0.99, high * 0.56, deep * 0.94, 0, high * 0.27, -deep * 0.5, color, 0.3), soft(wide * 0.99, high * 0.52, deep * 0.86, 0, high * 0.75, -deep * 0.47, color, 0.3),
        painted(new THREE.BoxGeometry(wide, high * 0.9, 0.08).translate(0, high * 0.47, -deep * 0.97), color),
      ), toy);
      const face = new THREE.PlaneGeometry(wide, 0.62).rotateY(Math.PI).translate(0, high * 0.58, -deep * 0.97 - 0.05);
      const uv = face.attributes.uv as THREE.BufferAttribute;
      // Seen from above the slope, the first one is on the left.
      for (let k = 0; k < uv.count; k++) uv.setX(k, ((i + uv.getX(k)) * wide) / long);
      const print = new THREE.Mesh(face, printed);
      for (const one of [body, print]) one.castShadow = one.receiveShadow = true;
      const group = new THREE.Group();
      group.add(body, print);
      group.position.copy(this.point(end + deep, aside, -0.12));
      group.rotation.y = Math.atan2(f.fx, f.fz);
      group.scale.setScalar(SCALE);
      this.cushions.push({ group, aside, pressed: 0, speed: 0 });
      this.group.add(group);
    }
  }

  /** `deep` is how far someone is in the cushions, and `aside` where. */
  update(seconds: number, deep: number, aside: number): void {
    const time = Math.min(seconds, 0.05);
    for (const c of this.cushions) {
      const push = deep * Math.max(0, 1 - (Math.abs(c.aside - aside) / (this.wide * 1.5)) ** 2);
      if (push === 0 && c.pressed === 0 && c.speed === 0) continue;
      // Air comes back with a swing.
      c.speed += (-c.pressed * 90 - c.speed * 7) * time;
      c.pressed += c.speed * time;
      if (c.pressed < push) [c.pressed, c.speed] = [push, Math.max(0, c.speed)];
      if (push === 0 && Math.abs(c.pressed) < 0.004 && Math.abs(c.speed) < 0.02) c.pressed = c.speed = 0;
      const part = Math.max(FLAT, 1 - c.pressed / RUNOUT.deep);
      c.group.scale.set(SCALE, SCALE * (1 + (1 - part) * 0.16), SCALE * part);
    }
  }

  end(): void {
    for (const thing of this.own) thing.dispose();
  }
}
