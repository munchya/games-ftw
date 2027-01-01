import * as THREE from 'three';
import type { LiftType } from '../data/lifts';
import { write } from './prints';
import { SCALE } from './world';

/** Who built each kind of lift. */
const MAKERS: Record<LiftType, string> = { button: 'POMA', chair: 'Doppelmayr', fast: 'LEITNER', gondola: 'Doppelmayr' };

const made = new Map<string, THREE.MeshStandardMaterial>();
function paper(key: string, width: number, height: number, draw: (c: CanvasRenderingContext2D) => void): THREE.MeshStandardMaterial {
  let material = made.get(key);
  if (material) return material;
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [width, height];
  draw(canvas.getContext('2d')!);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  made.set(key, (material = new THREE.MeshStandardMaterial({ map, roughness: 0.4, transparent: true, alphaTest: 0.4 })));
  return material;
}
/** One square meter to write on, seen from +z. Every sign uses it. */
export const SHEET = new THREE.PlaneGeometry(SCALE, SCALE);

/** A sign this many meters wide and tall. There is nothing to draw on outside a browser. */
function sign(wide: number, tall: number, material: () => THREE.MeshStandardMaterial): THREE.Mesh | null {
  if (typeof document === 'undefined') return null;
  const mesh = new THREE.Mesh(SHEET, material());
  mesh.scale.set(wide, tall, 1);
  return mesh;
}
/** The name of the maker, in white letters without a board behind them. */
export const makerSign = (type: LiftType): THREE.Mesh | null => sign(2.6, 0.42, () => paper(`maker ${type}`, 512, 84, c => write(c, MAKERS[type], 256, 44, 74, 490, '#f3f5f7', 'bold')));
/** The number of a tower: black on yellow, as people who look after the lift want it. */
export const numberSign = (n: number): THREE.Mesh | null => sign(0.62, 0.46, () => paper(`number ${n}`, 128, 96, c => {
  c.fillStyle = '#14161a';
  c.fillRect(0, 0, 128, 96);
  c.fillStyle = '#eab308';
  c.fillRect(5, 5, 118, 86);
  write(c, String(n), 64, 52, 78, 104, '#14161a', 'bold');
}));

const YELLOW = '#ffd23a';
const css = (hex: number): string => `#${hex.toString(16).padStart(6, '0')}`;
/** Names for what hangs on each lift. */
const KINDS: Record<LiftType, string> = { button: 'Tow lift', chair: '3-seat chairlift', fast: '4-seat chairlift', gondola: 'Gondola, 6 seats' };
/** Small boards below the beam with the ticket gates. */
export const laneSign = (text: string): THREE.Mesh | null => sign(1.02, 0.25, () => paper(`lane ${text}`, 256, 62, c => {
  c.fillStyle = '#17191d';
  c.fillRect(0, 0, 256, 62);
  write(c, text, 128, 33, 46, 230, YELLOW, 'bold');
}));
export const stopSign = (): THREE.Mesh | null => sign(0.42, 0.14, () => paper('stop', 128, 43, c => write(c, 'STOP', 64, 23, 40, 118, '#ffffff', 'bold')));
export const slowSign = (): THREE.Mesh | null => sign(3.1, 0.85, () => paper('slow', 512, 140, c => {
  c.fillStyle = YELLOW;
  c.fillRect(0, 0, 512, 140);
  c.fillStyle = '#17191d';
  for (const y of [0, 130]) c.fillRect(0, y, 512, 10);
  write(c, 'SLOW', 256, 75, 112, 430, '#17191d', 'bold');
}));
type Runs = readonly { name: string; color: number }[];
/** The tall sign next to the gates: the name of the lift, an arrow to the way in, and its runs. */
export const totemSign = (type: LiftType, name: string, runs: Runs, way: 'left' | 'right'): THREE.Mesh | null => sign(1.38, 3.05, () => paper(`totem ${type} ${name} ${way} ${runs.map(r => r.name + r.color)}`, 420, 928, c => {
  c.fillStyle = '#20262e';
  c.fillRect(0, 0, 420, 928);
  write(c, name, 210, 84, 108, 370, '#ffffff', 'bold');
  write(c, KINDS[type], 210, 166, 46, 370, '#aeb8c4', 'bold');
  // Toward the gates.
  c.fillStyle = YELLOW;
  c.beginPath();
  for (const [x, y] of [[60, 310], [170, 215], [170, 275], [355, 275], [355, 345], [170, 345], [170, 405]]) c.lineTo(way === 'left' ? x : 420 - x, y);
  c.fill();
  write(c, 'ENTRANCE', 210, 458, 66, 350, YELLOW, 'bold');
  c.fillStyle = '#3c4651';
  c.fillRect(30, 512, 360, 4);
  runs.forEach((run, i) => {
    const y = 570 + i * 78;
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.arc(62, y, 27, 0, 7);
    c.fill();
    c.fillStyle = css(run.color);
    c.beginPath();
    c.arc(62, y, 22, 0, 7);
    c.fill();
    c.font = 'bold 48px "Arial Narrow", "Helvetica Neue", Arial, sans-serif';
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.fillStyle = '#ffffff';
    c.fillText(run.name, 108, y + 2, 280);
  });
  if (!runs.length) write(c, 'No open run', 210, 600, 48, 350, '#aeb8c4', 'bold');
}));
/** A little map of what begins at the top. */
export const boardSign = (name: string, runs: Runs): THREE.Mesh | null => sign(2.1, 1.3, () => paper(`board ${name} ${runs.map(r => r.name + r.color)}`, 672, 416, c => {
  const sky = c.createLinearGradient(0, 0, 0, 416);
  sky.addColorStop(0, '#5fa3dc');
  sky.addColorStop(1, '#dcecf8');
  c.fillStyle = sky;
  c.fillRect(0, 0, 672, 416);
  for (const [color, points] of [['#c9dbee', [[0, 250], [110, 130], [220, 220], [360, 60], [500, 190], [590, 120], [672, 210], [672, 416], [0, 416]]], ['#f7fbff', [[0, 330], [150, 230], [340, 84], [520, 250], [672, 320], [672, 416], [0, 416]]]] as const) {
    c.fillStyle = color;
    c.beginPath();
    for (const [x, y] of points) c.lineTo(x, y);
    c.fill();
  }
  c.fillStyle = '#3d6b4f';
  for (let i = 0; i < 60; i++) {
    const [x, y] = [(i * 97) % 672, 300 + ((i * 53) % 100)];
    c.beginPath();
    for (const [dx, dy] of [[-6, 9], [0, -9], [6, 9]]) c.lineTo(x + dx, y + dy);
    c.fill();
  }
  c.lineCap = 'round';
  runs.forEach((run, i) => {
    c.strokeStyle = css(run.color);
    c.lineWidth = 9;
    c.beginPath();
    c.moveTo(345, 100);
    const x = 130 + i * (440 / Math.max(1, runs.length - 1 || 1));
    c.bezierCurveTo(345 + (x - 345) * 0.2, 210, x + 50, 240, x, 380);
    c.stroke();
  });
  c.strokeStyle = '#17191d';
  c.lineWidth = 4;
  c.setLineDash([12, 7]);
  c.beginPath();
  c.moveTo(345, 92);
  c.lineTo(345, 385);
  c.stroke();
  c.setLineDash([]);
  c.fillStyle = '#20262e';
  c.fillRect(0, 0, 672, 54);
  write(c, name, 336, 29, 42, 600, '#ffffff', 'bold');
}));
