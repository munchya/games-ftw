import * as THREE from 'three';
import { boards, CROWD, FALL, type GuestKind, GUESTS } from '../data/guests';
import type { Guest, LiftState, Resort, SlopeState } from '../sim/resort';
import { along } from '../sim/slope';
import { closest, type Slope } from '../sim/network';
import type { Terrain } from '../sim/terrain';
import { HALL } from '../sim/liftline';
import { firstIn, waitingAt } from '../sim/waiting';
import { GlideIn } from '../sim/boarding';
import { walk } from '../people/walking';
import { BOARDERS, Crowd, FIGURES, SLEDGER } from './figures';
import { type Company, type OnTrail, TrailLanes } from '../sim/company';
import { beside, tight } from '../sim/stride';
import { STRIDE, TRAIL } from '../data/trail';
import { strideAt } from '../people/legs';
import type { LiftViews } from './lifts';
import type { RealLift } from './reallift';
import { dress, Fame, famous, outfit } from './fame';
import { goAround } from './closeup';
import { chestOf, clothesFor, type Look, nordic, type Riders, type Stance } from './riders';
import { carveAt } from '../people/carving';
import { ABOVE } from './slopes';
import { parkSpots, parkThings } from '../sim/park';
import { SCALE } from './world';
import { RIDE } from '../data/ride';
import { rampAt } from '../sim/ride';
import { fallPose, type FallKind, pickFall } from './falls';
import { mark } from './solids';
import { keepClear } from '../sim/patrol';
import { back, PatrolView } from './patrol';
import { SchoolView } from './school';

/** How high a jump in the snow park is, and how long, in meters. */
const JUMP = { high: 9, long: 34 };

/** How each kind turns: meters to each side, and meters for a left and a right turn together. */
const TURNS: Record<GuestKind, { wide: number; long: number; lean: number }> = {
  beginner: { wide: 11, long: 85, lean: 0.12 },
  regular: { wide: 10, long: 130, lean: 0.38 },
  expert: { wide: 8.5, long: 165, lean: 0.6 },
};

/** Everything about someone skiing among the guests. */
export interface CloseUp {
  at: { x: number; z: number };
  riders: Riders;
  /** Seconds that really pass, for small movements. */
  clock: number;
  /** Where everyone was one step ago, and how much of the next step is over, so slow motion stays smooth. */
  before: Before;
  part: number;
  /** The slope the player is on, and who else is there. */
  slope: SlopeState | null;
  company: Company;
  /** The chair the player skis to right now, as far as it is at an even pace, and seconds until they stand where it comes. Whoever waits for the same one goes along. */
  joins?: { lift: number; even: number; left: number } | null;
  /** Seats on lifts that the player has taken. */
  taken?: Map<string, number>;
  /** Whether the slope is closed for everyone else, for a race. */
  alone: boolean;
  /** The player, if they are on the trail. */
  me?: Pick<OnTrail, 'at' | 'speed' | 'aside'> | null;
  /** Fills up with everyone close by. */
  people: { id: number; x: number; z: number; at?: number; aside?: number; speed?: number }[];
  spray(x: number, z: number, outX: number, outZ: number, speed: number): void;
}
export interface Before {
  guests: Map<number, { done: number; edge: unknown; x: number; z: number }>;
  patrol: Map<number, { done: number; edge: unknown; x: number; z: number }>;
  /** How far each class of a ski school has come. */
  lessons: Map<number, number>;
  lifts: Map<number, number>;
  time: number;
}
/** Meters within which people have joints, and from which they are in the way. */
const JOINTED = 170;
/** Real skiers turn faster than the large ones on the map: how much shorter and narrower their turns are. */
const REAL = { long: 0.36, wide: 0.55 };
/** Each guest stands for several people, so some of them come along: meters behind, and to the side. */
const FRIENDS = [[0, 0], [14, -9], [31, 8]];

interface Puff {
  at: THREE.Vector3;
  drift: THREE.Vector3;
  age: number;
}
const PUFFS = 620;
const PUFF_LIFE = 0.55;

/** Units to a meter for people close by, who are a little larger than in real life. */
export const LIFE = SCALE * 1.18;
/** Puts someone with joints onto a lift: on their seat, or standing in the snow on a tow lift, where `floor` is the height of the snow and `steep` how much it climbs. */
export const aboard = (seat: { at: THREE.Vector3; turn: number; sway: number; sits: boolean; sit?: number }, floor: number, steep: number, sit = seat.sit ?? (seat.sits ? 1 : 0)): THREE.Matrix4 =>
  new THREE.Matrix4().compose(
    // Somebody who is just getting on is between the two.
    seat.at.clone().setY((seat.at.y - 0.42 * LIFE) * sit + floor * SCALE * (1 - sit)),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(-steep * (1 - sit), seat.turn, seat.sway, 'YXZ')),
    new THREE.Vector3().setScalar(LIFE),
  );
/** People in front of lifts who are no guests of the simulation: meters from which they are seen, how many places a line has at most, how many chairs they ride on before nobody looks any more, and their numbers. */
/** Seconds after the player at which the one from this lane is on the carpet, so that they don't get in each other's way in the curve. */
export const later = (lane: number): number => 0.1 + lane * 0.3;
const WAITING = { seen: 110, most: 7, rides: 5, ids: 600_000 };
const HELPER = { ...clothesFor(64), jacket: new THREE.Color(0xc4161c), second: new THREE.Color(0xf2c200), trousers: new THREE.Color(0x1b1f27), style: 1, crew: true };
const smoothstep = (v: number): number => {
  const f = Math.min(1, Math.max(0, v));
  return f * f * (3 - 2 * f);
};
type Someone = Pick<Guest, 'id' | 'kind' | 'lane' | 'speed'> & Partial<Pick<Guest, 'group' | 'fallen'>>;
const edgeOf = (guest: Guest) => (guest.edge?.kind === 'ski' ? guest.edge : null);
/** How far a lift has turned, between two steps. */
export const glide = ({ before, part }: Pick<CloseUp, 'before' | 'part'>, { id, clock }: LiftState): number => {
  const old = before.lifts.get(id) ?? clock;
  return old + (clock - old) * part;
};

/** Somebody on the last meters to a chair: how much they push with their poles, and how many pushes that were. */
export interface Comer {
  poling: number;
  pushes: number;
}
/** How they hold themselves there: they lean into the curve, push when they are slow, and brake at the end. */
export function arriving(who: Comer, glide: GlideIn | null, seconds: number, poles = true): Pick<Stance, 'lean' | 'wedge' | 'poling' | 'stroke' | 'push' | 'climb'> {
  who.poling += ((glide?.pushing && poles ? 1 : 0) - who.poling) * (1 - Math.exp(-seconds * 6));
  if (who.poling > 0.05) who.pushes += seconds / RIDE.climb.beat;
  const beat = (who.pushes % 1) * 2;
  return {
    lean: -Math.atan(glide?.pull ?? 0) * 0.75,
    wedge: glide && !glide.pushing ? Math.min(0.6, Math.max(0, 1 - glide.left / 1.4)) * Math.min(1, glide.speed / 1.5) : 0,
    ...(who.poling > 0.02 ? { poling: who.poling, stroke: beat < 1 ? 1 - (1 - beat) ** 1.7 : (1 + Math.cos((beat - 1) * Math.PI)) / 2, push: { phase: beat, count: 2 + Math.floor(who.pushes), wind: 0, tips: 0.5 }, climb: { wide: 0.3, steep: 0 } } : {}),
  };
}

export class SkierViews {
  readonly group = new THREE.Group();
  private readonly skiing = new Crowd(FIGURES.ski, CROWD.max);
  private readonly standing = new Crowd(FIGURES.stand, CROWD.max);
  private readonly sitting = new Crowd(FIGURES.sit, CROWD.max);
  private readonly sledging = new Crowd(SLEDGER, CROWD.max);
  private readonly boarding = { ride: new Crowd(BOARDERS.ride, CROWD.max), wait: new Crowd(BOARDERS.wait, CROWD.max), carry: new Crowd(BOARDERS.carry, CROWD.max), sit: new Crowd(BOARDERS.sit, CROWD.max) };
  private readonly crowds = [this.skiing, this.standing, this.sitting, this.sledging, ...Object.values(this.boarding)];
  private readonly puffs = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.02, 0),
    new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xdfeaff, emissiveIntensity: 0.35, transparent: true, opacity: 0.75, depthWrite: false }),
    PUFFS,
  );
  private readonly fame = new Fame();
  /** Ski patrol, and everybody they help. */
  readonly patrol: PatrolView;
  readonly school: SchoolView;
  private resort: Resort | null = null;
  private readonly spray: Puff[] = [];
  private readonly last = new Map<number, { x: number; z: number; turn: number }>();
  private time = 0;
  /** How those in the snow close by fell, and everyone's last fall. */
  private readonly falls = new Map<number, { kind: FallKind; side: number }>();
  private readonly fell = new Map<number, FallKind>();
  /** Who skis where on the trail the player is on. */
  private readonly lanes = new TrailLanes();
  /** Who goes to a chair together with the player. */
  private readonly mates = new Map<number, Comer & { glide: GlideIn; goes: boolean; back: number }>();
  private matesAt = 0;
  /** What people in front of lifts wear. */
  private readonly dressed = new Map<number, Look>();
  /** Where each guest was drawn, for clicking on them. */
  readonly drawn = new Map<number, THREE.Vector3>();

  constructor(private readonly terrain: Terrain) {
    mark(this.group, 'moving');
    this.patrol = new PatrolView(terrain);
    this.school = new SchoolView(terrain);
    this.puffs.frustumCulled = false;
    this.puffs.count = 0;
    this.group.add(...this.crowds.flatMap(c => c.meshes), this.puffs, this.fame.group, this.patrol.group, this.school.group);
  }

  /** How steeply the ground falls in the direction someone faces, as an angle. */
  private pitch(x: number, z: number, angle: number): number {
    const [dx, dz] = [Math.sin(angle) * 7, Math.cos(angle) * 7];
    return Math.atan2(this.terrain.height(x - dx, z - dz) - this.terrain.height(x + dx, z + dz), 14);
  }

  update(resort: Resort, lifts: LiftViews, time: number, size: number, close: CloseUp | null = null): void {
    const { terrain } = this;
    const { guests } = resort;
    this.resort = resort;
    const elapsed = Math.max(0, Math.min(0.1, time - this.time));
    this.time = time;
    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const euler = new THREE.Euler(0, 0, 0, 'YXZ');
    const scale = new THREE.Vector3();
    const color = new THREE.Color();
    const position = new THREE.Vector3();
    const inLine = new Map<Guest, number>();
    for (const lift of resort.lifts) lift.queue.forEach((g, i) => inLine.set(g, i));
    this.drawn.clear();
    /** How many already sit on each chair. */
    const taken = new Map<string, number>(close?.taken);
    // Whoever is close enough for details has joints.
    for (const crowd of this.crowds) crowd.begin(size, close !== null);
    this.fame.begin(performance.now() / 1000);
    if (close) this.lanes.begin(close.me ?? null, elapsed);
    else this.lanes.clear();
    if (close?.slope?.use === 'trail') for (const one of close.company.people) this.onTrail(one, close.slope, one.done, close, size, color, matrix, FRIENDS.slice(0, 1), elapsed);
    else if (close?.slope) for (const one of close.company.people) this.together(one, close.slope, one.done, close, size, color, matrix, FRIENDS.slice(0, 1));

    for (const guest of guests) {
      if (guest.hurt || guest.stopped) continue;
      let { x, z } = guest.at;
      let { done } = guest;
      const old = close?.before.guests.get(guest.id);
      if (close && old) {
        [x, z] = [old.x + (x - old.x) * close.part, old.z + (z - old.z) * close.part];
        if (old.edge === guest.edge) done = old.done + (done - old.done) * close.part;
      }
      if (close && guest.doing === 'skiing' && edgeOf(guest) && !guest.bus) {
        const { slope, start } = edgeOf(guest)!;
        if (close.alone && slope.id === close.slope?.id) continue;
        if (slope.use === 'trail') this.onTrail(guest, slope, start + done, close, size, color, matrix, FRIENDS, elapsed);
        else this.together(guest, slope, start + done, close, size, color, matrix, FRIENDS);
        continue;
      }
      const before = this.last.get(guest.id);
      let angle = before?.turn ?? 0;
      let roll = 0;
      let pitch = 0;
      let air = 0;
      let sits = false;
      const { edge } = guest;
      const board = boards(guest);
      if (guest.doing === 'skiing' && edge?.kind === 'ski') {
        const { path, length } = edge.slope;
        const at = edge.start + done;
        const [a, b] = [along(path, at - 16), along(path, at + 16)];
        const run = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const [fx, fz] = [(b.x - a.x) / run, (b.z - a.z) / run];
        const { use } = edge.slope;
        sits = use === 'sledge';
        const trail = use === 'trail';
        const lean = trail ? 0 : sits ? 0.15 : TURNS[guest.kind].lean * (board ? 1.25 : 1);
        // Long, even turns in deep snow.
        const long = use === 'powder' ? 62 : sits ? 70 : TURNS[guest.kind].long * (board ? 1.2 : 1);
        // Wider slopes leave room for wider turns, and people spread out more.
        const wide = trail ? 0 : use === 'powder' ? 4.5 : sits ? 2 : use === 'park' ? 3 : TURNS[guest.kind].wide * Math.min(1.5, edge.slope.width / 36);
        const fade = Math.max(0, Math.min(1, at / 90, (length - at) / 90));
        const phase = (at / long) * Math.PI * 2 + guest.lane * 9;
        const wished = trail ? TRAIL.tracks : (Math.sin(phase) * wide + guest.lane * (sits ? 1.5 : use === 'powder' ? 4 : edge.slope.width / 6)) * fade;
        const { side, drift } = this.past(edge.slope, at, wished, guest.id);
        x -= fz * side;
        z += fx * side;
        // The skis point where the curve goes, turned a bit further as in a real carve.
        const across = Math.cos(phase) * ((wide * Math.PI * 2) / long) * fade * 1.5 + drift;
        angle = Math.atan2(fx - fz * across, fz + fx * across);
        roll = -Math.sin(phase) * lean * fade;
        pitch = this.pitch(x, z, angle);
        const hard = trail ? 0 : use === 'powder' ? 1 : Math.abs(Math.sin(phase));
        if (use === 'park' && guest.kind !== 'beginner') {
          // Off the jump, through the air, and some turn all the way around.
          const spots = parkSpots(length);
          const k = spots.findIndex(s => at > s + 5 && at < s + 5 + JUMP.long);
          if (k >= 0) {
            const f = (at - spots[k] - 5) / JUMP.long;
            const rail = k % 3 === 2;
            air = rail ? 3 : Math.sin(f * Math.PI) * JUMP.high * (0.7 + Math.abs(guest.lane) * 0.4) + 3 * (1 - f);
            if (!rail && (guest.kind === 'expert' || (board && guest.lane > 0))) angle += f * Math.PI * 2 * Math.sign(guest.lane || 1);
            if (rail) angle += Math.PI / 2;
          }
        }
        if (guest.fallen) {
          // Over in a moment, some time in the snow, and slowly up again.
          const since = FALL.seconds - guest.fallen;
          const lying = Math.min(1, since / 0.3) * Math.min(1, guest.fallen / 0.7);
          const way = guest.lane < 0 ? -1 : 1;
          roll = way * lying * 1.4;
          angle += way * Math.min(1, since / 0.5) * lying * 1.3;
          air += lying * 1.3 * size;
          if (elapsed > 0 && since < 0.5) for (let k = 0; k < 2; k++) this.puff(x, z, Math.random() - 0.5, Math.random() - 0.5, size * 1.2);
        } else if (elapsed > 0 && hard > 0.45 && guest.speed > 4 && fade > 0.3 && Math.random() < elapsed * Math.min(3, guest.speed / 4) * 17 * hard) this.puff(x, z, -Math.sign(Math.sin(phase)) * fz, Math.sign(Math.sin(phase)) * fx, size);
      } else if (guest.doing === 'touring' && edge?.kind === 'ski') {
        // Beside the way down, one behind the other.
        const at = edge.slope.length - guest.done;
        const [a, b] = [along(edge.slope.path, at + 12), along(edge.slope.path, at - 12)];
        const run = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const [fx, fz] = [(b.x - a.x) / run, (b.z - a.z) / run];
        x += fz * 22;
        z -= fx * 22;
        angle = Math.atan2(fx, fz) + Math.sin(time * 9 + guest.lane * 5) * 0.12;
        pitch = this.pitch(x, z, angle) * 0.6;
      } else if (guest.doing === 'queuing' && edge?.kind === 'ride') {
        const { bottom } = edge.lift;
        ({ x, z } = resort.walks.inLine(edge.lift, inLine.get(guest) ?? 0));
        const first = resort.walks.inLine(edge.lift, 1);
        const [fx, fz] = [bottom.x - first.x, bottom.z - first.z];
        angle = Math.atan2(fx, fz);
        const line = close && lifts.models.get(edge.lift.id)?.real?.line;
        if (line) {
          // In real size they stand in lanes behind the ticket gates, and leave the first one free for the player.
          const k = inLine.get(guest) ?? 0;
          const at = line.waiting(k);
          const way = before ? Math.hypot(at.x - before.x, at.z - before.z) : 0;
          // Whoever moves up slides there.
          const part = before && way < 9 && way > 0.01 ? Math.min(1, (elapsed * 1.6) / way) : 1;
          ({ x, z } = before && part < 1 ? { x: before.x + (at.x - before.x) * part, z: before.z + (at.z - before.z) * part } : at);
          angle = line.angle + Math.PI / 2;
        }
      } else if (before && Math.hypot(x - before.x, z - before.z) > 0.05) {
        angle = Math.atan2(x - before.x, z - before.z);
      }
      const riding = guest.doing === 'riding' && edge && edge.kind !== 'ski' ? edge : null;
      if (close && !riding) ({ x, z } = goAround({ x, z }));
      const seat = riding && lifts.models.get(riding.lift.id)?.seat(done, riding.kind === 'down', close ? glide(close, riding.lift as LiftState) : (riding.lift as LiftState).clock, taken);
      if (seat) {
        position.copy(seat.at);
        [angle, pitch, roll] = [seat.turn, 0, seat.sway];
      } else position.set(x * SCALE, (terrain.height(x, z) + (close ? ABOVE.close + 0.04 : 1.8) + air) * SCALE, z * SCALE);
      this.last.set(guest.id, { x, z, turn: angle });
      // Inside a cabin, a bus or a restaurant.
      if (guest.doing === 'eating' || guest.bus || (riding?.lift.type === 'gondola' && !close)) continue;
      // From close by, nobody sits inside somebody else.
      if (close && seat?.full) continue;
      if (close && (seat || guest.doing === 'queuing') && Math.hypot(position.x / SCALE - close.at.x, position.z / SCALE - close.at.z) < JOINTED) {
        // The same body and size as the player has.
        const place = seat ?? { at: position, turn: angle, sway: 0, sits: false };
        const floor = seat?.floor ?? (edge && edge.kind === 'ride' ? lifts.models.get(edge.lift.id)?.real?.floor({ x: position.x / SCALE, z: position.z / SCALE }) : null) ?? terrain.height(position.x / SCALE, position.z / SCALE) + ABOVE.close;
        const steep = seat && riding ? Math.atan2(riding.lift.rise, riding.lift.length) : 0;
        close.riders.add(aboard(place, floor, steep), { gear: board ? 'board' : 'skis', low: 0.05, lean: 0, time: close.clock + guest.lane * 9, sit: seat?.sit ?? 0, rest: seat?.rest, ...(seat?.inside ? { lost: [true, true] } : {}) }, dress(guest));
        if (famous(guest)) this.fame.star(place.at, guest.id, (seat?.sits ? 1.7 : 2.5) * LIFE, 0.25 * LIFE);
        continue;
      }
      const drawn = seat ? Math.min(size, seat.sits ? seat.size : size) : size;
      matrix.compose(position, turn.setFromEuler(euler.set(pitch, angle, roll)), scale.setScalar(drawn));
      const crowd = sits ? this.sledging
        : board ? this.boarding[seat?.sits ? 'sit' : guest.doing === 'skiing' ? 'ride' : seat || guest.doing === 'queuing' ? 'wait' : 'carry']
        : seat?.sits ? this.sitting : guest.doing === 'skiing' ? this.skiing : this.standing;
      crowd.add(matrix, ...outfit(guest, GUESTS[guest.kind].color, color, guest.id));
      if (!close && famous(guest)) this.fame.mark(position, guest.id, drawn);
      if (size > 0.1) this.drawn.set(guest.id, position.clone());
    }
    if (this.last.size > guests.length + 200) {
      const here = new Set(guests.map(g => g.id));
      for (const id of this.last.keys()) if (!here.has(id)) this.last.delete(id);
    }
    if (close) {
      if (!close.joins) this.mates.clear();
      for (const lift of resort.lifts) this.boardingAt(lift, lifts, close, taken);
      this.matesAt = close.clock;
    }
    this.patrol.update(resort, lifts, size, close, taken, this.drawn, this.last);
    this.school.update(resort, lifts, size, close, taken);
    for (const crowd of this.crowds) crowd.end();
    this.fame.end();
    this.updateSpray(elapsed, size);
  }

  /** Who waits in front of a lift close by and gets on, and somebody in a red jacket who looks after them. The more guests take the lift, the longer the line. */
  private boardingAt(lift: LiftState, lifts: LiftViews, close: CloseUp, taken: Map<string, number>): void {
    const real = lifts.models.get(lift.id)?.real;
    if (!real || Math.hypot(lift.bottom.x - close.at.x, lift.bottom.z - close.at.z) > WAITING.seen) return;
    const clock = glide(close, lift);
    const { helper, line } = real;
    close.riders.pose(helper.matrix, walk('standing', close.clock, 0, (lift.id * 0.37) % 1), HELPER);
    const busy = this.resort!.guests.filter(g => g.doing === 'riding' && g.edge?.kind === 'ride' && g.edge.lift.id === lift.id).length;
    if (busy === 0 || lift.broken !== null) return;
    const lanes = HALL.lanes[lift.type] - 1;
    const beside = Math.min(lanes, lift.type === 'button' ? 1 : 2);
    const many = Math.max(2, Math.min(WAITING.most - lift.queue.length, 2 + Math.ceil(busy / 5)));
    const joins = close.joins?.lift === lift.id ? close.joins : null;
    for (const { even, chairs, id } of real.coming(clock, many, WAITING.rides)) {
      const together = joins !== null && Math.abs(even - joins.even) < real.spacing / 2;
      for (let k = 0; k < beside; k++) {
        const who = WAITING.ids + lift.id * 1000 + ((((id * 2 + k) % 500) + 500) % 500);
        // Not every seat is taken.
        if ((who * 7919) % 10 < 2) continue;
        const seat = lifts.models.get(lift.id)!.seat(even, false, clock, taken);
        if (seat.full) continue;
        const spot = { x: seat.at.x / SCALE, z: seat.at.z / SCALE };
        let look = this.dressed.get(who);
        if (!look) this.dressed.set(who, (look = clothesFor(who)));
        if (together && chairs > 0) {
          this.along(who, real, 1 + k, spot, joins.left, close, look);
          continue;
        }
        const waits = chairs > 0 ? waitingAt(line, 1 + k, chairs, many, spot, real.go) : null;
        if (waits) {
          const [dx, dz] = [Math.sin(waits.turn), Math.cos(waits.turn)];
          const steep = Math.atan2(real.floor({ x: waits.x + dx, z: waits.z + dz }) - real.floor({ x: waits.x - dx, z: waits.z - dz }), 2);
          const at = new THREE.Vector3(waits.x, 0, waits.z).multiplyScalar(SCALE);
          close.riders.add(aboard({ at, turn: waits.turn, sway: 0, sits: false }, real.floor(waits), steep), { gear: 'skis', low: 0.04 + waits.moves * 0.12, lean: 0, time: close.clock + who, glance: waits.moves > 0.05 ? 0 : Math.sin(close.clock * 0.3 + who) ** 3 * 0.8 }, look);
        } else close.riders.add(aboard(seat, seat.floor ?? real.floor(spot), 0), { gear: 'skis', low: 0.05, lean: 0, time: close.clock + who, sit: seat.sit ?? 0, rest: seat.rest, ...(seat.inside ? { lost: [true, true] } : {}) }, look);
      }
    }
  }

  /** Somebody who waits for the same chair as the player: they leave the front of their lane so that they arrive together, side by side. */
  private along(who: number, real: RealLift, lane: number, spot: { x: number; z: number }, left: number, close: CloseUp, look: Look): void {
    let mate = this.mates.get(who);
    if (!mate) this.mates.set(who, (mate = { glide: new GlideIn(firstIn(real.line, lane), spot, real.line.angle), goes: false, poling: 0, pushes: 0, back: 0 }));
    const { glide } = mate;
    const seconds = Math.min(0.1, Math.max(0, close.clock - this.matesAt));
    mate.goes ||= left <= glide.seconds - later(lane);
    const { x, z } = glide.step(mate.goes ? seconds : 0);
    mate.back += ((mate.goes && glide.left < 0.9 ? 1 : 0) - mate.back) * (1 - Math.exp(-seconds * 5));
    const [dx, dz] = [Math.sin(glide.turn), Math.cos(glide.turn)];
    const steep = Math.atan2(real.floor({ x: x + dx, z: z + dz }) - real.floor({ x: x - dx, z: z - dz }), 2);
    const at = new THREE.Vector3(x, 0, z).multiplyScalar(SCALE);
    close.riders.add(aboard({ at, turn: glide.turn, sway: 0, sits: false }, real.floor({ x, z }), steep), { gear: 'skis', low: 0.05 + Math.min(1, Math.abs(glide.pull) * 2) * 0.14, time: close.clock + who, glance: mate.back, ...arriving(mate, mate.goes ? glide : null, seconds) }, look);
  }

  /** Around anybody who stands or lies on a slope: how far to the side someone skis there, and how much that changes with each meter. */
  private past(slope: Slope, at: number, side: number, id: number): { side: number; drift: number } {
    const { patrol } = this.resort!;
    const [spots, left, { width }] = [this.resort!.spotsOn(slope.id), patrol.gone.get(id), slope];
    if (spots.length === 0 && !left) return { side, drift: 0 };
    const way = (meters: number) => back(left, slope, meters, keepClear(spots, meters, side, width));
    return { side: way(at), drift: (way(at + 2) - way(at - 2)) / 4 };
  }

  /** A guest and the people they came with, making real turns. */
  private together(guest: Someone, slope: Slope, start: number, close: CloseUp, size: number, color: THREE.Color, matrix: THREE.Matrix4, friends: number[][]): void {
    const { terrain } = this;
    const { path, length, use } = slope;
    const width = 'width' in slope ? (slope as SlopeState).width : 24;
    const sledge = use === 'sledge';
    const alone = sledge || use === 'park' || use === 'powder' || guest.fallen;
    for (const [i, [behind, aside]] of (alone ? friends.slice(0, 1) : friends).entries()) {
      const at = start - behind * (0.8 + Math.abs(guest.lane) * 0.5);
      if (at < 4 || at > length) continue;
      const id = guest.id * 5 + i;
      const own = ((id * 0.61803) % 1) * 2 - 1;
      const board = !sledge && (i === 0 ? boards(guest) : id % 4 === 0);
      const turns = TURNS[guest.kind];
      const long = (sledge ? 70 : turns.long * (board ? 1.2 : 1)) * REAL.long * (1 + own * 0.12);
      const wide = sledge ? 0.8 : use === 'powder' ? 3 : use === 'park' ? 2 : turns.wide * REAL.wide * Math.min(1.3, width / 40);
      const fade = Math.max(0, Math.min(1, at / 40, (length - at) / 40));
      const phase = (at / long) * Math.PI * 2 + id * 2.4;
      const room = Math.max(0, width / 2 - wide - 3);
      const lane = sledge || use === 'park' ? guest.lane : Math.max(-room, Math.min(room, own * room * 0.9 + aside * 0.4));
      let side = (Math.sin(phase) * wide + lane) * fade;
      let up = 0;
      const spots = use === 'park' ? parkSpots(length) : [];
      const k = spots.findIndex(s => at > s - 40 && at < s + 7 + JUMP.long);
      const rail = k % 3 === 2;
      if (k >= 0 && (rail || guest.kind === 'beginner')) {
        // Everyone slides over the box of a rail, and beginners go around the jumps.
        const ahead = at - spots[k];
        const there = smoothstep((ahead + 40) / 26) * (1 - smoothstep((ahead - 9) / 22));
        side += ((rail ? -RIDE.rails[0].aside : guest.lane < 0 ? -11 : 11) - side) * there;
        if (rail) up = rampAt({ x: 0, z: 0, dx: 0, dz: 1, rail }, { x: RIDE.rails[0].aside, z: ahead });
      }
      const clear = this.past(slope, at, side, guest.id);
      side = clear.side;
      const [a, b] = [along(path, at - 9), along(path, at + 9)];
      const run = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const [fx, fz] = [(b.x - a.x) / run, (b.z - a.z) / run];
      const middle = along(path, at);
      const [x, z] = [middle.x - fz * side, middle.z + fx * side];
      // Nobody crosses a slope while there is a race on it.
      if (close.alone && close.slope && closest(close.slope.path, { x, z }).away < close.slope.width / 2 + 5) continue;
      const away = Math.hypot(x - close.at.x, z - close.at.z);
      if (i === 0) this.last.set(guest.id, { x, z, turn: this.last.get(guest.id)?.turn ?? 0 });
      const across = Math.cos(phase) * ((wide * Math.PI * 2) / long) * fade + clear.drift;
      let angle = Math.atan2(fx - fz * across, fz + fx * across);
      let lean = -Math.sin(phase) * turns.lean * (board ? 1.1 : 1) * fade;
      let carve = carveAt(phase, fade * (board ? 0.9 : 1), guest.kind);
      let air = 0;
      if (k >= 0 && !rail && guest.kind !== 'beginner') {
        const past = at - spots[k] - 7;
        const jump = { x: 0, z: 0, dx: 0, dz: 1, tilt: parkThings(path, terrain)[k].tilt };
        up = past < 0 ? rampAt(jump, { x: -side, z: past + 7 - 0.3 }) : rampAt(jump, { x: -side, z: 6.7 }) * (1 - past / JUMP.long) + Math.sin((past / JUMP.long) * Math.PI) * 4;
        if (past > 0) {
          [air, lean] = [Math.sin((past / JUMP.long) * Math.PI), 0];
          carve = carveAt(0, 0, guest.kind);
          if (guest.kind === 'expert') angle += (past / JUMP.long) * Math.PI * 2 * Math.sign(guest.lane || 1);
        }
      }
      const position = new THREE.Vector3(x, terrain.height(x, z) + ABOVE.close + up, z);
      const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(up > 0.3 ? 0 : this.pitch(x, z, angle), angle, 0, 'YXZ'));
      let lying: Partial<Stance> = {};
      if (guest.fallen) {
        lying = this.lie(guest, id, pickFall.bind(null, use === 'park' ? 'landing' : 'person', guest.kind === 'beginner' ? 6 : 20, board || sledge), own, angle, position, turn);
        if (guest.fallen > FALL.seconds * 0.6 && !sledge) close.spray(x, z, own, -own, 14);
      } else this.falls.delete(id);
      position.multiplyScalar(SCALE);
      if (away < JOINTED) close.people.push({ id: guest.id, x, z });
      if (sledge || away > JOINTED) {
        matrix.compose(position, turn, new THREE.Vector3(size, size, size));
        (sledge ? this.sledging : board ? this.boarding.ride : this.skiing).add(matrix, ...outfit(guest, GUESTS[guest.kind].color, color, id, i));
        continue;
      }
      matrix.compose(position, turn, new THREE.Vector3(LIFE, LIFE, LIFE));
      const look = dress(guest, i);
      const joints = close.riders.add(matrix, { gear: board ? 'board' : 'skis', low: guest.kind === 'expert' ? 0.35 : guest.kind === 'regular' ? 0.18 : 0.06, lean: carve.lean, carve, bank: up > 0.3 ? 0 : (terrain.height(x + Math.cos(angle), z - Math.sin(angle)) - terrain.height(x - Math.cos(angle), z + Math.sin(angle))) / 2, wedge: guest.kind === 'beginner' && !board ? 0.8 : 0, air, time: close.clock + own * 9, ...lying, ...(guest.fallen ? { carve: undefined, lean: 0 } : {}) }, look);
      if (i === 0 && famous(guest)) this.fame.star(position, guest.id, 2.5 * LIFE, 0.25 * LIFE);
      else if (famous(guest)) this.fame.photographer(chestOf(matrix, joints, look.size), id, 0.8 * LIFE);
      const hard = Math.abs(Math.sin(phase)) * turns.lean;
      if (hard > 0.12 && guest.speed > 4 && !air && !guest.fallen) close.spray(x, z, -Math.sign(lean) * fz, Math.sign(lean) * fx, guest.speed * hard * 2);
    }
  }

  /** Someone in the snow. Moves them there, and returns how they lie. */
  private lie(guest: Someone, id: number, pickOne: (luck: number, last: FallKind | null) => FallKind, own: number, angle: number, position: THREE.Vector3, turn: THREE.Quaternion): Partial<Stance> {
    const { terrain } = this;
    const { x, z } = position;
    // Everyone falls in their own way, and differently the next time.
    let fall = this.falls.get(id);
    if (!fall) this.falls.set(id, (fall = { kind: pickOne(Math.random(), this.fell.get(id) ?? null), side: own < 0 ? -1 : 1 }));
    this.fell.set(id, fall.kind);
    const part = Math.min(1, Math.max(0, 1 - guest.fallen! / FALL.seconds));
    const [east, south] = [(terrain.height(x + 1, z) - terrain.height(x - 1, z)) / 2, (terrain.height(x, z + 1) - terrain.height(x, z - 1)) / 2];
    const pose = fallPose(fall.kind, part, fall.side, angle, new THREE.Vector3(-east, 1, -south).normalize(), LIFE / SCALE);
    const much = Math.min(1, part / 0.06, (1 - part) / 0.08);
    turn.slerp(pose.turn, much);
    position.addScaledVector(pose.offset, much);
    return pose.stance;
  }

  /** The same on a cross-country trail: one behind the other in the tracks, and around someone slower. */
  private onTrail(guest: Someone, slope: Slope, start: number, close: CloseUp, size: number, color: THREE.Color, matrix: THREE.Matrix4, friends: number[][], elapsed: number): void {
    const { terrain, lanes } = this;
    const { path, length } = slope;
    const here = slope.id === close.slope?.id;
    const speed = guest.fallen ? 0 : guest.speed;
    for (const [i, [behind]] of (guest.fallen ? friends.slice(0, 1) : friends).entries()) {
      const id = guest.id * 5 + i;
      const own = ((id * 0.61803) % 1) * 2 - 1;
      const at = (((start - behind) % length) + length) % length;
      const ahead = (meters: number) => along(path, (at + meters + length) % length);
      const [a, b, middle] = [ahead(-6), ahead(6), ahead(0)];
      const away = Math.hypot(middle.x - close.at.x, middle.z - close.at.z);
      const { aside, drift } = here ? lanes.step(id, at, speed, tight(ahead), length, elapsed) : { aside: TRAIL.tracks, drift: 0 };
      const run = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const [fx, fz] = [(b.x - a.x) / run, (b.z - a.z) / run];
      const { x, z } = beside(ahead, aside);
      // Nobody crosses a slope while there is a race on it.
      if (close.alone && close.slope && closest(close.slope.path, { x, z }).away < close.slope.width / 2 + 5) continue;
      // The skis point where they go, also from one lane to the other.
      const angle = Math.atan2(fx, fz) - Math.atan2(drift, Math.max(1.5, speed));
      const position = new THREE.Vector3(x, terrain.height(x, z) + ABOVE.close, z);
      const pitch = this.pitch(x, z, angle);
      const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, angle, 0, 'YXZ'));
      let lying: Partial<Stance> = {};
      if (guest.fallen) lying = this.lie(guest, id, pickFall.bind(null, 'person', 6, false), own, angle, position, turn);
      else this.falls.delete(id);
      position.multiplyScalar(SCALE);
      if (away < JOINTED) close.people.push(here ? { id, x, z, at, aside, speed } : { id, x, z });
      if (away > JOINTED) {
        this.skiing.add(matrix.compose(position, turn, new THREE.Vector3(size, size, size)), ...outfit(guest, GUESTS[guest.kind].color, color, id, i));
        continue;
      }
      // Up with the legs, down in a tuck, and some use only their arms on the flat.
      const down = Math.min(1, Math.max(0, (pitch - 0.02) / 0.03));
      const flat = id % 3 === 0 && guest.kind !== 'beginner' ? Math.min(1, Math.max(0, (pitch + 0.03) / 0.02)) * (1 - down) : 0;
      const beat = close.clock / (STRIDE.beat * (guest.kind === 'beginner' ? 1.35 : 1.12)) + own * 40;
      const bend = Math.atan2(Math.sin(Math.atan2(ahead(8).x - middle.x, ahead(8).z - middle.z) - Math.atan2(middle.x - ahead(-8).x, middle.z - ahead(-8).z)), 1) / 8;
      matrix.compose(position, turn, new THREE.Vector3(LIFE, LIFE, LIFE));
      close.riders.add(matrix, {
        gear: 'nordic', low: down * (guest.kind === 'beginner' ? 0.3 : 0.75), lean: Math.max(-0.35, Math.min(0.35, (-bend * speed * speed) / 9.8)), time: close.clock + own * 9,
        stride: { ...strideAt(beat), much: (1 - down) * Math.min(1, speed / 2) * (guest.kind === 'beginner' ? 0.75 : 1) }, poling: flat * Math.min(1, speed / 2), push: { phase: strideAt(beat * 0.7).phase, count: 1, wind: 0, tips: 0 }, ...lying,
        ...(guest.fallen ? { lean: 0, low: 0, poling: 0 } : {}),
      }, nordic(dress(guest, i)));
    }
  }

  private puff(x: number, z: number, outX: number, outZ: number, size: number): void {
    if (this.spray.length >= PUFFS) return;
    const spread = () => (Math.random() - 0.5) * 0.1;
    this.spray.push({
      at: new THREE.Vector3(x * SCALE + spread() * size, (this.terrain.height(x, z) + 3) * SCALE, z * SCALE + spread() * size),
      drift: new THREE.Vector3(-outX * 0.12 + spread(), 0.1 + Math.random() * 0.08, -outZ * 0.12 + spread()).multiplyScalar(size),
      age: 0,
    });
  }

  private updateSpray(elapsed: number, size: number): void {
    const matrix = new THREE.Matrix4();
    for (const puff of this.spray) {
      puff.age += elapsed;
      puff.at.addScaledVector(puff.drift, elapsed);
      puff.drift.y -= 0.35 * size * elapsed;
    }
    for (let i = this.spray.length - 1; i >= 0; i--) if (this.spray[i].age > PUFF_LIFE) this.spray.splice(i, 1);
    this.spray.forEach((puff, i) => {
      const s = size * (0.35 + Math.sin((puff.age / PUFF_LIFE) * Math.PI) * 0.75);
      this.puffs.setMatrixAt(i, matrix.makeScale(s, s, s).setPosition(puff.at));
    });
    this.puffs.count = this.spray.length;
    this.puffs.instanceMatrix.needsUpdate = true;
  }
}
