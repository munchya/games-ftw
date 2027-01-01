import * as THREE from 'three';
import { type Carve, MOST } from './carving';
import { nordicPose } from './nordic';

type Vec = THREE.Vector3;
const vec = (x = 0, y = 0, z = 0): Vec => new THREE.Vector3(x, y, z);

/** How someone holds themselves. Everything is measured in meters and radians; they face +z and stand on 0. */
export interface Stance {
  gear: 'skis' | 'board' | 'nordic';
  /** On a cross-country trail: from 0 to 1 a leg pushes, and up to 2 they glide. Which leg that is, 1 for the right one, and how much of this pose they are in, 0 to 1. */
  stride?: { phase: number; side: -1 | 1; much: number };
  /** 0 is upright, 1 is a racing tuck. */
  low: number;
  /** How far they lean into the turn, as an angle. Positive is to the right. */
  lean: number;
  /** 0 to 1: skis pushed apart into a wedge, as beginners do. */
  wedge?: number;
  /** 0 to 1: arms out and knees pulled up, in the air. */
  air?: number;
  /** Pushing with both poles: how far the arms are back, 0 to 1, and how much of this pose they are in. */
  stroke?: number;
  poling?: number;
  /** Which part of the push it is, which push, how deep the crouch before it is, and where the pole tips are ahead of the feet. */
  push?: { phase: number; count: number; wind: number; tips: number };
  /** Skating up a hill: how wide the tips are apart, 0 to 1, and how steep it is, as an angle. */
  climb?: { wide: number; steep: number };
  /** Looking over a shoulder, as an angle: positive is to the left. */
  glance?: number;
  /** A clock for small movements. */
  time?: number;
  /** 0 to 1: arms and legs thrown about in a fall, and how far that fall is. */
  flail?: number;
  fall?: number;
  /** Where the feet are instead of below the body, and which way the skis point there. */
  legs?: { set: number; at: THREE.Vector3; turn: THREE.Quaternion };
  /** 0 to 1: a hand on the ski or the edge of the board, sitting on a chairlift, and both arms up on the podium, without skis and poles. */
  grab?: number;
  sit?: number;
  /** Skis of somebody on a chair that still touch the snow: how far it lifts the feet, and how it tips the skis up, as an angle. */
  rest?: { lift: number; pitch: number };
  cheer?: number;
  /** How much the snow rises toward their left, in meters for each meter: across a hill one side is higher. */
  bank?: number;
  /** The movement of a turn. `lean` is that of its legs. */
  carve?: Carve;
  /** Skis that came off, by foot: left, right. */
  lost?: readonly boolean[];
}

/** Where everything on a person is, in meters around the point they stand on. Two of each: right, then left. */
export interface Joints extends Back {
  sockets: Vec[];
  knees: Vec[];
  /** Where the boots end. */
  ankles: Vec[];
  shoulders: Vec[];
  elbows: Vec[];
  /** The middle of each fist. */
  hands: Vec[];
  /** Toward the top of the pole in each hand. */
  grips: (Vec | null)[];
  /** Where the soles are. */
  feet: Place[];
  /** Where the skis are, if not flat under the boots. */
  planks?: Place[];
  /** Which skis they have on. */
  skis: boolean[];
  board: Place | null;
  /** The middle of the head. */
  head: Vec;
  look: THREE.Quaternion;
  /** How large the head is next to that of adults, for children. */
  skull?: number;
}
export interface Place {
  at: Vec;
  turn: THREE.Quaternion;
}
/** The upper body: where the hips are, how it is turned there, and how rounded the back is, 0 to 1. */
export interface Back {
  hip: Vec;
  body: THREE.Quaternion;
  curl: number;
}

const ACROSS = vec(1, 0, 0);
const UP = vec(0, 1, 0);
const THIGH = 0.45;
/** Only down to the top of the boot. */
const SHIN = 0.32;
const ARM = 0.3;
const FOREARM = 0.29;
/** From the fist to the tip. */
const POLE = 1.13;
/** Half of what is under a foot, and how deep its lower edge cuts into the snow. */
const EDGE = { skis: 0.034, board: 0.126, deep: 0.01 };

/** How far a completely rounded back turns the shoulders forward, and the part of the back that bends. */
export const CURL = 1.05;
export const SPINE = 0.44;
/** Moves a point of the upright upper body to where a completely rounded back has it. Returns how far it turned. */
export function rounded(p: Vec): number {
  const turn = (Math.min(SPINE, Math.max(0, p.y)) / SPINE) * CURL;
  const [sin, cos, r, above] = [Math.sin(turn), Math.cos(turn), SPINE / CURL, p.y - Math.min(SPINE, Math.max(0, p.y))];
  p.set(p.x, r * sin + above * cos - p.z * sin, r * (1 - cos) + above * sin + p.z * cos);
  return turn;
}
/** A place on the upper body, which follows the back. */
export function onBack({ hip, body, curl }: Back, x: number, y: number, z: number): Vec {
  const bent = vec(x, y, z);
  rounded(bent);
  return vec(x, y, z).lerp(bent, curl).applyQuaternion(body).add(hip);
}
/** What to add to `p` so that it is no farther than this from `from`. */
export function within(p: Vec, from: Vec, far: number): Vec {
  const way = p.clone().sub(from);
  const over = way.length() - far + 0.003;
  return over > 0 ? way.setLength(-over) : vec();
}

/** Meters between two straight things, each from one end to the other. */
export function apartFrom(a: Vec, b: Vec, c: Vec, d: Vec): number {
  const [u, v, w] = [b.clone().sub(a), d.clone().sub(c), a.clone().sub(c)];
  const [uu, uv, vv, uw, vw] = [u.dot(u), u.dot(v), v.dot(v), u.dot(w), v.dot(w)];
  const part = (x: number) => Math.min(1, Math.max(0, x));
  const flat = uu * vv - uv * uv;
  let t = flat > 1e-9 ? part((uv * vw - vv * uw) / flat) : 0;
  const k = part((uv * t + vw) / (vv || 1));
  t = part((uv * k - uw) / (uu || 1));
  return w.addScaledVector(u, t).addScaledVector(v, -k).length();
}

/** Where all joints are for a stance. They face +z and stand on 0. */
export const solve = (stance: Stance): Joints => (stance.gear === 'nordic' ? nordicPose(stance) : slopePose(stance));

function slopePose({ gear, low, lean, wedge = 0, air = 0, time = 0, stroke = 0, poling = 0, push, flail = 0, fall = 0, legs, lost, grab = 0, sit = 0, rest, cheer = 0, carve, bank = 0, climb, glance = 0 }: Stance): Joints {
  const vee = (climb?.wide ?? 0) * poling;
  const { phase, count, wind, tips } = push ?? { phase: 2, count: 0, wind: 0, tips: 0 };
  // Up on the toes with the arms in front, then folded over the poles.
  low += (0.12 + stroke * 0.5 + wind * 0.45 - low) * poling;
  const fold = (0.24 + stroke * 0.2 + wind * 0.06) * poling;
  const swing = Math.sin(Math.min(1, phase / 2) * Math.PI) * poling;
  // The first push throws both heels up behind the racer; after that one leg after the other pushes, like skating.
  const hop = count === 1 ? Math.sin(Math.min(1, phase / 1.5) * Math.PI) * poling : 0;
  const skate = count > 1 ? swing : 0;
  const kicker = count % 2 ? 1 : -1;
  // To the right is -x for someone who faces +z.
  const [sin, cos] = [Math.sin(lean), Math.cos(lean)];
  const onBoard = gear === 'board';
  const breath = Math.sin(time * 5.2) * 0.012 * (1 - low) * (carve ? 0.25 : 1);
  const high = 0.92 - low * (onBoard ? 0.4 : 0.36) + (carve ? carve.flex * 0.06 : -Math.abs(lean) * 0.14) - air * 0.16 - grab * 0.2 + breath + cheer * Math.abs(Math.sin(time * 5.5)) * 0.05;
  /** How far everything on the feet has swung out from the line. */
  const swung = vec(carve?.feet ?? 0, 0, 0);
  // On a board everything is turned sideways: the feet are along it, and the chest looks across.
  const spin = onBoard ? 1.12 * (1 - sit * 0.75) : 0;
  const around = new THREE.Quaternion().setFromAxisAngle(UP, spin);
  const side = vec(1, 0, 0).applyQuaternion(around);
  const front = vec(0, 0, 1).applyQuaternion(around);
  // Edges count from the snow, not from the horizon: in a turn they stand on it just as much to both sides of a hill. Going across it, the upper edges hold.
  const slant = Math.atan(bank);
  const rolled = lean * 1.05 + slant * THREE.MathUtils.smoothstep(Math.abs(lean), 0.04, 0.4);
  const tilt = new THREE.Quaternion().setFromAxisAngle(vec(0, 0, 1), onBoard ? rolled : lean);
  /** How high the middle of a ski or board is, so that its lower edge is in the snow. */
  const raised = (roll: number) => {
    const angle = Math.abs(roll - slant);
    return (Math.sin(angle) * EDGE[onBoard ? 'board' : 'skis'] * Math.cos(slant) - EDGE.deep * Math.min(1, angle / 0.3)) * (1 - air) * (1 - sit);
  };
  /** In a wedge skis stand on their inside edges. */
  const wedged = (s: number) => s * wedge * 0.2;

  const feet = [-1, 1].map(s => {
    if (onBoard) return vec(0, 0.02, s * 0.26 + sit * 0.36).applyQuaternion(tilt).add(swung).add(vec(0, bank * swung.x + raised(rolled), 0));
    // The inner ski is a bit ahead, and the inner leg is bent more.
    const apart = 0.13 + low * 0.03 + Math.abs(lean) * 0.07 + wedge * 0.17;
    const foot = vec(s * apart, 0, -s * lean * 0.14);
    foot.y = raised(rolled + wedged(s)) + hop * 0.12;
    foot.z -= hop * 0.24;
    if (sit) foot.lerp(vec(s * 0.13, 0.05 + Math.sin(time * 1.3 + s) * 0.015 * (rest?.lift ? 0 : 1), 0.36), sit);
    // The tails must not cross.
    foot.x += s * vee * 0.16;
    foot.z += vee * 0.05;
    if (s === kicker) foot.add(vec(s * 0.24 * skate, 0.09 * skate * Math.min(1, phase), -0.26 * skate));
    foot.add(swung);
    foot.y += bank * foot.x;
    return foot;
  });
  const hip = vec(carve ? -carve.hips : -sin * high * 0.86, 0.1 + (carve ? Math.cos(carve.flex * MOST) : cos) * high, 0).addScaledVector(front, (onBoard ? -0.09 - low * 0.15 : -0.12 - low * 0.18) + hop * 0.12);
  hip.x -= kicker * skate * 0.07;
  if (sit) hip.lerp(vec(0, 0.55, -0.1), sit);
  // They stand upright on the hill, not at a right angle to it.
  if (climb) hip.z += Math.sin(climb.steep) * 0.62 * poling;
  // The upper body stays more upright than the legs, and looks downhill. Folding forward is shared: the hips tip a part of it, and the back rounds for the rest.
  const upright = (1 - cheer * 0.95) * (1 - sit * 0.9);
  const bend = (0.42 + low * 0.74 - air * 0.12 + fold + grab * 0.3) * upright;
  const tip = (onBoard ? 0.14 + low * 0.36 + grab * 0.25 : 0.2 + low * 0.5 + fold * 0.7 + grab * 0.2) * upright;
  const curl = Math.min(1, Math.max(0, ((onBoard ? 0.2 : 0.24) + low * (onBoard ? 0.5 : 0.54) - air * 0.1 + fold * 0.3 + grab * 0.3) * upright + sit * 0.15));
  const facing = new THREE.Quaternion().setFromAxisAngle(vec(0, 0, 1), carve ? lean - carve.upright : lean * 0.42).multiply(new THREE.Quaternion().setFromAxisAngle(UP, spin + (carve ? carve.counter * (onBoard ? 0.4 : 1) : lean * 0.22) + glance * 0.3));
  const tipped = (angle: number) => facing.clone().multiply(new THREE.Quaternion().setFromAxisAngle(ACROSS, angle));
  const body = tipped(tip + (climb?.steep ?? 0) * 0.75 * poling);
  const on = (x: number, y: number, z: number) => onBack({ hip, body, curl }, x, y, z);
  /** Hands are held out from the shoulders. */
  const held = tipped(bend);
  const chest = on(0, 0.42, 0);
  const reach = (x: number, y: number, z: number) => vec(x, y - 0.42, z).applyQuaternion(held).add(chest);

  const j: Joints = { hip, body, curl, sockets: [], knees: [], ankles: [], shoulders: [], elbows: [], hands: [], grips: [], feet: [], board: null, skis: [-1, 1].map((_, i) => !onBoard && !cheer && !lost?.[i]), head: hip, look: body };
  [-1, 1].forEach((s, i) => {
    const foot = feet[i];
    const edge = new THREE.Quaternion().setFromAxisAngle(vec(0, 0, 1), rolled + (onBoard ? 0 : wedged(s)));
    const yaw = new THREE.Quaternion().setFromAxisAngle(UP, onBoard ? Math.PI / 2 - s * 0.16 : -s * wedge * 0.3 + s * vee * 0.42 + (s === kicker ? s * skate * 0.42 * (1 - vee * 0.7) : 0));
    const stand = edge.clone().multiply(yaw);
    if (hop > 0) stand.multiply(new THREE.Quaternion().setFromAxisAngle(vec(1, 0, 0), hop * 0.13));
    if (legs) {
      foot.lerp(legs.at.clone().add(onBoard ? foot : vec(s * 0.15, 0, 0)), legs.set);
      stand.slerp(legs.turn.clone().multiply(yaw), legs.set);
    }
    // Each leg goes its own way.
    const wild = (n: number) => Math.sin(fall * (23 + n * 5) + s * (1.3 + n) + n * 2.1) * flail;
    if (flail > 0 && !onBoard) {
      foot.add(vec(s * (0.08 * flail + wild(1) * 0.08), Math.abs(wild(2)) * 0.13, wild(3) * 0.2));
      stand.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(wild(4) * 0.35, wild(5) * 0.5, wild(6) * 0.3)));
    }
    if (sit && rest) {
      foot.y += (rest.lift + Math.tan(rest.pitch) * (foot.z - 0.36)) * sit;
      stand.premultiply(new THREE.Quaternion().setFromAxisAngle(ACROSS, -rest.pitch * sit));
    }
    const ankle = vec(0, 0.32, onBoard ? 0.01 : 0.03).applyQuaternion(stand).add(foot);
    // Sideways on a board, the front foot belongs to the other side of the body.
    const socket = on((onBoard ? -s : s) * 0.082, -0.075, 0);
    // Nobody's leg gets longer: a foot that is too far away comes along.
    const short = within(ankle, socket, THIGH + SHIN);
    foot.add(short);
    ankle.add(short);
    const knee = between(socket, ankle, THIGH, SHIN, front.clone().addScaledVector(onBoard ? vec(0, 0, 1) : side, s * (onBoard ? 0.3 : 0.12 - wedge * 0.5)).addScaledVector(UP, onBoard ? sit * 3 : 0).add(vec(carve && !onBoard ? -lean * 0.55 : 0, 0, 0)));
    j.feet.push({ at: foot, turn: stand });
    j.sockets.push(socket);
    j.knees.push(knee);
    j.ankles.push(ankle);

    const shoulder = on(s * 0.2, 0.42, 0);
    const wave = Math.sin(time * 3.1 + s) * 0.02;
    const hand = onBoard
      // Arms out for balance.
      ? reach(s * (0.52 + air * 0.12), 0.24 + s * lean * 0.18 + wave + air * 0.18, 0.16 + low * 0.1)
      : reach(s * (0.42 - low * 0.32 + air * 0.2), 0.2 + low * 0.4 + wave + air * 0.12 - s * lean * (carve ? 0 : 0.06), 0.4 + low * 0.03 - air * 0.12);
    // On edges that bite, the inside hand nearly touches the snow.
    const drag = !onBoard && carve?.cut && Math.sign(lean) === -s ? carve.cut * Math.min(1, Math.abs(lean) / 0.7) : 0;
    if (drag > 0) hand.lerp(vec(shoulder.x + s * 0.2, 0.12 + bank * (shoulder.x + s * 0.2), shoulder.z + 0.2), drag);
    // The hand on the inside goes forward to set the pole.
    const plant = carve?.plant && !onBoard && carve.plant.side === -s ? Math.sin(carve.plant.part * Math.PI) ** 2 * carve.plant.much : 0;
    if (plant > 0) hand.lerp(vec(shoulder.x + s * 0.16, shoulder.y - 0.27, shoulder.z + 0.4), plant);
    if (flail > 0) hand.lerp(reach(s * (0.5 + wild(7) * 0.18), 0.42 + wild(8) * 0.4, 0.12 + wild(9) * 0.4), flail);
    if (sit > 0) hand.lerp(vec(s * 0.17, 0.72, 0.24), sit);
    // One hand reaches for the edge, the other goes up and back.
    if (grab > 0) hand.lerp(s === 1 ? (onBoard ? vec(0, 0.06, 0).addScaledVector(front, 0.16) : feet[1].clone().add(vec(0.05, 0.1, 0.24))) : reach(-0.55, 0.62, -0.25), grab);
    if (cheer > 0) hand.lerp(reach(s * 0.3, 0.98 + Math.sin(time * 5.5 + s * 0.6) * 0.05, 0.06), cheer);
    if (poling > 0) {
      // Forward and high, down past the knees, and out behind the hips.
      hand.lerp(vec(s * (0.27 + stroke * 0.07), 1.14 - wind * 0.16 + hop * 0.1 - 0.5 * Math.min(1, stroke * 1.5) + stroke * 0.06, 0.52 - stroke * 0.92).add(vec(hip.x, 0, 0)), poling);
      const arm = hand.clone().sub(shoulder);
      if (arm.length() > ARM + FOREARM - 0.01) hand.copy(shoulder).addScaledVector(arm.normalize(), ARM + FOREARM - 0.01);
    }
    hand.add(within(hand, shoulder, ARM + FOREARM));
    // Nothing reaches into the snow.
    const above = !flail && !sit && !poling;
    if (above) hand.y = Math.max(hand.y, bank * hand.x + 0.08);
    j.shoulders.push(shoulder);
    j.hands.push(hand);
    j.grips.push(null);
    const bendArm = () => j.elbows.push(between(shoulder, hand, ARM, FOREARM, vec(s * 0.7, -0.8, -0.35).applyQuaternion(held)));
    if (onBoard || cheer) {
      bendArm();
      return;
    }
    // Poles trail behind, and lie under the arms in a tuck.
    const down = vec(s * (0.16 - low * 0.06), -0.78 + low * 0.66, -0.55 - low * 0.5).normalize();
    if (plant > 0) {
      // The tip stays where it touched the snow, and falls behind.
      const tip = vec(hand.x + s * 0.12, 0, hand.z + 0.3 - carve!.plant!.part * 0.75);
      down.lerp(tip.sub(hand).normalize(), plant).normalize();
    }
    // Its pole trails flat over the snow.
    if (drag > 0) down.lerp(vec(s * 0.35, -0.12, -0.93).normalize(), drag).normalize();
    if (sit > 0) down.lerp(vec(s * 0.12, -0.6, 0.8).normalize(), sit).normalize();
    if (flail > 0) down.lerp(vec(s * 0.8 + wild(10) * 0.5, -0.45 + wild(11) * 0.6, wild(12) * 0.8).normalize(), flail * 0.8).normalize();
    if (poling > 0) {
      // The tips stay in the snow while the body moves past them, trail behind, and swing back to the front.
      const planted = vec(s * 0.36, 0, Math.max(tips, hand.z - 1.02)).sub(hand).normalize();
      const back = Math.min(1, Math.max(0, phase - 1) * 1.15);
      if (count > 0 && back > 0) planted.lerp(vec(s * 0.12, -1, -0.5 + back * 0.68).normalize(), back).normalize();
      if (climb) {
        // Poles are as long as they are: the lower the hands, the farther behind them the tips stand on the snow. On the way back to the front they only just lift.
        const lift = phase > 1 ? Math.sin((phase - 1) * Math.PI) * 0.06 : 0;
        const [aside, drop] = [s * 0.16, Math.min(POLE * 0.995, hand.y - bank * hand.x - lift)];
        planted.set(aside, -drop, -Math.sqrt(Math.max(0, POLE * POLE - aside * aside - drop * drop))).normalize();
      }
      down.lerp(planted, poling).normalize();
      // Past the leg on the outside, never through it. In steps so small that nobody sees them.
      const leg: [Vec, Vec, number][] = [[socket, knee, 0.15], [knee, ankle, 0.125], [ankle, foot, 0.12]];
      for (let k = 0; k < 60 && leg.some(([a, b, thick]) => apartFrom(hand, hand.clone().addScaledVector(down, POLE), a, b) < thick * poling); k++) {
        down.x += s * 0.02;
        down.normalize();
        hand.x += s * 0.006;
        hand.add(within(hand, shoulder, ARM + FOREARM));
      }
    }
    // A tip that would be in the snow slides over it instead.
    for (let k = 0; above && k < 6; k++) {
      const least = Math.min(0.9, (bank * (hand.x + down.x * POLE) + 0.01 - hand.y) / POLE);
      if (down.y >= least) break;
      const flat = Math.hypot(down.x, down.z) || 1;
      const wide = Math.sqrt(1 - least * least) / flat;
      down.set(down.x * wide, least, down.z * wide);
    }
    bendArm();
    j.grips[i] = down.negate();
  });
  if (onBoard) {
    const [a, b] = feet;
    const flat = legs ? tilt.clone().slerp(legs.turn, legs.set) : tilt.clone();
    if (sit && rest) flat.premultiply(new THREE.Quaternion().setFromAxisAngle(ACROSS, -rest.pitch * sit));
    j.board = { at: a.clone().add(b).multiplyScalar(0.5).add(vec(0, -0.02, 0).applyQuaternion(flat)), turn: flat };
  }
  // The eyes stay on the way down, so the neck bends back when the shoulders point to the ground.
  j.head = on(0, 0.665 - low * 0.03, 0.035 - low * 0.09);
  j.look = new THREE.Quaternion().setFromAxisAngle(vec(0, 0, 1), lean * (carve ? 0.1 : 0.22)).multiply(new THREE.Quaternion().setFromAxisAngle(UP, spin * 0.2 - lean * (carve ? 0.25 : 0.4) + (carve?.counter ?? 0) * 0.5 + glance)).multiply(new THREE.Quaternion().setFromAxisAngle(vec(1, 0, 0), 0.1 + low * 0.16));
  return j;
}

/** Where a knee or an elbow is: it bends toward `out`. */
export function between(a: Vec, b: Vec, first: number, second: number, out: Vec): Vec {
  const way = b.clone().sub(a);
  const d = Math.min(way.length(), first + second - 0.002) || 0.001;
  way.normalize();
  const along = (first * first - second * second + d * d) / (2 * d);
  const off = Math.sqrt(Math.max(0, first * first - along * along));
  const bend = out.clone().addScaledVector(way, -out.dot(way)).normalize();
  return a.clone().addScaledVector(way, along).addScaledVector(bend, off);
}

/** Brings a hand to a place, with the elbow where it then has to be. 0 is the right hand, 1 the left one. */
export function reach(j: Joints, i: number, to: Vec): void {
  const shoulder = j.shoulders[i];
  const hand = to.clone().add(within(to, shoulder, ARM + FOREARM));
  j.hands[i] = hand;
  j.elbows[i] = between(shoulder, hand, ARM, FOREARM, vec((i ? 1 : -1) * 0.7, -0.8, -0.35).applyQuaternion(j.body));
}
