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
