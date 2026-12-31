import * as THREE from 'three';
import { seeded } from '../../../shared/random';
import type { Suit } from '../data/suits';
import { write } from './prints';

/** One picture for the whole suit: back, front, an arm and a leg, each this large. */
const PART = 1024;
type Canvas = CanvasRenderingContext2D;
type Part = 'back' | 'front' | 'arm' | 'leg';
const PLACES: Record<Part, [number, number]> = { back: [0, 0], front: [PART, 0], arm: [0, PART], leg: [PART, PART] };
/** Where the body is on the back and the front: it doesn't fill the whole width. An arm has its outer side in the middle, a leg its front, with the outer side at three quarters. */
const BODY = { left: 210, right: 814, chest: 330 };
const OUTER = PART * 0.75;
const KNEE = PART * 0.54;
/** Above this it is the hips, where thin lines would run wild. */
const THIGH = PART * 0.2;

const shade = (c: Canvas, stops: [number, string][], x0 = 0, y0 = 0, x1 = 0, y1 = PART): CanvasGradient => {
  const g = c.createLinearGradient(x0, y0, x1, y1);
  for (const [at, color] of stops) g.addColorStop(at, color);
  return g;
};
const fill = (c: Canvas, color: string | CanvasGradient, x = 0, y = 0, w = PART, h = PART) => {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
};
const shape = (c: Canvas, color: string | CanvasGradient, ...points: [number, number][]) => {
  c.fillStyle = color;
  c.beginPath();
  for (const [x, y] of points) c.lineTo(x, y);
  c.fill();
};
const lines = (c: Canvas, color: string, thick: number, ...all: [number, number, number, number][]) => {
  c.strokeStyle = color;
  c.lineWidth = thick;
  c.beginPath();
  for (const [x0, y0, x1, y1] of all) {
    c.moveTo(x0, y0);
    c.lineTo(x1, y1);
  }
  c.stroke();
};
const isBody = (part: Part) => part === 'back' || part === 'front';
/** Two lines of letters, with colors that count from the middle of each: across the back, and small ones on the chest. */
function letters(c: Canvas, part: Part, { words: [first, second] }: Suit, color: string | CanvasGradient, other = color, outline?: string): void {
  const put = (text: string, y: number, tall: number, room: number, tone: string | CanvasGradient) => {
    if (outline) write(c, text, PART / 2 + 7, y + 7, tall, room, outline);
    write(c, text, PART / 2, y, tall, room, tone);
  };
  if (part === 'back') {
    put(first, 330, 170, 440, color);
    put(second, 480, 190, 400, other);
  } else if (part === 'front') {
    put(first, 300, 84, 250, color);
    write(c, 'PEAK SEASON', PART / 2, 366, 34, 260, typeof other === 'string' ? other : '#ffffff');
  }
}

type Draw = (c: Canvas, part: Part, suit: Suit, random: () => number) => void;
const LOOKS: Record<Suit['look'], Draw> = {
  /** Night over a glowing grid, with bits of paper everywhere. */
  neon(c, part, suit, random) {
    const { base, second, bright: [cyan, pink, amber] } = suit;
    fill(c, part === 'leg' ? shade(c, [[0, base], [0.22, base], [0.52, second], [0.66, second], [0.95, '#3a1160']]) : part === 'arm' ? shade(c, [[0, base], [0.55, base], [0.98, second]]) : shade(c, [[0, '#120a2a'], [0.62, base], [1, base]]));
    const many = part === 'arm' ? 46 : part === 'leg' ? 40 : 52;
    for (let i = 0; i < many; i++) {
      const [x, y] = [random() * PART, random() * PART * (part === 'leg' ? 0.42 : isBody(part) ? 0.62 : 0.8)];
      // The letters stay easy to read.
      if (part === 'back' && x > 260 && x < 764 && y > 220 && y < 590) continue;
      c.save();
      c.translate(x, y);
      c.rotate(random() * 6.3);
      const tone = [amber, pink, cyan, '#ffe45c'][i % 4];
      if (i % 3 === 0) shape(c, tone, [-13, 10], [13, 10], [0, -14]);
      else if (i % 3 === 1) fill(c, tone, -15, -4, 30, 8);
      else lines(c, tone, 6, [-16, 6, -5, -6], [-5, -6, 5, 6], [5, 6, 16, -6]);
      c.restore();
    }
    if (part === 'back') {
      const horizon = 700;
      // The lines run apart toward the viewer.
      c.save();
      c.beginPath();
      c.rect(0, horizon, PART, PART);
      c.clip();
      lines(c, pink, 5, ...Array.from({ length: 25 }, (_, i): [number, number, number, number] => [PART / 2 + (i - 12) * 26, horizon, PART / 2 + (i - 12) * 120, PART]));
      lines(c, pink, 5, ...[0, 14, 34, 62, 100, 150, 214, 290].map((y): [number, number, number, number] => [0, horizon + y, PART, horizon + y]));
      c.restore();
      lines(c, cyan, 7, [0, horizon, PART, horizon]);
    }
    if (isBody(part)) lines(c, cyan, 9, [BODY.left + 34, 420, BODY.left + 34, PART], [BODY.right - 34, 420, BODY.right - 34, PART]);
    if (part === 'arm') lines(c, cyan, 12, [PART / 2, 0, PART / 2, PART]);
    if (part === 'leg') lines(c, cyan, 12, [OUTER, THIGH, OUTER, PART]);
    const glow = shade(c, [[0, cyan], [0.4, '#a9b4ff'], [0.9, pink]], 0, -75, 0, 75);
    letters(c, part, suit, part === 'back' ? glow : cyan, part === 'back' ? glow : pink, part === 'back' ? '#5a1c86' : undefined);
  },
  /** Splinters of ice that get denser downwards. */
  ice(c, part, suit, random) {
    const { base, second, bright: [sky, deep, pale] } = suit;
    fill(c, base);
    const cell = 92;
    const spots = Array.from({ length: 14 }, (_, row) => Array.from({ length: 14 }, (_, col): [number, number] => [(col - 0.5) * cell + (random() - 0.5) * 66, (row - 0.5) * cell + (random() - 0.5) * 66]));
    for (let row = 0; row < 13; row++) for (let col = 0; col < 13; col++) {
      const [a, b, d, e] = [spots[row][col], spots[row][col + 1], spots[row + 1][col], spots[row + 1][col + 1]];
      for (const three of [[a, b, d], [b, e, d]]) {
        const y = (three[0][1] + three[1][1] + three[2][1]) / 3 / PART;
        const much = part === 'leg' ? 0.95 - y * 0.9 : part === 'arm' ? y * 1.05 - 0.1 : y * 1.5 - 0.62;
        if (random() < much) shape(c, [second, sky, pale, deep][Math.floor(random() * 3.5)], ...three);
      }
    }
    if (part === 'arm') lines(c, deep, 14, [PART / 2, 0, PART / 2, PART]);
    if (part === 'leg') lines(c, deep, 14, [OUTER, THIGH, OUTER, PART]);
    letters(c, part, suit, deep, second);
  },
  /** Slanted stripes, as on a national team. */
  race(c, part, suit) {
    const { base, second, bright: [white, , yellow] } = suit;
    fill(c, base);
    const slant = (y: number, thick: number, color: string) => {
      if (isBody(part)) for (const way of [-1, 1]) shape(c, color, [PART / 2, y + 150], [PART / 2 + way * PART, y - 280], [PART / 2 + way * PART, y - 280 + thick], [PART / 2, y + 150 + thick]);
      else shape(c, color, [0, y], [PART / 2, y - 90], [PART, y], [PART, y + thick], [PART / 2, y - 90 + thick], [0, y + thick]);
    };
    if (isBody(part)) {
      slant(620, 600, second);
      slant(560, 56, white);
      slant(640, 18, yellow);
    } else if (part === 'arm') {
      slant(420, 90, white);
      slant(510, 700, second);
      slant(548, 20, yellow);
    } else {
      fill(c, second);
      shape(c, base, [OUTER - 130, 0], [OUTER + 130, 0], [OUTER + 60, PART], [OUTER - 60, PART]);
      lines(c, white, 16, [OUTER - 142, 0, OUTER - 68, PART], [OUTER + 142, 0, OUTER + 68, PART]);
      slant(KNEE + 60, 40, white);
    }
    letters(c, part, suit, white, white, part === 'back' ? second : undefined);
  },
  /** Woven black, with thin glowing lines. */
  carbon(c, part, suit) {
    const { base, second, bright: [lime, gray] } = suit;
    fill(c, base);
    const s = 16;
    for (let y = 0; y < PART; y += s) for (let x = 0; x < PART; x += s) {
      const up = (x / s + y / s) % 2 === 0;
      fill(c, shade(c, [[0, up ? '#2c3037' : '#1d2026'], [1, second]], x, y, up ? x : x + s, up ? y + s : y), x, y, s, s);
    }
    if (isBody(part)) {
      for (const way of [-1, 1]) {
        const x = (n: number) => PART / 2 + way * n;
        lines(c, lime, 11, [x(320), 190, x(190), 420], [x(190), 420, x(190), 640], [x(190), 640, x(250), 760], [x(250), 760, x(250), PART]);
        lines(c, gray, 5, [x(290), 190, x(166), 412], [x(166), 412, x(166), 648], [x(166), 648, x(226), 768], [x(226), 768, x(226), PART]);
      }
    } else if (part === 'arm') {
      lines(c, lime, 13, [PART / 2, 0, PART / 2, 520], [PART / 2, 520, PART / 2 + 90, 620], [PART / 2 + 90, 620, PART / 2 + 90, PART]);
      fill(c, lime, 0, 940, PART, 22);
    } else {
      lines(c, lime, 13, [OUTER, 0, OUTER, KNEE - 90], [OUTER, KNEE - 90, OUTER - 120, KNEE + 30], [OUTER - 120, KNEE + 30, OUTER - 120, PART]);
      lines(c, gray, 5, [OUTER + 30, 0, OUTER + 30, KNEE - 80], [OUTER + 30, KNEE - 80, OUTER - 90, KNEE + 40], [OUTER - 90, KNEE + 40, OUTER - 90, PART]);
    }
    letters(c, part, suit, lime, '#eef1f5');
  },
  /** Mountains one behind the other at sunset. */
  peaks(c, part, suit, random) {
    const { base, second, bright: [gold, rose, violet] } = suit;
    const range = (y: number, high: number, color: string) => {
      const points: [number, number][] = [[0, PART], [0, y]];
      // Both ends meet, because arms and legs are round.
      for (let x = 0, i = 0; x < PART; x += 64 + random() * 60, i++) points.push([x, y - (i % 2 ? high * (0.5 + random() * 0.5) : random() * high * 0.25)]);
      shape(c, color, ...points, [PART, y], [PART, PART]);
    };
    if (isBody(part)) {
      fill(c, shade(c, [[0, base], [0.3, violet], [0.52, rose], [0.68, second], [0.78, gold]]));
      range(740, 150, '#b8386f');
      range(820, 140, '#5d2a78');
      range(910, 130, base);
    } else if (part === 'arm') {
      fill(c, shade(c, [[0, base], [0.35, violet], [0.6, rose], [0.8, second], [0.95, gold]]));
      range(880, 120, base);
    } else {
      fill(c, base);
      for (let i = 0; i < 15; i++) {
        c.strokeStyle = [gold, second, rose, violet][Math.min(3, Math.floor(i / 4))];
        c.lineWidth = 7;
        c.beginPath();
        for (let x = 0; x <= PART; x += 16) c.lineTo(x, 330 + i * 40 + Math.sin((x / PART) * Math.PI * 4 + i * 0.35) * 26 + Math.sin((x / PART) * Math.PI * 2 + i) * 18);
        c.stroke();
      }
    }
    letters(c, part, suit, '#ffffff', gold);
  },
  /** Stripes that reach in from the sides. */
  tiger(c, part, suit, random) {
    const { base, second, bright: [cream, light] } = suit;
    fill(c, shade(c, [[0, base], [0.5, light], [1, base]]));
    if (part === 'front') shape(c, cream, [PART / 2 - 70, 190], [PART / 2 + 70, 190], [PART / 2 + 130, 620], [PART / 2 + 60, PART], [PART / 2 - 60, PART], [PART / 2 - 130, 620]);
    const stripe = (x: number, y: number, long: number, thick: number) => {
      c.fillStyle = second;
      c.beginPath();
      c.moveTo(x, y - thick);
      c.bezierCurveTo(x + long * 0.4, y - thick * 1.4, x + long * 0.6, y + 34, x + long, y + 18);
      c.bezierCurveTo(x + long * 0.6, y + 60, x + long * 0.3, y + thick * 0.8, x, y + thick);
      c.fill();
    };
    for (let y = isBody(part) ? 170 : part === 'leg' ? THIGH + 30 : 40, i = 0; y < PART; y += 62 + random() * 18, i++) {
      const [thick, long] = [15 + random() * 9, 230 + random() * 90];
      if (isBody(part)) {
        // They leave room for the letters on the back.
        const room = part === 'back' && y > 230 && y < 590 ? 0.42 : 0.95;
        stripe(BODY.left - 60, y, long * room + 40, thick);
        stripe(BODY.right + 60, y + 24, -long * room - 40, thick);
      } else {
        // Around the arm from below. Around the leg from the outer side, to the front and to the back.
        const from = part === 'arm' ? 0 : OUTER;
        stripe(from, y, part === 'arm' ? long + 90 : 250, thick);
        stripe(part === 'arm' ? PART : OUTER, y + (part === 'arm' ? 26 : 0), -long - 90, thick);
        if (part === 'leg') stripe(PART / 4 - 40, y + 30, 240, thick * 0.8);
      }
    }
    letters(c, part, suit, second, second, part === 'back' ? cream : undefined);
  },
};

let made: { canvas: HTMLCanvasElement; map: THREE.CanvasTexture; shown: Suit | null } | null = null;
/** The suit the player wears. There is only one, so another one is painted over it. */
export function suitPrint(): THREE.Texture {
  if (!made) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = PART * 2;
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    made = { canvas, map, shown: null };
  }
  return made.map;
}
export function putOn(suit: Suit): void {
  suitPrint();
  const { canvas, map, shown } = made!;
  if (shown === suit) return;
  made!.shown = suit;
  const c = canvas.getContext('2d')!;
  for (const [part, [x, y]] of Object.entries(PLACES) as [Part, [number, number]][]) {
    c.save();
    c.beginPath();
    c.rect(x, y, PART, PART);
    c.clip();
    c.translate(x, y);
    LOOKS[suit.look](c, part, suit, seeded(part.length * 7 + suit.name.length));
    c.restore();
  }
  map.needsUpdate = true;
}
