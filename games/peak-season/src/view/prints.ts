import * as THREE from 'three';
import { BOARDS, type Design, GOGGLES, HELMETS, JACKETS, NORDIC_SKIS, SKIS } from '../data/brands';

const FONT = '"Arial Narrow", "Helvetica Neue", Arial, sans-serif';

function sheet(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [width, height];
  draw(canvas.getContext('2d')!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Text that always fits the room it has. */
export function write(c: CanvasRenderingContext2D, text: string, x: number, y: number, tall: number, room: number, color: string | CanvasGradient, style = 'italic 900'): void {
  c.font = `${style} ${tall}px ${FONT}`;
  c.fillStyle = color;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const wide = c.measureText(text).width;
  c.save();
  c.translate(x, y);
  c.scale(Math.min(1, room / wide), 1);
  c.fillText(text, 0, 0);
  c.restore();
}

/** Tops of skis or boards next to each other. Their front is at the top; letters run along them. */
const tops = (designs: Design[], wide: number, tall: number) =>
  sheet(wide * designs.length, tall, c => {
    designs.forEach(({ brand, model, base, second, letters, look }, i) => {
      c.save();
      c.beginPath();
      c.rect(i * wide, 0, wide, tall);
      c.clip();
      c.translate(i * wide, 0);
      c.fillStyle = base;
      c.fillRect(0, 0, wide, tall);
      c.fillStyle = second;
      if (look === 'block') {
        c.fillRect(0, tall * 0.4, wide, tall * 0.24);
        c.fillRect(0, 0, wide, tall * 0.05);
      } else if (look === 'stripes') {
        for (const [x, w] of [[0.06, 0.07], [0.87, 0.07]]) c.fillRect(wide * x, 0, wide * w, tall);
        for (let k = 0; k < 6; k++) c.fillRect(0, tall * (0.42 + k * 0.026), wide, tall * 0.012);
      } else if (look === 'arrow') {
        for (const y of [0.36, 0.44, 0.52]) {
          c.beginPath();
          for (const [x, dy] of [[0, 0.05], [0.5, 0], [1, 0.05], [1, 0.085], [0.5, 0.035], [0, 0.085]]) c.lineTo(wide * x, tall * (y + dy));
          c.fill();
        }
      } else if (look === 'split') {
        c.beginPath();
        for (const [x, y] of [[0, 0.34], [1, 0.46], [1, 0.74], [0, 0.62]]) c.lineTo(wide * x, tall * y);
        c.fill();
        c.fillRect(0, tall * 0.95, wide, tall * 0.05);
      }
      // Along the ski, to be read by someone who stands behind it with their head to the left.
      c.rotate(-Math.PI / 2);
      write(c, brand, -tall * 0.2, wide / 2, wide * 0.74, tall * 0.28, letters);
      write(c, model, -tall * 0.82, wide / 2, wide * 0.5, tall * 0.22, letters);
      c.restore();
      // A darker line where the top meets the edge.
      c.strokeStyle = '#00000055';
      c.lineWidth = 4;
      c.strokeRect(i * wide, -4, wide, tall + 8);
    });
  });

/** Small names, eight in a column: goggles, helmets and jackets, four of each. The strap has its own dark ground, the others are only letters. */
export const LABELS = { goggles: 0, helmets: 4, jackets: 8, rows: 12 };
const labels = () =>
  sheet(512, LABELS.rows * 80, c => {
    [...GOGGLES, ...HELMETS, ...JACKETS].forEach((name, i) => {
      const strap = i < LABELS.helmets;
      if (strap) {
        c.fillStyle = ['#17181d', '#c9202b', '#1d3f8f', '#17181d'][i % 4];
        c.fillRect(0, i * 80, 512, 80);
      }
      write(c, name, 256, i * 80 + 42, 66, 440, strap || i >= LABELS.jackets ? '#ffffff' : '#20232b');
    });
  });

/** Numbers racers wear: one row for each, with the front around the seam and the back in the middle. */
export const BIBS = 6;
export const NUMBERS = [7, 1, 12, 23, 4, 16];
const bibs = () =>
  sheet(1024, BIBS * 256, c => {
    NUMBERS.forEach((n, i) => {
      const y = i * 256;
      c.fillStyle = '#f7f8fb';
      c.fillRect(0, y, 1024, 256);
      c.fillStyle = '#cf2338';
      c.fillRect(0, y, 1024, 40);
      c.fillStyle = '#1b3f94';
      c.fillRect(0, y + 222, 1024, 34);
      for (const x of [0, 512, 1024]) {
        write(c, `${n}`, x, y + 136, 176, 200, '#15161b', '900');
        write(c, 'PEAK SEASON', x, y + 21, 30, 210, '#ffffff', '800');
      }
    });
  });

/** A material whose picture holds several designs; the `design` of each copy says which one it shows. */
export function chooses(map: THREE.Texture, count: number, along: 'x' | 'y', options: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ map, ...options });
  material.onBeforeCompile = shader => {
    shader.vertexShader = `attribute float design;\n${shader.vertexShader}`.replace(
      '#include <uv_vertex>',
      `#include <uv_vertex>\n${along === 'x' ? `vMapUv.x = (vMapUv.x + design) / ${count.toFixed(1)};` : `vMapUv.y = (vMapUv.y + ${(count - 1).toFixed(1)} - design) / ${count.toFixed(1)};`}`,
    );
  };
  material.customProgramCacheKey = () => `chooses-${along}-${count}`;
  return material;
}

let made: Record<'skis' | 'boards' | 'labels' | 'bibs', THREE.Texture> | null = null;
/** Drawn once, when somebody is first seen from close by. */
export const prints = () => (made ??= { skis: tops([...SKIS, ...NORDIC_SKIS], 96, 1024), boards: tops(BOARDS, 256, 1024), labels: labels(), bibs: bibs() });

/** A wide board with one word on it. */
export const banner = (text: string, ground: string, letters: string): THREE.Texture =>
  sheet(1024, 128, c => {
    c.fillStyle = ground;
    c.fillRect(0, 0, 1024, 128);
    for (let i = 0; i < 6; i++) {
      for (const x of [i * 21, 1024 - 21 - i * 21]) {
        for (let k = 0; k < 6; k++) {
          c.fillStyle = (i + k) % 2 ? '#ffffff' : '#15161b';
          c.fillRect(x, k * 21.4, 21, 21.4);
        }
      }
    }
    write(c, text, 512, 68, 104, 640, letters);
  });

/** Banners below each other, each with one name: the name, ground, letters. */
export const sponsors = (names: [string, string, string][]): { map: THREE.CanvasTexture; count: number } => ({
  count: names.length,
  map: sheet(1024, names.length * 160, c => {
    names.forEach(([name, ground, letters], i) => {
      c.fillStyle = ground;
      c.fillRect(0, i * 160, 1024, 160);
      write(c, name, 512, i * 160 + 86, 128, 900, letters);
    });
  }),
});

/** The clock at a start, which can be written on again and again. */
export function clockFace(): { map: THREE.CanvasTexture; write(text: string, go: boolean): void } {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [256, 128];
  const c = canvas.getContext('2d')!;
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  let shown = '';
  return {
    map,
    write(text, go) {
      if (text === shown) return;
      shown = text;
      c.fillStyle = '#0c0f16';
      c.fillRect(0, 0, 256, 128);
      write(c, text, 128, 70, 112, 230, go ? '#4be36a' : '#ff5a3c', '900');
      map.needsUpdate = true;
    },
  };
}
