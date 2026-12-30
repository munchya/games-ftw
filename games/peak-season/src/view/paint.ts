import * as THREE from 'three';
import { seeded } from '../../../shared/random';
import { type Ground, GROUND, type Land } from '../sim/land';

/** Pixels along one side of the painted map, about 3.4 m each. */
const SIDE = 2048;

/** Color of each kind of ground, how much it covers the snow, and how uneven it looks. */
const LOOKS: Record<Ground, { color: number; cover: number; rough: number }> = {
  open: { color: 0xf4f8fc, cover: 0, rough: 0 },
  scrub: { color: 0xcdd8c8, cover: 0.5, rough: 0.25 },
  forest: { color: 0xbccfcb, cover: 0.8, rough: 0.12 },
  marsh: { color: 0xcfcba6, cover: 0.55, rough: 0.2 },
  scree: { color: 0xb3afb0, cover: 0.62, rough: 0.35 },
  glacier: { color: 0xc6e2f6, cover: 0.75, rough: 0.08 },
  rock: { color: 0x7d7983, cover: 0.85, rough: 0.3 },
  water: { color: 0x9cc4e0, cover: 0.96, rough: 0.02 },
  wild: { color: 0xa5c2b6, cover: 0.85, rough: 0.12 },
};
/** Nothing can be built on these. */
const BLOCKED: readonly Ground[] = ['rock', 'water', 'wild'];

interface Paint {
  /** What lies on the ground, as colors. */
  color: THREE.Texture;
  /** Red: how much of that color shows. Green: whether building is impossible, and only full on rock. Blue: ice. */
  mask: THREE.Texture;
}

function sheet(side: number): { canvas: HTMLCanvasElement; pen: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = side;
  return { canvas, pen: canvas.getContext('2d')! };
}

/** Paints forests, rock, lakes, streams, roads and railways onto a picture of the map. */
export function paintGround(land: Land): Paint {
  const side = Math.round(Math.sqrt(land.kinds.length));
  const random = seeded(31);
  const small = [sheet(side), sheet(side)];
  const [colors, masks] = small.map(({ pen }) => pen.createImageData(side, side));
  land.kinds.forEach((kind, i) => {
    const ground = GROUND[kind] ?? 'open';
    const { color, cover, rough } = LOOKS[ground];
    const light = 1 + (random() - 0.5) * rough;
    const [r, g, b] = [(color >> 16) & 255, (color >> 8) & 255, color & 255];
    colors.data.set([r * light, g * light, b * light, 255], i * 4);
    masks.data.set([255 * cover * (1 - random() * rough), ground === 'rock' ? 255 : BLOCKED.includes(ground) ? 205 : 0, ground === 'water' ? 255 : 0, 255], i * 4);
  });
  small[0].pen.putImageData(colors, 0, 0);
  small[1].pen.putImageData(masks, 0, 0);

  const [color, mask] = [sheet(SIDE), sheet(SIDE)];
  [color, mask].forEach(({ pen }, i) => {
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(small[i].canvas, 0, 0, SIDE, SIDE);
    pen.lineCap = pen.lineJoin = 'round';
  });
  const scale = SIDE / land.size;
  const draw = (lines: number[][], hex: string, meters: number, cover: number, dash: number[] = []) => {
    for (const { pen } of [color, mask]) {
      pen.lineWidth = Math.max(1.2, meters * scale);
      pen.setLineDash(dash);
    }
    color.pen.strokeStyle = hex;
    mask.pen.strokeStyle = `rgb(${Math.round(255 * cover)}, 0, 0)`;
    for (const line of lines) {
      for (const { pen } of [color, mask]) {
        pen.beginPath();
        for (let i = 0; i < line.length; i += 2) pen.lineTo(line[i] * scale, line[i + 1] * scale);
        pen.stroke();
      }
    }
  };
  const { streams, small: lanes, main, rails } = land.map;
  draw(streams, '#7fb0d4', 6, 0.9);
  draw(lanes, '#b9bec8', 5, 0.75);
  draw(main, '#eef3f9', 15, 0.9);
  draw(main, '#7a818d', 8, 0.95);
  draw(rails, '#a29c97', 8, 0.95);
  draw(rails, '#4b4650', 4, 0.95, [3, 2]);

  const texture = (canvas: HTMLCanvasElement, space: THREE.ColorSpace) => {
    const t = new THREE.CanvasTexture(canvas);
    t.flipY = false;
    t.colorSpace = space;
    t.anisotropy = 8;
    return t;
  };
  return { color: texture(color.canvas, THREE.SRGBColorSpace), mask: texture(mask.canvas, THREE.NoColorSpace) };
}
