import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hdr } from '../bake';
import { calm, dressed, film, gingham, ramp, sheet, turf, wicker } from '../textures';
import { glowLamp, group, mainLamp, many, matte, mesh, type Place, spread, turned } from './common';

/** The cloth ends half a tile past whole tiles, so its checks line up with them. */
const CLOTH = { left: -2.5, right: 23.5, back: -2.5, front: 13.5 };

/** A checked cloth, one check to a tile. */
function cloth(): THREE.Object3D[] {
  const width = CLOTH.right - CLOTH.left;
  const depth = CLOTH.front - CLOTH.back;
  const x = (CLOTH.left + CLOTH.right) / 2;
  const z = (CLOTH.back + CLOTH.front) / 2;
  const top = new THREE.Mesh(new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2), dressed(calm(gingham(768, 0xf1e6d2, 0xb5443c), 0.6, 0.9), [width / 2, depth / 2], 1.1));
  top.position.set(x, 0, z);
  top.receiveShadow = true;
  const hem = mesh(new THREE.BoxGeometry(width + 0.3, 0.1, depth + 0.3), matte(0xf3e9d8, 0.95), x, -0.06, z);
  // Folds from being packed away, soft creases, spills, and light falling through leaves.
  const lived = film(1040, 640, (u, v, broad, fine, grit) => {
    const fold = Math.min(...[1 / 3, 2 / 3].map(at => Math.abs(u - at + (fine - 0.5) * 0.003)), Math.abs(v - 0.5 + (fine - 0.5) * 0.004) * 0.62);
    if (fold < 0.0018) return { color: 0xfffaf0, alpha: 0.3 };
    if (fold < 0.007) return { color: 0x2a0f18, alpha: 0.26 * (1 - fold / 0.007) };
    const leaf = ramp(broad * 0.62 + fine * 0.38, 0.5, 0.57);
    return leaf > 0.5 ? { color: 0xffd58a, alpha: (leaf - 0.5) * 0.3 + (grit - 0.5) * 0.05 } : { color: 0x2b1630, alpha: (0.5 - leaf) * 0.62 + (grit - 0.5) * 0.06 };
  });
  const tassels = [CLOTH.left - 0.3, CLOTH.right + 0.3].map(side => many(new THREE.CylinderGeometry(0.03, 0.07, 0.5, 5).rotateZ(Math.PI / 2), matte(0xf3e9d8, 1), Array.from({ length: 46 }, (_, i) => ({ at: [side, -0.03, CLOTH.back + 0.2 + i * 0.347], turn: (spread(i) - 0.5) * 0.7 }))));
  return [top, hem, sheet(lived, width, depth, x, z), ...tassels];
}

function meadow(): THREE.Object3D[] {
  const ground = mesh(new THREE.PlaneGeometry(112, 84).rotateX(-Math.PI / 2), dressed(calm(turf(768), 0.7, 0.92), [14, 10.5], 2), 10, -0.14, 5);
  ground.castShadow = false;
  const uneven = film(512, 384, (_u, _v, broad, fine, grit) => (broad > 0.52 ? { color: 0xe0c050, alpha: ramp(broad, 0.52, 0.72) * 0.3 * fine } : { color: 0x12240e, alpha: ramp(1 - broad, 0.48, 0.7) * (0.35 + grit * 0.2) }));
  const outside = (x: number, z: number) => x < CLOTH.left - 0.5 || x > CLOTH.right + 0.5 || z < CLOTH.back - 0.35 || z > CLOTH.front + 0.35;
  const spots = (count: number, salt: number) =>
    Array.from({ length: count }, (_, i) => ({ x: -13 + spread(i, salt) * 46, z: -13 + spread(i, salt + 1) * 31, i })).filter(({ x, z }) => outside(x, z));
  // Five leaning blades to a tuft.
  const tuft = mergeGeometries(Array.from({ length: 5 }, (_, i) => new THREE.ConeGeometry(0.035, 0.5 + (i % 3) * 0.14, 3).translate(0, 0.28, 0).rotateX(0.2 + (i % 2) * 0.28).rotateY(i * 1.26)));
  const greens = [0x5f8f34, 0x46702a, 0x86a23e, 0x9caf4c, 0x557f38];
  const grass = many(tuft, matte(0xffffff, 1), spots(6500, 1).map(({ x, z, i }) => ({ at: [x, -0.14, z], size: 0.6 + spread(i, 5) * 0.9, turn: i, color: greens[i % 5] })));
  const clover = many(new THREE.CircleGeometry(0.13, 7).rotateX(-Math.PI / 2), matte(0xffffff, 1), spots(1500, 13).map(({ x, z, i }) => ({ at: [x, -0.05 + spread(i, 2) * 0.08, z], size: 0.6 + spread(i, 4) * 0.8, color: i % 4 ? 0x3f7a34 : 0x6b9c46 })));
  const petals = [0xffffff, 0xffc93d, 0xf08bb0, 0xb99af0];
  const bloom = mergeGeometries(Array.from({ length: 6 }, (_, i) => new THREE.SphereGeometry(0.085, 6, 4).scale(1.5, 0.35, 0.8).translate(0.13, 0.48, 0).rotateY((i / 6) * Math.PI * 2)));
  const flowered = spots(300, 9);
  const flowers = many(bloom, matte(0xffffff, 0.8), flowered.map(({ x, z, i }) => ({ at: [x, -0.14, z], size: 0.8 + spread(i, 3) * 0.6, color: petals[i % 4] })));
  const hearts = many(new THREE.SphereGeometry(0.07, 8, 6).translate(0, 0.49, 0), matte(0xf2a81d, 0.9), flowered.map(({ x, z, i }) => ({ at: [x, -0.14, z], size: 0.8 + spread(i, 3) * 0.6 })));
  return [ground, sheet(uneven, 64, 46, 10, 3, -0.13), grass, clover, flowers, hearts];
}

function tree(x: number, z: number, size: number, tone: number): THREE.Group {
  const group = new THREE.Group();
  group.add(mesh(new THREE.CylinderGeometry(0.35, 0.55, 4, 10), matte(0x4d3222, 1), 0, 2, 0));
  const leaves = matte(tone, 1);
  for (const [lx, ly, lz, r] of [[0, 5.2, 0, 2.1], [1.4, 4.4, 0.4, 1.5], [-1.5, 4.5, 0.2, 1.6], [0.3, 6.5, -0.2, 1.4]]) {
    group.add(mesh(new THREE.IcosahedronGeometry(r, 1), leaves, lx, ly, lz));
  }
  group.position.set(x, -0.1, z);
  group.scale.setScalar(size);
  return group;
}

/** Evening sky, hills and the low sun. */
function horizon(): THREE.Object3D[] {
  const sky = new THREE.PlaneGeometry(150, 40, 1, 12);
  const at = sky.getAttribute('position');
  const colors = new Float32Array(at.count * 3);
  const low = new THREE.Color(0xffa45c);
  const high = new THREE.Color(0x4a4f8f);
  for (let i = 0; i < at.count; i++) low.clone().lerp(high, Math.min(1, Math.max(0, (at.getY(i) + 12) / 26))).toArray(colors, i * 3);
  sky.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const air = new THREE.Mesh(sky, new THREE.MeshBasicMaterial({ vertexColors: true }));
  air.position.set(10, 8, -36);
  const sun = new THREE.Mesh(new THREE.CircleGeometry(2.6, 40), new THREE.MeshBasicMaterial({ color: hdr(0xffd9a0, 2) }));
  sun.position.set(19, 4, -35);
  const hills = [[-8, 0x4b5a3a], [14, 0x55633c], [34, 0x455437]].map(([x, tone]) => {
    const hill = mesh(new THREE.SphereGeometry(16, 32, 16), matte(tone, 1), x, -10.5, -28);
    hill.castShadow = false;
    return hill;
  });
  return [air, sun, ...hills, tree(-3, -9, 1, 0x4f7a35), tree(4.5, -11, 1.15, 0x5c8238), tree(17, -10.5, 1.05, 0x4a7033), tree(26, -8.5, 1.2, 0x5f8a3c)];
}

/** Small lights strung between the trees. */
function fairyLights(): THREE.Object3D[] {
  const bulbs: { at: [number, number, number]; color: number }[] = [];
  const cords: THREE.Object3D[] = [];
  const posts = [-3, 5, 13, 20, 26];
  for (let i = 1; i < posts.length; i++) {
    const points = Array.from({ length: 13 }, (_, k) => {
      const t = k / 12;
      return new THREE.Vector3(posts[i - 1] + (posts[i] - posts[i - 1]) * t, 4.7 - Math.sin(t * Math.PI) * 1.1, -6.4);
    });
    cords.push(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 24, 0.025, 5), matte(0x2b2a26)));
    points.slice(1, -1).forEach((p, k) => bulbs.push({ at: [p.x, p.y - 0.12, p.z], color: [0xffd27a, 0xff9a6b, 0xfff0c0][k % 3] }));
  }
  return [...cords, many(new THREE.SphereGeometry(0.11, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.4, 2.4) }), bulbs)];
}

/** The hamper, open, with a cloth, bread and a bottle in it. */
function basket(x: number, z: number): THREE.Group {
  const cane = dressed(wicker(), [3, 1.4], 3);
  const lidCane = dressed(wicker(), [3, 1.6], 3);
  const rim = matte(0x8a5a2c, 0.9);
  const lid = mesh(new THREE.BoxGeometry(3.7, 0.16, 1.9), lidCane, 0, 2.35, -1.45);
  lid.rotation.x = 1.15;
  const loaf = mesh(new THREE.CapsuleGeometry(0.24, 2, 6, 14), matte(0xd08c42, 0.9), 0.7, 1.95, 0.1);
  loaf.rotation.set(0.15, 0.3, 1.05);
  const bottle = turned([[0, 0], [0.3, 0], [0.3, 1.2], [0.11, 1.65], [0.11, 2.1], [0, 2.1]], new THREE.MeshPhysicalMaterial({ color: 0x2f5c34, roughness: 0.12, clearcoat: 1 }), 0, 0);
  bottle.position.set(-1.1, 0.7, 0);
  bottle.rotation.z = 0.28;
  const linen = matte(0xf3ead9, 1);
  return group(
    x, z, -0.12,
    mesh(new THREE.BoxGeometry(3.6, 1.5, 1.9), cane, 0, 0.78, 0), mesh(new THREE.BoxGeometry(3.8, 0.18, 2.1), rim, 0, 1.5, 0), mesh(new THREE.BoxGeometry(3.8, 0.18, 2.1), rim, 0, 0.1, 0),
    mesh(new THREE.BoxGeometry(3.3, 0.2, 1.6), linen, 0, 1.55, 0), mesh(new THREE.BoxGeometry(1.1, 0.8, 0.06), linen, 0.7, 1.2, 1.07), lid, loaf, bottle,
    ...[-1.2, 1.2].map(dx => mesh(new THREE.BoxGeometry(0.22, 0.6, 0.1), matte(0x6b3b1c, 0.6), dx, 1.2, 1.03)),
  );
}

/** Wedges of watermelon on a plate. */
function melon(x: number, z: number): THREE.Group {
  const wedge = (px: number, pz: number, turn: number) => {
    const slab = (r: number, thick: number, tone: number) => mesh(new THREE.CylinderGeometry(r, r, thick, 28, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2), matte(tone, 0.6), 0, 0, 0);
    const seeds = many(new THREE.SphereGeometry(0.045, 8, 6).scale(0.7, 1.2, 0.5), matte(0x1c1210, 0.4), Array.from({ length: 9 }, (_, i) => {
      const a = 0.35 + (i % 5) * 0.6;
      const r = i < 5 ? 0.62 : 0.36;
      return { at: [Math.cos(a) * r, Math.sin(a) * r, 0.16] };
    }));
    const one = group(px, pz, turn, slab(1.02, 0.26, 0x2f7a35), slab(0.93, 0.28, 0xe9f2cf), slab(0.85, 0.3, 0xe8434a), seeds);
    one.position.y = 0.14;
    one.rotation.x = -0.5;
    return one;
  };
  return group(x, z, 0, mesh(new THREE.CylinderGeometry(1.7, 1.25, 0.13, 40), matte(0xf6f1e6, 0.35), 0, 0.065, 0), wedge(-0.2, 0.45, 0.25), wedge(0.25, -0.35, -0.2));
}

/** Somebody's straw hat with a red band. */
function hat(x: number, z: number): THREE.Group {
  const straw = dressed(wicker(256, 0xe2bd72), [7, 3], 2);
  return group(x, z, 0.4, turned([[0, 0.05], [1.65, 0.02], [1.7, 0.1], [0.95, 0.16], [0.9, 0.75], [0.6, 0.95], [0, 1]], straw, 0, 0), mesh(new THREE.CylinderGeometry(0.94, 0.97, 0.26, 32, 1, true), matte(0xc23a3a, 0.8), 0, 0.33, 0));
}

function cupcake(x: number, z: number, icing: number): THREE.Group {
  const swirl = [0.42, 0.32, 0.2].map((r, i) => mesh(new THREE.TorusGeometry(r * 0.62, r * 0.45, 10, 22).rotateX(Math.PI / 2), matte(icing, 0.6), 0, 0.62 + i * 0.17, 0));
  return group(x, z, 0, mesh(new THREE.CylinderGeometry(0.45, 0.32, 0.5, 18), matte(0xd9a05c, 0.95), 0, 0.25, 0), ...swirl, mesh(new THREE.SphereGeometry(0.11, 12, 10), matte(0xd8122f, 0.25), 0, 1.13, 0));
}

function pitcher(x: number, z: number): THREE.Group {
  const group = new THREE.Group();
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xe8f6ff, roughness: 0.05, transparent: true, opacity: 0.32, depthWrite: false });
  group.add(turned([[0, 0.05], [0.6, 0.05], [0.68, 0.7], [0.56, 1.35]], new THREE.MeshStandardMaterial({ color: 0xffd84a, roughness: 0.2, emissive: 0x7a5200, emissiveIntensity: 0.35 }), 0, 0));
  group.add(mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.03, 28), matte(0xffe47a, 0.2), 0, 1.35, 0));
  group.add(turned([[0, 0], [0.68, 0], [0.76, 0.7], [0.6, 1.5], [0.7, 1.85]], glass, 0, 0));
  group.add(mesh(new THREE.TorusGeometry(0.42, 0.07, 10, 24), glass, 0.86, 1, 0));
  const slice = mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.06, 20), matte(0xfff2a0, 0.4), -0.15, 1.42, 0.1);
  slice.rotation.set(0.9, 0, 0.3);
  group.add(slice);
  group.position.set(x, 0, z);
  return group;
}

function apple(x: number, z: number, color: number): THREE.Group {
  const group = new THREE.Group();
  const body = mesh(new THREE.SphereGeometry(0.45, 22, 16), matte(color, 0.3), 0, 0.42, 0);
  body.scale.y = 0.9;
  group.add(body, mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.25, 6), matte(0x4d3222), 0, 0.92, 0));
  group.position.set(x, 0, z);
  return group;
}

function sandwiches(x: number, z: number): THREE.Group {
  const group = new THREE.Group();
  group.add(mesh(new THREE.CylinderGeometry(1.35, 1, 0.12, 36), matte(0xf4efe6, 0.3), 0, 0.06, 0));
  const wedge = (y: number, height: number, tone: number, grow = 1) => {
    const shape = new THREE.Shape([new THREE.Vector2(-0.6, -0.4), new THREE.Vector2(0.6, -0.4), new THREE.Vector2(0, 0.55)].map(p => p.multiplyScalar(grow)));
    return mesh(new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false }).rotateX(-Math.PI / 2), matte(tone, 0.85), 0, y, 0);
  };
  for (const [px, pz, turn] of [[-0.45, 0.15, 0.3], [0.5, -0.1, 2.4]]) {
    const one = new THREE.Group().add(wedge(0, 0.16, 0xe2b878), wedge(0.16, 0.06, 0x79b04a, 1.08), wedge(0.22, 0.07, 0xe5533f, 1.02), wedge(0.29, 0.05, 0xffd35c, 1.06), wedge(0.34, 0.16, 0xe2b878));
    one.position.set(px, 0.12, pz);
    one.rotation.y = turn;
    group.add(one);
  }
  group.position.set(x, 0, z);
  return group;
}

export const picnic: Place = {
  background: 0xc98a68,
  ambient: 0.18,
  trail: { color: 0xd9920f, glow: 0x3f2200, shine: 0xffe0a0 },
  pads: { fill: 0xffffff, strength: 0.1, edge: 0x120a10 },
  build: () => [
    ...meadow(), ...cloth(), ...horizon(), ...fairyLights(),
    hat(0.4, -2.2), apple(3.4, -1.7, 0xd9342b), apple(4.4, -1.4, 0x8fbf3a), melon(7, -2), pitcher(9.8, -1.9), cupcake(11.4, -1.6, 0xf59ac0), cupcake(12.5, -1.8, 0xfff0d0), basket(16, -2.3),
    sandwiches(21.7, 8.6), apple(21.2, 11.4, 0xd9342b), cupcake(22.6, 11.2, 0xf59ac0),
    new THREE.HemisphereLight(0xffd9b8, 0x55603a, 0.95), ...mainLamp(0xffbe78, 2.5, 22, 13, -6), glowLamp(0xffc27a, 26, 22, 4, 5, -4), glowLamp(0xffc27a, 26, 22, 17, 5, -4),
  ],
};
