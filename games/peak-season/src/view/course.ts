import * as THREE from 'three';
import { START } from '../data/race';
import { type Course, spotOn } from '../sim/race';
import type { Terrain } from '../sim/terrain';
import { grained } from './grain';
import { banner } from './prints';
import { ABOVE } from './slopes';
import { RunoutView } from './runout';
import { StartHouse } from './starthouse';
import { onGround } from './strips';
import { ball, bone, box, dispose, merged, SCALE, soft, toy } from './world';

const RED = 0xe02a30;
const BLUE = 0x1f5fd8;
/** From above gates would be too small to see, so there they are this much larger. */
const LARGE = 5;
/** Seconds until a pole that was hit stands still again. */
const SWING = 1.8;

/** A slalom pole, 1.8 m above the snow, on a hinge that lets it fall over and come back. */
const single = (hex: number, thick: number): THREE.BufferGeometry =>
  merged(bone([0, -0.2, 0], [0, 0.1, 0], 0.02 * thick, 0.02 * thick, 0x24262c, 10), bone([0, 0.1, 0], [0, 1.79, 0], 0.02 * thick, 0.02 * thick, hex, 10), ball(0.02 * thick, 0, 1.79, 0, hex, 10));
/** One side of a downhill gate: two poles 75 cm apart with a panel of 75 by 50 cm between them, whose lower edge is a meter above the snow. */
const double = (hex: number, thick: number): THREE.BufferGeometry =>
  merged(
    ...[0, 0.75].flatMap(x => [bone([x, -0.2, 0], [x, 1.72, 0], 0.02 * thick, 0.02 * thick, hex, 10), ball(0.02 * thick, x, 1.72, 0, hex, 8)]),
    box(0.75, 0.5, 0.012 * thick, 0.375, 1.25, 0, hex), box(0.7, 0.05, 0.016 * thick, 0.375, 1.25, 0, 0xffffff), ...[1.04, 1.46].flatMap(y => [0, 0.75].map(x => box(0.05, 0.03, 0.05, x, y, 0, 0x24262c))),
  );

interface Pole {
  mesh: THREE.InstancedMesh;
  index: number;
  at: THREE.Vector3;
  turn: THREE.Quaternion;
  /** Seconds since it was hit, and the axis it swings around. */
  hit: number;
  axis: THREE.Vector3;
}

/** Everything that stands and is painted on a slope for a race. */
export class CourseView {
  readonly group = new THREE.Group();
  private readonly poles: Pole[][] = [];
  /** Where racers wait. Trails only have a line on the snow. */
  readonly house: StartHouse | null;
  /** What is around the room behind the finish, for someone who skis there. */
  readonly runout: RunoutView | null;
  /** The poles, which bend when a racer hits them. */
  readonly gates: THREE.InstancedMesh[] = [];
  private readonly own: { dispose(): void }[] = [];

  /** `close` is for someone who skis there; otherwise it is made to be seen from above. */
  constructor(
    private readonly terrain: Terrain,
    private readonly course: Course,
    private readonly close: boolean,
  ) {
    this.stand();
    this.paint();
    this.arch();
    this.house = this.trail ? null : new StartHouse(terrain, course, close);
    if (this.house) this.group.add(this.house.group);
    this.runout = close && course.runout ? new RunoutView(terrain, course.path, course.runout) : null;
    if (this.runout) this.group.add(this.runout.group);
  }

  private get trail(): boolean {
    return this.course.kind === 'sprint' || this.course.kind === 'distance';
  }

  private point(at: number, aside: number, above = 0): THREE.Vector3 {
    const { x, z } = spotOn(this.course.path, at, aside);
    return new THREE.Vector3(x, this.terrain.height(x, z) + (this.close ? ABOVE.close : ABOVE.far) + above, z).multiplyScalar(SCALE);
  }

  private stand(): void {
    const { course, close } = this;
    const [size, thick] = close ? [1, 1] : [LARGE, 2.2];
    const down = course.kind === 'downhill';
    const gates = course.gates.filter(g => !g.finish);
    const meshes = Object.fromEntries(
      (['red', 'blue'] as const).map(color => {
        const shape = (down ? double : single)(color === 'red' ? RED : BLUE, thick).scale(size * SCALE, size * SCALE, size * SCALE);
        const count = gates.filter(g => g.color === color).length * (down ? 2 : 1);
        const mesh = new THREE.InstancedMesh(shape, toy, Math.max(1, count));
        mesh.count = 0;
        mesh.castShadow = true;
        mesh.frustumCulled = false;
        this.gates.push(mesh);
        this.group.add(mesh);
        return [color, mesh];
      }),
    ) as unknown as Record<'red' | 'blue', THREE.InstancedMesh>;
    for (const gate of gates) {
      const mesh = meshes[gate.color];
      const facing = Math.atan2(gate.fx, gate.fz);
      this.poles.push(gate.poles.map((aside, k) => {
        // Panels reach outward from the opening. To the right of someone going down is -x of the model.
        const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), facing + (down && k === 1 ? Math.PI : 0));
        const pole: Pole = { mesh, index: mesh.count++, at: this.point(gate.at, aside), turn, hit: SWING, axis: new THREE.Vector3(gate.fz, 0, -gate.fx) };
        this.place(pole, 0);
        return pole;
      }));
    }
  }

  private place({ mesh, index, at, turn, axis }: Pole, tilt: number): void {
    mesh.setMatrixAt(index, new THREE.Matrix4().compose(at, new THREE.Quaternion().setFromAxisAngle(axis, tilt).multiply(turn), new THREE.Vector3(1, 1, 1)));
    mesh.instanceMatrix.needsUpdate = true;
  }

  /** Somebody ran into a pole. */
  hit(gate: number, pole: number): void {
    const one = this.poles[gate]?.[pole];
    if (one) one.hit = 0;
  }

  update(seconds: number): void {
    this.house?.update(seconds);
    for (const gate of this.poles) {
      for (const pole of gate) {
        if (pole.hit >= SWING) continue;
        pole.hit = Math.min(SWING, pole.hit + seconds);
        const { hit } = pole;
        // Down at once, then back up, swinging a little.
        this.place(pole, hit >= SWING ? 0 : hit < 0.08 ? (hit / 0.08) * 1.35 : 1.35 * Math.exp(-(hit - 0.08) * 3.6) * Math.cos((hit - 0.08) * 8.5));
      }
    }
  }

  /** Blue dye on the snow that shows the way, with arrows in the color of the next gate, and a red line at the finish. */
  private paint(): void {
    const { course, close } = this;
    const position: number[] = [];
    const color: number[] = [];
    const index: number[] = [];
    const add = (p: THREE.Vector3, tone: THREE.Color, alpha: number) => {
      position.push(p.x, p.y, p.z);
      color.push(tone.r, tone.g, tone.b, alpha);
      return position.length / 3 - 1;
    };
    const above = close ? 0.014 : 0.6;
    const down = course.kind === 'downhill';
    /** A band along the course around `aside`, soft at both sides. */
    const band = (aside: (at: number) => number, half: number, alpha: number, tone: THREE.Color, from = course.start + (close ? START.ramp : 3), to = course.finish) => {
      const step = close ? (down ? 2 : 0.8) : 8;
      const rows = Math.ceil((to - from) / step);
      for (let i = 0; i <= rows; i++) {
        const at = from + ((to - from) * i) / rows;
        const middle = aside(at);
        // Sprayed by hand, so never quite even.
        const even = alpha * (0.86 + Math.sin(at * 1.7) * 0.07 + Math.sin(at * 0.43) * 0.07);
        (close ? [-1, -0.82, 0.82, 1] : [-1, -0.55, 0.55, 1]).forEach((side, k) => add(this.point(at, middle + side * half, above), tone, k % 3 ? even : 0));
        if (i === 0) continue;
        const n = position.length / 3 - 4;
        for (let k = 0; k < 3; k++) index.push(n + k - 4, n + k - 3, n + k, n + k, n + k - 3, n + k + 1);
      }
    };
    const dye = new THREE.Color(close ? 0x0058bc : 0x1746c8);
    // Trails have their tracks to follow.
    const shown = this.trail ? [] : course.gates;
    if (!this.trail) band(course.line, close ? (down ? 0.3 : 0.2) : down ? 2 : 1.1, close ? 0.9 : 0.72, dye);
    if (down) {
      const half = (course.gates[0].to - course.gates[0].from) / 2;
      for (const side of [-1, 1]) band(at => course.line(at) + side * half, close ? 0.24 : 0.9, close ? 0.86 : 0.42, dye);
    }
    const size = (down ? 1.35 : 0.5) * (close ? 1 : 3.2);
    shown.forEach((gate, i) => {
      const last = i ? course.gates[i - 1].at : course.start;
      const tone = new THREE.Color(gate.finish || gate.color === 'red' ? RED : BLUE);
      // Three arrowheads one behind the other, leading into the gate.
      for (const k of close ? [0, 1, 2] : [1]) {
        const at = gate.at - (gate.at - last) * 0.3 - (2 - k) * size * 1.3;
        const slant = (course.line(at + 0.5) - course.line(at - 0.5));
        const spot = (ahead: number, aside: number) => this.point(at + (ahead - aside * slant) * size, course.line(at) + (aside + ahead * slant) * size, above + (close ? 0.006 : 0.02));
        const n = [[0.2, -1], [0.75, -1], [1.0, 0], [1.55, 0], [0.2, 1], [0.75, 1]].map(([a, b]) => add(spot(a, b), tone, 0.8));
        index.push(n[0], n[2], n[1], n[1], n[2], n[3], n[2], n[4], n[3], n[3], n[4], n[5]);
      }
    });
    // Lines across the way show how the ground runs, which nobody could see on plain white.
    if (close && down) {
      const [from, to] = [course.start + START.ramp + 18, course.finish - 12];
      const half = (course.gates[0].to - course.gates[0].from) / 2;
      const thick = 0.1;
      for (let at = from; at < to; at += 32) {
        for (let i = 0; i <= 14; i++) {
          const aside = course.line(at) + (i / 7 - 1) * half;
          const n = add(this.point(at - thick, aside, above), dye, 0.8);
          add(this.point(at + thick, aside, above), dye, 0.8);
          if (i) index.push(n - 2, n, n - 1, n - 1, n, n + 1);
        }
      }
    }
    const end = course.gates[course.gates.length - 1];
    const long = close ? 0.35 : 2;
    const across = (at: number, tone: THREE.Color) => {
      for (let i = 0; i <= 12; i++) {
        const aside = end.from + ((end.to - end.from) * i) / 12;
        const n = add(this.point(at - long, aside, above + (close ? 0.006 : 0.02)), tone, 0.92);
        add(this.point(at + long, aside, above + (close ? 0.006 : 0.02)), tone, 0.92);
        if (i) index.push(n - 2, n, n - 1, n - 1, n, n + 1);
      }
    };
    across(end.at, new THREE.Color(RED));
    // Laps start at the finish, a sprint on a long trail does not.
    if (this.trail && course.start > 0) across(course.start, dye);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(position.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 4));
    geometry.setIndex(index);
    const dyed = new THREE.MeshStandardMaterial({ ...onGround, polygonOffsetFactor: -4.5, polygonOffsetUnits: -4.5, roughness: 0.95, side: THREE.DoubleSide });
    // Sprayed on snow, whose grain shows through.
    const material = close ? grained(dyed, { name: 'dye', look: 'snow', patch: 0, amount: 1.5 }) : dyed;
    this.own.push(material);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.renderOrder = 2.6;
    mesh.frustumCulled = false;
    this.group.add(mesh);
  }

  private arch(): void {
    const { course, close } = this;
    const finish = course.gates[course.gates.length - 1];
    const scale = close ? 1 : 2.6;
    {
      const { at, half, high, text, ground } = { at: course.finish, half: finish.to + 0.4, high: 4.4, text: 'FINISH', ground: '#cf2338' };
      const one = new THREE.Group();
      const wide = (half * 2) / scale;
      const tall = wide / 8;
      const posts = merged(
        ...[-1, 1].flatMap(x => [bone([(x * half) / scale, -1.4, 0], [(x * half) / scale, high + tall, 0], 0.07, 0.06, 0xd9dee7, 12), soft(0.42, 1.9, 0.42, (x * half) / scale, 0.55, 0, 0x24324f)]),
        ...[high, high + tall].map(y => bone([-half / scale, y, 0], [half / scale, y, 0], 0.045, 0.045, 0xd9dee7, 8)),
        // The eyes of the clock.
        ...[-1, 1].flatMap(x => [box(0.09, 0.22, 0.09, (x * (half - 0.5)) / scale, 0.42, 0, 0xf2c200), bone([(x * (half - 0.5)) / scale, -1.2, 0], [(x * (half - 0.5)) / scale, 0.32, 0], 0.02, 0.02, 0xd9dee7, 8)]),
      );
      const frame = new THREE.Mesh(posts, toy);
      frame.castShadow = true;
      const map = banner(text, ground, '#ffffff');
      const material = new THREE.MeshStandardMaterial({ map, roughness: 0.8 });
      this.own.push(map, material);
      one.add(frame, ...[0, Math.PI].map(turn => {
        const cloth = new THREE.Mesh(new THREE.PlaneGeometry(wide, tall), material);
        cloth.position.set(0, high + tall / 2, turn ? -0.03 : 0.03);
        cloth.rotation.y = turn;
        cloth.castShadow = true;
        return cloth;
      }));
      const { fx, fz } = spotOn(course.path, at, 0);
      one.position.copy(this.point(at, 0));
      one.rotation.y = Math.atan2(fx, fz);
      one.scale.setScalar(SCALE * scale);
      this.group.add(one);
    }
  }

  end(): void {
    this.house?.end();
    this.runout?.end();
    dispose(this.group);
    for (const thing of this.own) thing.dispose();
  }
}
