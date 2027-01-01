import { closest } from '../sim/network';
import type { Course } from '../sim/race';
import { frame, spotOn } from '../sim/race';
import type { Resort, SlopeState } from '../sim/resort';
import type { Ride } from '../sim/ride';
import { nearestRun } from '../sim/roam';
import type { PathPoint } from '../sim/slope';
import { nextTurns, type Turn, turnsOf } from '../sim/turns';
import type { Point } from '../sim/terrain';
import type { Ground, Land } from '../sim/land';
import { SLOPE_COLORS } from '../view/world';
import { el, setText } from './dom';

/** Meters that can be seen ahead. A race needs the next gates, a free run the slopes around and the village. */
const AHEAD = { slalom: 95, downhill: 430, sprint: 430, distance: 430, free: 1950 };
/** Where the skier is, as a part of the height. Most of the map is what comes next; on a free run also what is around. */
const LOW = { race: 0.8, free: 0.66 };
/** Slopes are at least this many pixels wide, however small the map. */
const THIN = 5;
/** Meters of slope that decide which way is up. Longer than a turn, so the map doesn't swing with every one. */
const STEADY = { slalom: 60, downhill: 110, free: 320 };
/** How quickly the map turns and zooms, per second. */
const SWING = { race: 3.2, free: 1.6 };
/** Meters to the edge of a slope, outside which one is beside it. */
const BESIDE = 12;
/** Points along one side of the picture of the land. */
const FINE = 560;

const GROUND: Record<Ground, [number, number, number]> = {
  open: [176, 200, 207], glacier: [188, 212, 222], scrub: [143, 174, 170], marsh: [165, 190, 190],
  scree: [150, 162, 168], rock: [118, 129, 136], water: [72, 128, 164], forest: [49, 97, 82], wild: [49, 97, 82],
};
const INK = '#0b2b29';
const LINE = '#1d5fe0';
const LAMP = '#ffc83d';
const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;

const ARROWS = {
  slight: 'M15 35V25L27 11M16 10H28V22',
  turn: 'M11 35V23Q11 13 21 13H31M23 4L32 13L23 22',
  sharp: 'M10 35V17Q10 7 19.5 7Q29 7 29 17V27M20 19L29 28L38 19',
  there: 'M20 35V7M10 17L20 7L30 17',
};
class Arrow {
  readonly node = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  private readonly path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  private shown = '';
  constructor() {
    this.node.setAttribute('viewBox', '0 0 40 40');
    this.node.setAttribute('aria-hidden', 'true');
    this.node.append(this.path);
  }
  private show(path: string, move: string): void {
    if (this.shown === path + move) return;
    this.shown = path + move;
    this.path.setAttribute('d', path);
    this.node.style.transform = move;
  }
  turn({ angle }: Turn): void {
    const size = Math.abs(angle);
    this.show(ARROWS[size < 0.55 ? 'slight' : size < 2 ? 'turn' : 'sharp'], angle < 0 ? 'scaleX(-1)' : '');
  }
  /** `angle` is clockwise from straight ahead. */
  toward(angle: number): void {
    this.show(ARROWS.there, `rotate(${Math.round((angle * 180) / Math.PI / 4) * 4}deg)`);
  }
}

const lands = new WeakMap<Land, HTMLCanvasElement>();
/** Woods, rocks and lakes from above, with a little shade from the north-west, as on any map. */
function picture({ land, terrain }: Resort): HTMLCanvasElement | null {
  if (!land) return null;
  const known = lands.get(land);
  if (known) return known;
  const canvas = el('canvas');
  canvas.width = canvas.height = FINE;
  const pen = canvas.getContext('2d')!;
  const image = pen.createImageData(FINE, FINE);
  const cell = terrain.size / FINE;
  for (let row = 0, i = 0; row < FINE; row++) {
    for (let col = 0; col < FINE; col++, i += 4) {
      const [x, z] = [(col + 0.5) * cell, (row + 0.5) * cell];
      const fall = (terrain.height(x + 14, z + 14) - terrain.height(x - 14, z - 14)) / 40;
      const light = 1 + Math.max(-0.16, Math.min(0.16, fall * 0.3));
      const color = GROUND[land.at({ x, z })];
      for (let k = 0; k < 3; k++) image.data[i + k] = color[k] * light;
      image.data[i + 3] = 255;
    }
  }
  pen.putImageData(image, 0, 0);
  pen.fillStyle = '#8a5a42';
  for (const { x, z, w, d } of land.houses) pen.fillRect((x - w / 2) / cell, (z - d / 2) / cell, Math.max(1.2, w / cell), Math.max(1.2, d / cell));
  // The land is known in squares. Laid over itself a little to each side, woods get round edges.
  const soft = el('canvas');
  soft.width = soft.height = FINE;
  const brush = soft.getContext('2d')!;
  [[-1, -0.5], [0.5, -1], [1, 0.5], [-0.5, 1]].forEach(([x, y], i) => {
    brush.globalAlpha = 1 / (i + 1);
    brush.drawImage(canvas, x, y);
  });
  lands.set(land, soft);
  return soft;
}

const shapes = new WeakMap<PathPoint[], Path2D>();
const shapeOf = (path: PathPoint[]): Path2D => {
  let shape = shapes.get(path);
  if (!shape) {
    shape = new Path2D();
    for (const { x, z } of path) shape.lineTo(x, z);
    shapes.set(path, shape);
  }
  return shape;
};

/** What the player skis down now, worked out once. */
interface Way {
  key: unknown;
  turns: Turn[];
  line: Path2D | null;
}

/** A small map that moves and turns with the skier: up is always the way down. */
export class MiniMap {
  readonly node = el('div', 'mini-map');
  private readonly canvas = el('canvas');
  private readonly pen = this.canvas.getContext('2d')!;
  private readonly next = el('div', 'mini-next');
  private readonly big = new Arrow();
  private readonly text = el('b');
  private readonly small = el('span');
  private readonly then = [new Arrow(), new Arrow()];
  private way: Way | null = null;
  private heading: number | null = null;
  private ahead = AHEAD.free;
  private size = { wide: 0, tall: 0 };

  constructor() {
    const words = el('div');
    words.append(this.text, this.small);
    const after = el('i');
    after.append(...this.then.map(a => a.node));
    this.next.append(this.big.node, words, after);
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', 'Map of the way ahead');
    this.node.append(this.canvas, this.next);
    this.node.hidden = true;
    new ResizeObserver(([{ contentRect }]) => {
      const sharp = Math.min(2, devicePixelRatio);
      this.size = { wide: contentRect.width, tall: contentRect.height };
      this.canvas.width = Math.round(contentRect.width * sharp);
      this.canvas.height = Math.round(contentRect.height * sharp);
    }).observe(this.canvas);
  }

  /** A new run: nothing glides over from the old one. */
  restart(): void {
    this.heading = this.way = null;
    this.node.hidden = true;
  }

  private find(slope: SlopeState, course: Course | null): Way {
    const key = course ?? slope.path;
    if (this.way?.key === key) return this.way;
    const way = course ?? { path: slope.path, line: () => 0, start: 0, finish: slope.length };
    let line: Path2D | null = null;
    if (course) {
      line = new Path2D();
      for (let at = course.start; at <= course.finish; at += course.kind === 'slalom' ? 2 : 8) {
        const { x, z } = spotOn(course.path, at, course.line(at));
        line.lineTo(x, z);
      }
    }
    return (this.way = { key, turns: turnsOf(way, course?.kind === 'slalom' ? 2 : 10), line });
  }

  /** `gate` is the number of the next one. */
  show(resort: Resort, ride: Ride, slope: SlopeState, course: Course | null, gate: number, seconds: number): void {
    this.node.hidden = false;
    this.node.classList.toggle('wide', !course);
    const { wide, tall } = this.size;
    const way = this.find(slope, course);
    const { at, away } = closest(slope.path, ride);
    const lost = !course && away > slope.width / 2 + BESIDE;
    const going = ride.speed > 2 ? Math.atan2(ride.vx, ride.vz) : ride.heading;

    // Up is the way the slope goes, unless the skier goes somewhere else.
    const look = course ? (course.kind === 'slalom' ? STEADY.slalom : STEADY.downhill) : Math.min(STEADY.free, slope.length / 2);
    const [a, b] = [frame(slope.path, Math.min(at, slope.length - look)), frame(slope.path, Math.min(slope.length, at + look))];
    const down = Math.atan2(b.x - a.x, b.z - a.z);
    const off = (to: number, from: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
    const want = course || (!lost && Math.abs(off(going, down)) < 1.2) ? down : going;
    const soft = 1 - Math.exp(-seconds * SWING[course ? 'race' : 'free']);
    const range = AHEAD[course?.kind ?? 'free'];
    if (this.heading === null) [this.heading, this.ahead] = [want, range];
    else {
      this.heading += off(want, this.heading) * soft;
      this.ahead += (range - this.ahead) * soft;
    }
    const { heading } = this;

    if (lost) {
      const found = nearestRun(resort.slopes, ride, resort.terrain);
      this.next.hidden = !found;
      if (found) {
        this.big.toward(off(heading, Math.atan2(found.at.x - ride.x, found.at.z - ride.z)));
        setText(this.text, `${Math.round(found.away / 10) * 10} m`);
        setText(this.small, found.slope.name);
      }
      for (const { node } of this.then) node.style.display = 'none';
    } else {
      const turns = nextTurns(way.turns, at, 3);
      this.next.hidden = false;
      if (turns.length) {
        this.big.turn(turns[0]);
        const left = turns[0].from - at;
        setText(this.text, left < 3 ? 'Now' : `${Math.ceil(left / 5) * 5} m`);
        setText(this.small, turns[0].angle < 0 ? 'Left' : 'Right');
      } else {
        this.big.toward(0);
        setText(this.text, `${Math.max(0, Math.round(((course?.finish ?? slope.length) - at) / 10) * 10)} m`);
        setText(this.small, course ? 'To the finish' : 'Straight down');
      }
      this.then.forEach((arrow, i) => {
        arrow.node.style.display = turns[i + 1] ? '' : 'none';
        if (turns[i + 1]) arrow.turn(turns[i + 1]);
      });
    }
    if (wide && tall) this.draw(resort, ride, slope, course, gate, going);
  }

  private draw(resort: Resort, ride: Ride, slope: SlopeState, course: Course | null, gate: number, going: number): void {
    const { pen, canvas, size: { wide, tall } } = this;
    const heading = this.heading!;
    const sharp = canvas.width / wide;
    const low = LOW[course ? 'race' : 'free'];
    const scale = (tall * low) / this.ahead;
    const [s, c] = [Math.sin(heading) * scale, Math.cos(heading) * scale];
    const [midX, midY] = [wide / 2, tall * low];
    const spot = ({ x, z }: Point): [number, number] => [midX - (x - ride.x) * c + (z - ride.z) * s, midY - (x - ride.x) * s - (z - ride.z) * c];
    const onScreen = () => pen.setTransform(sharp, 0, 0, sharp, 0, 0);
    const onGround = () => pen.setTransform(-c * sharp, -s * sharp, s * sharp, -c * sharp, (midX + ride.x * c - ride.z * s) * sharp, (midY + ride.x * s + ride.z * c) * sharp);

    onScreen();
    pen.fillStyle = '#b0c8cf';
    pen.fillRect(0, 0, wide, tall);
    onGround();
    pen.lineJoin = pen.lineCap = 'round';
    const ground = picture(resort);
    if (ground) pen.drawImage(ground, 0, 0, resort.terrain.size, resort.terrain.size);

    const shown = resort.slopes.filter(o => o.id !== slope.id);
    const snow = (o: SlopeState, color: string, wider: number) => {
      pen.strokeStyle = color;
      pen.lineWidth = Math.max(o.width, THIN / scale) + wider / scale;
      pen.stroke(shapeOf(o.path));
    };
    // First all edges, then all snow, so slopes that meet are open to each other. The own one lies on top.
    pen.globalAlpha = course ? 0.5 : 1;
    for (const o of shown) snow(o, hex(SLOPE_COLORS[o.color]), 5);
    for (const o of shown) snow(o, o.closed > 0 ? '#8fa2a7' : '#d3dfe2', 0);
    pen.globalAlpha = 1;
    snow(slope, hex(SLOPE_COLORS[slope.color]), 8);
    snow(slope, '#ffffff', 0);
    for (const { bottom, top } of course ? [] : resort.lifts) {
      pen.strokeStyle = INK;
      pen.lineWidth = 2 / scale;
      pen.setLineDash([7 / scale, 5 / scale]);
      pen.beginPath();
      pen.moveTo(bottom.x, bottom.z);
      pen.lineTo(top.x, top.z);
      pen.stroke();
      pen.setLineDash([]);
    }
    // Small houses would be lost at this size, so what was built has a fixed one.
    for (const { at, turn } of course ? [] : resort.buildings) {
      pen.save();
      pen.translate(at.x, at.z);
      pen.rotate(-turn);
      pen.fillStyle = '#7a3b1f';
      pen.strokeStyle = '#fff';
      pen.lineWidth = 1.5 / scale;
      pen.beginPath();
      pen.rect(-3.5 / scale, -3.5 / scale, 7 / scale, 7 / scale);
      pen.stroke();
      pen.fill();
      pen.restore();
    }
    if (this.way!.line) {
      pen.strokeStyle = LINE;
      pen.lineWidth = 3.5 / scale;
      pen.stroke(this.way!.line);
    }

    onScreen();
    if (course) this.gates(course, gate, spot, scale);
    else this.names(resort, shown, spot);

    // The skier, pointing where they go.
    pen.translate(midX, midY);
    pen.rotate(heading - going);
    pen.beginPath();
    for (const [x, y] of [[0, -12], [8.5, 9], [0, 4.5], [-8.5, 9]]) pen.lineTo(x, y);
    pen.closePath();
    pen.lineWidth = 5;
    pen.strokeStyle = INK;
    pen.stroke();
    pen.fillStyle = LAMP;
    pen.fill();
  }

  private gates({ gates }: Course, next: number, spot: (p: Point) => [number, number], scale: number): void {
    const { pen, size: { tall } } = this;
    for (let i = gates.length - 1; i >= Math.max(0, next - 2); i--) {
      const gate = gates[i];
      const [, y] = spot(gate);
      if (y < -20 || y > tall + 20) continue;
      const poles = gate.poles.map(p => spot({ x: gate.x + gate.rx * p, z: gate.z + gate.rz * p }));
      pen.globalAlpha = i < next ? 0.35 : 1;
      // Pairs are drawn wider apart than they are, or they would be one dot.
      if (poles.length > 1) {
        const [[ax, ay], [bx, by]] = poles;
        const [mx, my, run] = [(ax + bx) / 2, (ay + by) / 2, Math.hypot(bx - ax, by - ay) || 1];
        const half = Math.max(run / 2, 9) / run;
        const [dx, dy] = [(bx - ax) * half, (by - ay) * half];
        if (i === next || gate.finish) {
          pen.beginPath();
          pen.moveTo(mx - dx, my - dy);
          pen.lineTo(mx + dx, my + dy);
          pen.strokeStyle = INK;
          pen.lineWidth = gate.finish ? 8 : 6;
          pen.stroke();
          pen.strokeStyle = gate.finish ? '#fff' : LAMP;
          pen.lineWidth = gate.finish ? 5 : 3;
          if (gate.finish) pen.setLineDash([3, 5]);
          pen.stroke();
          pen.setLineDash([]);
        }
        if (!gate.finish) for (const side of [-1, 1]) this.dot(mx + dx * side, my + dy * side, i === next ? 5 : 3.5, '#e0322b', i === next);
      } else this.dot(...poles[0], i === next ? 7 : Math.min(5.5, 2.5 + scale * 2), gate.color === 'blue' ? '#1746b8' : '#e0322b', i === next);
    }
    pen.globalAlpha = 1;
  }

  private dot(x: number, y: number, r: number, color: string, next: boolean): void {
    const { pen } = this;
    pen.beginPath();
    pen.arc(x, y, r, 0, Math.PI * 2);
    pen.lineWidth = next ? 6 : 3;
    pen.strokeStyle = next ? INK : '#fff';
    pen.stroke();
    if (next) {
      pen.lineWidth = 3;
      pen.strokeStyle = LAMP;
      pen.stroke();
    }
    pen.fillStyle = color;
    pen.fill();
  }

  /** The names of other slopes, each where it is closest to the middle of the map, and none on top of another. */
  private names(resort: Resort, slopes: readonly SlopeState[], spot: (p: Point) => [number, number]): void {
    const { pen, size: { wide, tall } } = this;
    pen.font = "700 13px 'Sofia Sans Condensed', sans-serif";
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    const taken: [number, number, number][] = [[wide / 2, tall * LOW.free, 14]];
    const label = (text: string, path: readonly Point[], color: string) => {
      const half = pen.measureText(text).width / 2 + 5;
      let best: [number, number] | null = null;
      let least = Infinity;
      for (const p of path) {
        const [x, y] = spot(p);
        // Below the next turn, and whole.
        if (x < half + 3 || x > wide - half - 3 || y < 64 || y > tall - 12) continue;
        const far = Math.hypot(x - wide / 2, y - tall * 0.5);
        if (far < least && taken.every(([tx, ty, th]) => Math.abs(tx - x) > th + half + 2 || Math.abs(ty - y) > 19)) [best, least] = [[x, y], far];
      }
      if (!best) return;
      const [x, y] = best;
      taken.push([x, y, half]);
      pen.beginPath();
      pen.roundRect(x - half, y - 9, half * 2, 18, 4);
      pen.fillStyle = color;
      pen.fill();
      pen.fillStyle = '#fff';
      pen.fillText(text, x, y + 0.5);
    };
    label('Village', [resort.village], '#7a3b1f');
    for (const { name, path, color } of slopes) label(name, path, hex(SLOPE_COLORS[color]));
    for (const { name, bottom } of resort.lifts) label(name, [bottom], INK);
  }
}
