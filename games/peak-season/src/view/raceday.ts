import * as THREE from 'three';
import { SKIS } from '../data/brands';
import type { Course, InTheWay } from '../sim/race';
import { type Fan, fansFor, type Net, netsFor } from '../sim/raceday';
import type { SlopeState } from '../sim/resort';
import type { Point, Terrain } from '../sim/terrain';
import { AS_THICK } from './grain';
import { CLOSE } from './ride';
import { People } from './people';
import { mark } from './solids';
import { sponsors } from './prints';
import { dispose, painted, SCALE, toy } from './world';

/** Meters: how tall a net is, how far it hangs through between two posts, and how much of it one picture shows. */
const NET = { tall: 2, sag: 0.07, tile: 0.8 };
/** Posts in one piece of net: short ones are only drawn where the camera looks. */
const PIECE = 20;
/** Banners hang on every so many posts, over two of them, this tall and this high above the snow. */
const BANNER = { every: 13, tall: 0.85, low: 0.55 };
/** Meters within which people are drawn, most of them at once, and from where they cheer. */
const SEEN = 230;
const MOST = 110;
const CHEERS = 42;

/** Red mesh one can see through. */
function mesh(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const c = canvas.getContext('2d')!;
  c.strokeStyle = '#d3121f';
  c.lineWidth = 4;
  for (let i = 0; i <= 256; i += 32) {
    c.beginPath();
    c.moveTo(i, 0);
    c.lineTo(i, 256);
    c.moveTo(0, i);
    c.lineTo(256, i);
    c.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** What stands along a slope on the day of a race: nets in several rows, banners on them, and people who cheer. */
export class RaceDay {
  readonly group = new THREE.Group();
  private readonly people = new People(MOST);
  private readonly fans: Fan[];
  private readonly own: { dispose(): void }[] = [];

  constructor(private readonly terrain: Terrain, slope: SlopeState, slopes: readonly SlopeState[], course: Course, things: readonly InTheWay[]) {
    const nets = netsFor(slope, slopes, course, things);
    this.fans = fansFor(slope, slopes, course, things);
    this.hang(nets);
    this.stand(nets);
    this.name(nets.filter(n => n.row === 0));
    // Nobody gets to them through the nets.
    this.group.add(mark(this.people.group, 'soft'));
  }

  private at({ x, z }: Point, above: number): THREE.Vector3 {
    return new THREE.Vector3(x, this.terrain.height(x, z) + above, z).multiplyScalar(SCALE);
  }

  private hang(nets: readonly Net[]): void {
    const map = mesh();
    const material = new THREE.MeshStandardMaterial({ map, transparent: true, alphaTest: 0.03, side: THREE.DoubleSide, roughness: 0.7, emissive: 0xd3121f, emissiveIntensity: 0.06 });
    material.onBeforeCompile = shader => void (shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', AS_THICK));
    material.customProgramCacheKey = () => 'race-net';
    this.own.push(map, material);
    for (const { posts } of nets) {
      for (let from = 0; from < posts.length - 1; from += PIECE) {
        const some = posts.slice(from, from + PIECE + 1);
        const position: number[] = [];
        const uv: number[] = [];
        const index: number[] = [];
        let long = 0;
        some.forEach((p, i) => {
          const last = some[i - 1];
          // It hangs a little between two posts.
          const steps = last ? [0.5, 1] : [1];
          for (const f of steps) {
            const spot = last ? { x: last.x + (p.x - last.x) * f, z: last.z + (p.z - last.z) * f } : p;
            if (last) long += Math.hypot(p.x - last.x, p.z - last.z) * 0.5;
            const top = NET.tall - (f < 1 ? NET.sag : 0);
            const [low, high] = [this.at(spot, 0.08), this.at(spot, top)];
            position.push(low.x, low.y, low.z, high.x, high.y, high.z);
            uv.push(long / NET.tile, 0, long / NET.tile, top / NET.tile);
            const n = position.length / 3;
            if (n > 2) index.push(n - 4, n - 2, n - 3, n - 3, n - 2, n - 1);
          }
        });
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
        geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        geometry.setIndex(index);
        geometry.computeVertexNormals();
        const net = new THREE.Mesh(geometry, material);
        net.castShadow = net.receiveShadow = true;
        net.renderOrder = 4;
        this.group.add(net);
      }
    }
  }

  private stand(nets: readonly Net[]): void {
    const spots = nets.flatMap(n => n.posts);
    const shape = painted(new THREE.CylinderGeometry(0.014, 0.017, NET.tall + 0.35, 6).translate(0, NET.tall / 2 - 0.02, 0), 0xf2c200).scale(SCALE, SCALE, SCALE);
    const posts = new THREE.InstancedMesh(shape, toy, Math.max(1, spots.length));
    posts.count = spots.length;
    posts.frustumCulled = false;
    posts.castShadow = true;
    const matrix = new THREE.Matrix4();
    spots.forEach((p, i) => posts.setMatrixAt(i, matrix.makeRotationFromEuler(new THREE.Euler(Math.sin(i * 7.3) * 0.05, 0, Math.sin(i * 4.1) * 0.05)).setPosition(this.at(p, 0))));
    this.group.add(posts);
  }

  /** Banners in front of the first row. */
  private name(nets: readonly Net[]): void {
    const { map, count } = sponsors([['PEAK SEASON', '#12275c', '#ffffff'], ...SKIS.slice(0, 7).map(({ brand, base, letters }) => [brand, base, letters] as [string, string, string])]);
    const material = new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, roughness: 0.6 });
    this.own.push(map, material);
    const position: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    let which = 0;
    for (const { side, posts } of nets) {
      for (let i = 4; i + 2 < posts.length; i += BANNER.every) {
        const some = posts.slice(i, i + 3);
        const row = which++ % count;
        const run = new THREE.Vector2(some[2].x - some[0].x, some[2].z - some[0].z).normalize();
        some.forEach((p, k) => {
          // A hand in front of the net, toward the course.
          const spot = { x: p.x + run.y * side * 0.07, z: p.z - run.x * side * 0.07 };
          for (const [above, v] of [[BANNER.low, 0], [BANNER.low + BANNER.tall, 1]]) {
            const at = this.at(spot, above);
            position.push(at.x, at.y, at.z);
            // Seen from the course the letters run from left to right.
            uv.push(side > 0 ? 1 - k / 2 : k / 2, 1 - (row + 1 - v) / count);
          }
          const n = position.length / 3;
          if (k) index.push(n - 4, n - 2, n - 3, n - 3, n - 2, n - 1);
        });
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const banners = new THREE.Mesh(geometry, material);
    banners.castShadow = banners.receiveShadow = true;
    this.group.add(banners);
  }

  /** Whoever stands close to the skier at `me` cheers. */
  update(me: Point, time: number): void {
    const { people, terrain } = this;
    people.begin();
    const close = this.fans.map(fan => ({ fan, away: Math.hypot(fan.x - me.x, fan.z - me.z) })).filter(({ away }) => away < SEEN);
    if (close.length > MOST) close.sort((a, b) => a.away - b.away).length = MOST;
    for (const { fan, away } of close) {
      const { luck } = fan;
      const cheer = luck < 0.7 && away < CHEERS + luck * 30 ? 1 : 0;
      people.add(terrain, { x: fan.x, z: fan.z, face: fan.face + Math.sin(time * 0.6 + luck * 20) * 0.15, doing: 'standing', meeting: null, inside: false }, { luck, child: luck > 0.88, cheer }, time * (cheer ? 1.9 : 1), CLOSE);
    }
    people.end();
  }

  end(): void {
    this.group.removeFromParent();
    this.people.group.removeFromParent();
    this.people.dispose();
    dispose(this.group);
    for (const thing of this.own) thing.dispose();
  }
}
