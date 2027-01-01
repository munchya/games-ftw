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
export const BIBS = 7;
export const NUMBERS = [7, 1, 12, 23, 4, 16];
/** The row after them is the vest of photographers. */
export const PRESS = NUMBERS.length;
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
    const y = PRESS * 256;
    c.fillStyle = '#f0661c';
    c.fillRect(0, y, 1024, 256);
    c.fillStyle = '#dfe3e8';
    for (const [at, tall] of [[26, 20], [204, 24]]) c.fillRect(0, y + at, 1024, tall);
    for (const x of [0, 512, 1024]) write(c, 'PHOTO', x, y + 126, 104, 236, '#ffffff', '900');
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

const NAVY = '#0d2149';
/** Dark blue with large facets, as on the walls behind winners. */
function facets(c: CanvasRenderingContext2D, width: number, height: number): void {
  const shade = c.createLinearGradient(0, 0, width, height);
  for (const [at, color] of [[0, '#16408c'], [0.5, NAVY], [1, '#123274']] as const) shade.addColorStop(at, color);
  c.fillStyle = shade;
  c.fillRect(0, 0, width, height);
  for (let i = 0; i < 9; i++) {
    c.fillStyle = i % 2 ? '#2f6fd01f' : '#05102c38';
    c.beginPath();
    const x = (i / 8) * width;
    for (const [dx, y] of [[-0.16, 1], [0.05, i % 3 ? 0.3 : 0], [0.18, 1]]) c.lineTo(x + dx * width, y * height);
    c.fill();
  }
}
/** Three peaks. */
function peaks(c: CanvasRenderingContext2D, x: number, y: number, wide: number, color: string): void {
  c.fillStyle = color;
  c.beginPath();
  for (const [dx, dy] of [[-0.5, 0], [-0.22, -0.34], [-0.12, -0.22], [0.06, -0.56], [0.24, -0.26], [0.32, -0.34], [0.5, 0]]) c.lineTo(x + dx * wide, y + dy * wide);
  c.fill();
}

/** The wall behind the winners: the name of the race, and below it rows of white panels with the names of ski makers. */
export const sponsorWall = (title: string, place: string): THREE.Texture =>
  sheet(2048, 840, c => {
    facets(c, 2048, 840);
    const makers: readonly (readonly [string, string])[] = [['ATOMIC', '#d8161f'], ['HEAD', '#15161b'], ['ROSSIGNOL', '#c8102e'], ['SALOMON', '#15161b'], ['FISCHER', '#15161b'], ['VÖLKL', '#d9601a'], ['STÖCKLI', '#c5161d'], ['NORDICA', '#15161b']];
    write(c, `${title} · ${place}`.toUpperCase(), 1024, 66, 84, 1500, '#ffffff', '900');
    for (const x of [130, 1918]) peaks(c, x, 96, 130, '#ffffff');
    const [columns, rows, wide, tall] = [9, 6, 228, 120];
    let next = 0;
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const [x, y] = [column * wide + 10, 122 + row * tall];
        c.fillStyle = '#f5f7fa';
        c.fillRect(x, y, wide - 20, tall - 18);
        const [middle, high] = [x + wide / 2 - 10, y + tall / 2 - 7];
        if ((row + column) % 2) {
          peaks(c, x + 36, high + 17, 50, '#1a4aa6');
          write(c, 'PEAK SEASON', middle + 26, high - 13, 27, 128, '#123274', '900');
          write(c, place.toUpperCase(), middle + 26, high + 17, 20, 128, '#3f5f96', '700');
        } else {
          const [name, color] = makers[next++ % makers.length];
          write(c, name, middle, high, 46, 176, color);
        }
      }
    }
  });

/** The front of a step of the podium. */
export const stepFront = (place: number, metal: string, wide: number, tall: number): THREE.Texture =>
  sheet(512, Math.round((512 * tall) / wide), c => {
    const { height } = c.canvas;
    facets(c, 512, height);
    peaks(c, 150, height, 420, '#3b7be02e');
    peaks(c, 400, height, 360, '#3b7be03d');
    c.fillStyle = metal;
    c.fillRect(0, 0, 512, 12);
    write(c, `${place}`, 256, height / 2 + 12, height * 0.84, 200, '#ffffff', '900');
  });

/** A cloth with names along a fence. */
export const fenceCloth = (names: readonly string[], ground: string): THREE.Texture =>
  sheet(1024, 192, c => {
    c.fillStyle = ground;
    c.fillRect(0, 0, 1024, 192);
    names.forEach((name, i) => write(c, name, ((i + 0.5) / names.length) * 1024, 100, 104, (1024 / names.length) * 0.84, '#ffffff'));
  });

/** National flags, in simple shapes. */
export const flag = (nation: string): THREE.Texture =>
  sheet(300, 200, c => {
    const fill = (color: string, x = 0, y = 0, w = 300, h = 200) => {
      c.fillStyle = color;
      c.fillRect(x, y, w, h);
    };
    const across = (...colors: string[]) => colors.forEach((color, i) => fill(color, 0, (i * 200) / colors.length, 300, 200 / colors.length + 1));
    const upright = (...colors: string[]) => colors.forEach((color, i) => fill(color, (i * 300) / colors.length, 0, 300 / colors.length + 1));
    const shield = (x: number, y: number, size: number, color: string, rim: string) => {
      c.fillStyle = color;
      c.strokeStyle = rim;
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(x - size, y - size);
      c.lineTo(x + size, y - size);
      c.quadraticCurveTo(x + size, y + size * 0.8, x, y + size * 1.3);
      c.quadraticCurveTo(x - size, y + size * 0.8, x - size, y - size);
      c.fill();
      c.stroke();
    };
    switch (nation) {
      case 'SUI':
        fill('#d52b1e');
        fill('#ffffff', 130, 40, 40, 120);
        fill('#ffffff', 90, 80, 120, 40);
        break;
      case 'AUT': across('#c8102e', '#ffffff', '#c8102e'); break;
      case 'FRA': upright('#0055a4', '#ffffff', '#ef4135'); break;
      case 'ITA': upright('#008c45', '#f4f9ff', '#cd212a'); break;
      case 'JPN':
        fill('#ffffff');
        c.fillStyle = '#bc002d';
        c.beginPath();
        c.arc(150, 100, 60, 0, Math.PI * 2);
        c.fill();
        break;
      case 'NOR':
        fill('#ba0c2f');
        for (const [color, wide] of [['#ffffff', 50], ['#00205b', 25]] as const) {
          fill(color, 107 - wide / 2, 0, wide);
          fill(color, 0, 100 - wide / 2, 300, wide);
        }
        break;
      case 'SRB':
        across('#c6363c', '#0c4076', '#ffffff');
        shield(108, 92, 32, '#c6363c', '#edb92e');
        fill('#ffffff', 103, 66, 10, 56);
        fill('#ffffff', 84, 84, 48, 10);
        break;
      case 'SLO':
        across('#ffffff', '#005da4', '#ed1c24');
        shield(76, 62, 26, '#005da4', '#ed1c24');
        peaks(c, 76, 76, 42, '#ffffff');
        break;
      case 'USA':
        across(...Array.from({ length: 13 }, (_, i) => (i % 2 ? '#ffffff' : '#b22234')));
        fill('#3c3b6e', 0, 0, 120, 108);
        for (let row = 0; row < 9; row++) for (let k = 0; k < (row % 2 ? 5 : 6); k++) fill('#ffffff', 8 + k * 20 + (row % 2 ? 10 : 0), 8 + row * 11, 5, 5);
        break;
      default:
        fill('#123274');
        peaks(c, 150, 140, 170, '#ffffff');
    }
  });
