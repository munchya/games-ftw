import * as THREE from 'three';
import { SCHOOL } from '../data/school';
import { asideOf, keepClear } from '../sim/patrol';
import type { LiftState, Resort, SlopeState } from '../sim/resort';
import { type Leg, type Lesson, onWay, placeOf, type Stop } from '../sim/school';
import { along } from '../sim/slope';
import type { Terrain } from '../sim/terrain';
import { carveAt } from '../people/carving';
import { type Joints, reach, solve } from '../people/pose';
import { CrewView, JOINTED, smooth } from './crew';
import { MAP } from './figures';
import type { LiftViews } from './lifts';
import { clothesFor, type Look, type Stance } from './riders';
import type { CloseUp } from './skiers';
import { SCALE } from './world';

const MOST = 400;
const [BLUE, WHITE, DARK, BIB] = [0x0b62d6, 0xf7f9fc, 0x1c2029, 0xb9f21a].map(hex => new THREE.Color(hex));
/** On the map trousers and helmet follow from a number. This one gives dark trousers and a white helmet. */
const DRESS = 31;
/** Meters from side to side in the track of a class, and for a left and a right turn together. */
const TURN = { map: { wide: 9, long: 130 }, close: { wide: 6, long: 58 } };
/** Seconds in which everybody turns toward the instructor, and back. */
const GATHER = 0.7;

const instructor = (id: number): Look => ({ ...clothesFor(9_000 + id * 13), jacket: BLUE, second: WHITE, style: 1, trousers: DARK, helmet: WHITE, boot: DARK, pole: BLUE });
/** Kids wear the yellow-green vests of the school, and helmets of every color. */
const kid = (id: number): Look => {
  const own = clothesFor(id);
  return { ...own, size: own.size * SCHOOL.small, jacket: BIB, second: BIB };
};

/** Classes of the ski schools on slopes, lifts and on foot. Drawn by `SkierViews`. */
export class SchoolView extends CrewView {
  private readonly looks = new Map<string, Look>();

  constructor(terrain: Terrain) {
    super(terrain, MOST);
  }

  /** `taken` counts who sits on each chair. */
  update(resort: Resort, lifts: LiftViews, size: number, close: CloseUp | null, taken: Map<string, number>): void {
    [this.close, this.size] = [close, size];
    this.drawn.clear();
    for (const crowd of this.crowds) crowd.begin(size, close !== null);
    for (const lesson of resort.school.lessons) if (lesson.legs.length > 0) this.lesson(resort, lesson, lifts, taken);
    for (const crowd of this.crowds) crowd.end();
  }

  private lookOf(lesson: Lesson, i: number, teaches: boolean): Look {
    const key = `${lesson.id}|${teaches ? 0 : lesson.round}|${i}`;
    let look = this.looks.get(key);
    if (!look) {
      if (this.looks.size > 600) this.looks.clear();
      const id = lesson.id * 37 + lesson.round * 101 + i * 7;
      this.looks.set(key, (look = teaches ? instructor(lesson.id * 2 + Math.sign(i)) : lesson.kids ? kid(id) : clothesFor(id)));
    }
    return look;
  }

  private person(root: THREE.Matrix4, lesson: Lesson, i: number, teaches: boolean, pose: 'ski' | 'stand' | 'sit', stance: Stance, change?: (joints: Joints) => void): void {
    const { close } = this;
    const at = new THREE.Vector3().setFromMatrixPosition(root);
    if (i === 0) this.drawn.set(lesson.id, at);
    const [x, z] = [at.x / SCALE, at.z / SCALE];
    const look = this.lookOf(lesson, i, teaches);
    if (close && Math.hypot(x - close.at.x, z - close.at.z) < JOINTED) {
      const joints = solve(stance);
      change?.(joints);
      close.riders.pose(root, joints, look);
      if (pose !== 'sit') close.people.push({ id: -5000 - lesson.id * 10 - i, x, z });
      return;
    }
    const small = lesson.kids && !teaches ? SCHOOL.small : 1;
    // The figures already have the size of the map in them.
    ({ ski: this.skiing, stand: this.standing, sit: this.sitting })[pose].add(root.clone().scale(new THREE.Vector3().setScalar(small / MAP)), look.jacket, teaches ? DRESS : look.id);
  }

  private lesson(resort: Resort, lesson: Lesson, lifts: LiftViews, taken: Map<string, number>): void {
    const { close, large } = this;
    const { kids, stop } = lesson;
    const old = close?.before.lessons.get(lesson.id);
    const covered = close && old !== undefined ? old + (lesson.covered - old) * close.part : lesson.covered;
    const count = 1 + lesson.pupils + (kids ? 1 : 0);
    const gap = Math.max(kids ? 3.6 : 7, large * (kids ? 0.95 : 1.5));
    // While the instructor talks, the others stand closer and turn around.
    const talks = stop && stop.left > 0 && stop.left < stop.seconds ? smooth(Math.min((stop.seconds - stop.left) / GATHER, stop.left / GATHER)) : 0;
    const row = (count - 1) * gap;
    for (let i = 0; i < count; i++) {
      const teaches = i === 0 || (kids && i === count - 1);
      const place = placeOf(lesson, covered - i * gap * (1 - 0.35 * talks));
      if (!place) continue;
      const { leg, done } = place;
      const time = (close?.clock ?? resort.time) + lesson.id * 7 + i * 2.3;
      if (leg.kind === 'ski') this.skier(resort, lesson, leg, done, i, teaches, { row, gap, talks, time });
      else if (leg.kind === 'walk') {
        const [a, b] = [onWay(leg.way, Math.max(0, done - 1)), onWay(leg.way, done + 1)];
        const { x, z } = onWay(leg.way, done);
        if (!this.away(x, z)) this.person(this.stand(x, z, Math.atan2(b.x - a.x, b.z - a.z), 0, false), lesson, i, teaches, 'stand', { gear: 'skis', low: 0.05, lean: 0, time });
      } else {
        const seat = this.seated(leg.lift as LiftState, done, leg.kind === 'down', lifts, taken);
        if (seat) this.person(seat.root, lesson, i, teaches, seat.sits ? 'sit' : 'stand', { gear: 'skis', low: 0.05, lean: 0, time, sit: seat.sits ? 1 : 0 });
      }
    }
  }

  /** Everybody skis exactly where the instructor did, so a class is a snake. */
  private skier(resort: Resort, lesson: Lesson, leg: Leg & { kind: 'ski' }, done: number, i: number, teaches: boolean, { row, gap, talks, time }: { row: number; gap: number; talks: number; time: number }): void {
    const { close, large } = this;
    const { kids } = lesson;
    const slope = leg.slope as SlopeState;
    const { path, width } = slope;
    const { wide, long } = close ? TURN.close : TURN.map;
    const spots = resort.patrol.spotsOn(slope.id);
    const phase = (at: number) => (at / long) * Math.PI * 2 + lesson.id * 2.4;
    /** How far this spot is from both ends, 0 to 1, and how much everybody is at the edge there. */
    const fade = (at: number) => Math.max(0, Math.min(1, (at - leg.start) / 40, (leg.start + leg.length - at) / 40));
    const near = (stop: Stop | null, at: number) => (stop?.slope === slope.id ? smooth((at - stop.at + row + 55) / 50) * (1 - smooth((at - stop.at - 2) / 60)) : 0);
    const spot = (at: number, inward = 0): { x: number; z: number } => {
      let side = keepClear(spots, at, Math.sin(phase(at)) * Math.min(wide, width * 0.24), width);
      for (const stop of [lesson.last, lesson.stop]) if (stop) side += (asideOf({ at: stop.at, side: stop.side, edge: true }, width) - side) * near(stop, at);
      side = side * fade(at) - inward * (lesson.stop?.side ?? 0);
      const [a, b, middle] = [along(path, at - 9), along(path, at + 9), along(path, at)];
      const run = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      return { x: middle.x - ((b.z - a.z) / run) * side, z: middle.z + ((b.x - a.x) / run) * side };
    };
    const at = leg.start + done;
    // The first one stands in front of the others, where they all can see them.
    const p = spot(at, i === 0 ? talks * large * (kids ? 1.5 : 1.1) : 0);
    if (this.away(p.x, p.z)) return;
    const [a, b] = [spot(at - 2), spot(at + 2)];
    let angle = Math.atan2(b.x - a.x, b.z - a.z);
    const turns = (1 - Math.max(near(lesson.stop, at), near(lesson.last, at))) * fade(at);
    if (talks > 0) {
      const standing = at - gap * 0.65 * (kids ? (row / gap) * 0.45 : 1);
      const to = i === 0 ? spot(standing) : spot(at + (i * gap * 0.65), large * (kids ? 1.5 : 1.1));
      let by = Math.atan2(to.x - p.x, to.z - p.z) - angle;
      by = Math.atan2(Math.sin(by), Math.cos(by));
      // Kids don't look at the instructor all the time.
      if (i > 0 && !teaches && kids) by += Math.sin(time * 0.9 + i * 5) * 0.25;
      angle += by * talks;
    }
    const moves = Math.min(1, lesson.speed / 3) * (1 - talks) * turns;
    const carve = carveAt(phase(at), moves * (teaches ? 0.6 : 0.35), teaches ? 'expert' : 'beginner');
    const root = this.stand(p.x, p.z, angle, close || talks > 0.5 ? 0 : -Math.sin(phase(at)) * 0.16 * moves, talks < 0.5);
    const stance: Stance = { gear: 'skis', low: (teaches ? 0.16 : 0.1) * (1 - talks) + 0.02, lean: carve.lean, carve, wedge: (teaches && !kids ? 0.25 : teaches ? 0.5 : 1) * (1 - talks), time };
    this.person(root, lesson, i, teaches, talks > 0.5 ? 'stand' : 'ski', stance, joints => {
      if (talks < 0.6) return;
      // The first one explains with both hands. Now and then a kid has a question.
      const from = (k: number, x: number, y: number, z: number) => reach(joints, k, joints.shoulders[k].clone().add(new THREE.Vector3((k ? 1 : -1) * x, y, z)));
      if (i === 0) {
        from(0, 0.12 + Math.sin(time * 1.7) * 0.1, -0.05 + Math.sin(time * 2.3) * 0.16, 0.36);
        from(1, 0.14 + Math.sin(time * 1.3 + 1) * 0.12, -0.12 + Math.sin(time * 1.9 + 2) * 0.14, 0.36);
        joints.grips = [null, null];
      } else if (kids && !teaches && Math.sin(time * 0.8 + i * 9) > 0.75) {
        from(0, 0.03, 0.5, 0.06);
        joints.grips = [null, joints.grips[1]];
      }
    });
  }
}
