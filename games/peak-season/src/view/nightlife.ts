import * as THREE from 'three';
import { GUESTS } from '../data/guests';
import type { Night } from '../sim/night';
import { ICE, type Meeting, meetings, type Outing, planNight, poseAt } from '../sim/nightlife';
import type { Resort } from '../sim/resort';
import { distance, type Point } from '../sim/terrain';
import type { Hovered } from '../ui/peek';
import { MEETING } from './houses';
import type { VillageView } from './village';
import { box, dispose, merged, nightGlow, painted, SCALE, toy } from './world';

const MOST = 110;
const COATS = [0x5b7f95, 0x9a5a48, 0x4f7a5b, 0x8a4f7d, 0xc9a86a];
const HIP = 0.034;

// A person in a winter coat, without skis.
const coat = merged(
  painted(new THREE.CylinderGeometry(0.0125, 0.0185, 0.038, 10).translate(0, 0.05, 0), 0xffffff),
  ...[-1, 1].map(side => painted(new THREE.BoxGeometry(0.0085, 0.026, 0.009).rotateX(-0.55).translate(side * 0.019, 0.054, 0.007), 0xffffff)),
  painted(new THREE.SphereGeometry(0.0145, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5).translate(0, 0.0835, -0.001), 0xffffff),
);
coat.deleteAttribute('color');
const head = merged(
  painted(new THREE.SphereGeometry(0.0135, 10, 8).translate(0, 0.08, 0), 0xeab98f),
  painted(new THREE.SphereGeometry(0.0048, 6, 5).translate(0, 0.1, -0.001), 0xf4f6fa),
  painted(new THREE.TorusGeometry(0.0115, 0.0038, 6, 12).rotateX(Math.PI / 2).translate(0, 0.0695, 0), 0xf4f6fa),
  ...[-1, 1].map(side => box(0.007, 0.007, 0.007, side * 0.019, 0.043, 0.015, 0x2b3247)),
);
const leg = merged(box(0.011, 0.03, 0.012, 0, -0.015, 0, 0x2b3247), box(0.012, 0.008, 0.019, 0, -0.03, 0.003, 0x1a1f2e));

/** People stay readable in the dark: lamps and fires light them a little. */
const lit = (material: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial => {
  material.onBeforeCompile = shader => {
    shader.uniforms.nightGlow = nightGlow;
    shader.fragmentShader = `uniform float nightGlow;\n${shader.fragmentShader}`.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n    totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.86, 0.66) * nightGlow * 0.42;',
    );
  };
  return material;
};

/** A round patch of light on the snow. */
function pool(): THREE.BufferGeometry {
  const around = 24;
  const geometry = new THREE.BufferGeometry();
  const [position, color, index]: number[][] = [[0, 0, 0], [1, 0.68, 0.32, 0.6], []];
  for (let i = 0; i < around; i++) {
    const a = (i / around) * Math.PI * 2;
    position.push(Math.sin(a), 0, Math.cos(a));
    color.push(1, 0.6, 0.25, 0);
    index.push(0, i + 1, ((i + 1) % around) + 1);
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 4));
  geometry.setIndex(index);
  return geometry;
}

/** The village at night: people come out, have dinner, meet at the fire and the market, skate, and go home. */
export class NightlifeView {
  readonly group = new THREE.Group();
  private readonly coats = new THREE.InstancedMesh(coat, lit(new THREE.MeshStandardMaterial({ roughness: 0.8 })), MOST);
  private readonly heads = new THREE.InstancedMesh(head, lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 })), MOST);
  private readonly legs = new THREE.InstancedMesh(leg, this.heads.material, MOST * 2);
  private readonly glow = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide });
  private readonly fireLight = new THREE.PointLight(0xff9a45, 0, 2.6);
  private things = new THREE.Group();
  private flames: THREE.Mesh[] = [];
  private places: Meeting[] = [];
  private shown = '';
  private homes: Point[] = [];
  private outings: Outing[] | null = null;
  /** How many people are out now, by day null. */
  out: { all: number; at: Map<number, number>; ice: number } | null = null;

  constructor(private readonly resort: Resort) {
    for (const mesh of [this.coats, this.heads, this.legs]) {
      mesh.frustumCulled = false;
      mesh.count = 0;
    }
    this.coats.setColorAt(0, new THREE.Color());
    this.group.add(this.coats, this.heads, this.legs, this.things, this.fireLight);
  }

  /** Fires, tables and the ice stand where there is room, and move when something is built there. */
  sync(village: VillageView): void {
    this.homes = village.homes;
    const places = meetings(this.resort, village.standing);
    const key = JSON.stringify(places.map(({ what, at, turn, tables }) => [what, at, turn, tables]));
    if (key === this.shown) return;
    this.shown = key;
    this.places = places;
    this.outings = null;
    dispose(this.things);
    this.things = new THREE.Group();
    this.group.add(this.things);
    this.flames = [];
    const { terrain } = this.resort;
    const stand = (geometry: THREE.BufferGeometry, { x, z }: Point, turn = 0, height = terrain.height(x, z), material: THREE.Material = toy): THREE.Mesh => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x * SCALE, height * SCALE, z * SCALE);
      mesh.rotation.y = turn;
      mesh.castShadow = mesh.receiveShadow = material === toy;
      this.things.add(mesh);
      return mesh;
    };
    const light = (at: Point, radius: number) => {
      const mesh = stand(pool(), at, 0, terrain.height(at.x, at.z) + 1.6, this.glow);
      // Lies on the slope of the ground.
      const { x, z } = at;
      const normal = new THREE.Vector3(terrain.height(x - 6, z) - terrain.height(x + 6, z), 12, terrain.height(x, z - 6) - terrain.height(x, z + 6)).normalize();
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
      mesh.scale.setScalar(radius * SCALE);
      mesh.renderOrder = 4;
    };
    for (const place of places) {
      const { what, at, turn, tables, seats } = place;
      if (what === 'fire') {
        stand(MEETING.bonfire(), at);
        this.flames.push(stand(MEETING.flame(), at));
        // The square has light of its own.
        if (place.building !== undefined) light(at, 24);
      }
      if (what === 'rink') {
        stand(MEETING.rink(ICE.x * SCALE, ICE.z * SCALE), at, turn, this.iceHeight(place));
      }
      if (what === 'market') {
        for (const [i, x] of [-8.5, 8.5].entries()) {
          const p = { x: at.x + Math.cos(turn) * x - Math.sin(turn) * 9, z: at.z - Math.sin(turn) * x - Math.cos(turn) * 9 };
          stand(MEETING.stall(i * 2), p, turn).scale.setScalar(1.25);
        }
        light(at, 24);
      }
      for (const table of tables) {
        stand(MEETING.table(), table).scale.setScalar(what === 'market' ? 1.2 : 1);
        if (what === 'dinner') light(table, 12);
      }
      for (const seat of seats) if (seat.sits) stand(MEETING.stool(), seat);
    }
    const [fire] = places;
    if (fire?.what === 'fire') this.fireLight.position.set(fire.at.x * SCALE, (terrain.height(fire.at.x, fire.at.z) + 12) * SCALE, fire.at.z * SCALE);
  }

  /** The ice is level, so it lies as high as its highest corner. */
  private iceHeight({ at }: Meeting): number {
    const { terrain } = this.resort;
    return Math.max(...[-1, 0, 1].flatMap(i => [-1, 0, 1].map(k => terrain.height(at.x + i * 14, at.z + k * 14)))) + 0.6;
  }

  /** Where no trees should stand. */
  get spots(): Point[] {
    return this.places.map(p => p.at);
  }

  rinkAt(p: Point): Hovered | null {
    const rink = this.places.find(m => m.what === 'rink');
    return rink && distance(rink.at, p) < 17 ? { at: rink.at, radius: 22, what: 'rink' } : null;
  }

  update(night: Night, time: number, size: number, dark: number): void {
    this.glow.opacity = dark;
    this.fireLight.intensity = this.places[0]?.what === 'fire' ? dark * (0.5 + Math.sin(time * 11) * 0.08 + Math.sin(time * 17.3) * 0.06) : 0;
    this.flames.forEach((mesh, i) => {
      mesh.visible = dark > 0.12;
      const beat = time * 9 + i * 2;
      mesh.scale.set(1.1 + Math.sin(beat) * 0.1, dark * (1.2 + Math.sin(beat * 1.7) * 0.22), 1.1 + Math.cos(beat * 1.3) * 0.1);
      mesh.rotation.y = beat * 0.15;
    });
    const { hour } = night;
    if (hour === null) {
      this.outings = this.out = null;
      this.coats.count = this.heads.count = this.legs.count = 0;
      return;
    }
    const { resort } = this;
    this.outings ??= planNight(resort, this.places, resort.sleepers, this.homes);
    this.out = { all: 0, at: new Map(), ice: 0 };
    const s = Math.min(1.45, size);
    const person = new THREE.Matrix4();
    const part = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const turn = new THREE.Quaternion();
    const euler = new THREE.Euler(0, 0, 0, 'YXZ');
    const scale = new THREE.Vector3();
    const color = new THREE.Color();
    let n = 0;
    for (const outing of this.outings) {
      const pose = poseAt(outing, hour);
      if (!pose) continue;
      const { meeting, doing } = pose;
      this.out.all++;
      if (meeting?.building !== undefined) this.out.at.set(meeting.building, (this.out.at.get(meeting.building) ?? 0) + 1);
      if (doing === 'skating') this.out.ice++;
      if (pose.inside) continue;
      const { luck, kind } = outing;
      const beat = time * (1 + luck * 0.5) + luck * 40;
      let [bob, lean, swing, look] = [0, 0, 0, 0];
      if (doing === 'walking') {
        swing = Math.sin(beat * 11) * 0.65;
        bob = Math.abs(Math.cos(beat * 11)) * 0.0025;
      } else if (doing === 'skating') {
        swing = Math.sin(beat * 4) * 0.5;
        lean = Math.sin(beat * 4) * 0.12;
      } else {
        // They talk: one nods and turns to a neighbor, then another.
        const talks = Math.max(0, Math.sin(beat * 0.9));
        look = Math.sin(beat * 0.6) * 0.45;
        bob = talks * Math.abs(Math.sin(beat * 7)) * (doing === 'sitting' ? 0.0015 : 0.004);
      }
      const ground = doing === 'skating' && meeting ? this.iceHeight(meeting) + 0.6 : resort.terrain.height(pose.x, pose.z) + 0.4;
      const big = s * (outing.child ? 0.68 : 0.95 + luck * 0.12);
      // Sitting, the hips are on the stool.
      position.set(pose.x * SCALE, ground * SCALE + (bob + (doing === 'sitting' ? 0.026 - HIP : 0)) * big, pose.z * SCALE);
      person.compose(position, turn.setFromEuler(euler.set(doing === 'skating' ? 0.16 : 0, pose.face + look, lean)), scale.setScalar(big));
      this.coats.setMatrixAt(n, person);
      this.heads.setMatrixAt(n, person);
      this.coats.setColorAt(n, color.set(kind ? GUESTS[kind].color : COATS[Math.floor(luck * 997) % COATS.length]).offsetHSL((luck - 0.5) * 0.05, 0, (luck - 0.5) * 0.12));
      for (const side of [-1, 1]) {
        part.makeRotationX(doing === 'sitting' ? -1.35 : swing * side).setPosition(side * 0.0085, HIP, 0);
        this.legs.setMatrixAt(n * 2 + (side + 1) / 2, part.premultiply(person));
      }
      n++;
    }
    this.coats.count = this.heads.count = n;
    this.legs.count = n * 2;
    for (const mesh of [this.coats, this.heads, this.legs]) mesh.instanceMatrix.needsUpdate = true;
    this.coats.instanceColor!.needsUpdate = true;
  }

  /** Puts out what only this session uses. */
  end(): void {
    dispose(this.things);
    for (const mesh of [this.coats, this.heads, this.legs]) mesh.dispose();
  }
}
