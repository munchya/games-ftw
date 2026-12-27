import * as THREE from 'three';
import { COLS, ROWS } from '../data/maps';
import type { Track } from '../sim/path';
import { many, type Place } from './places/common';

/** Just above the counter, and just above the things that lie on special tiles. */
const LOW = 0.012;
const HIGH = 0.068;

/** A square with round corners, as a path to draw or to cut out. */
function rounded<T extends THREE.Path>(path: T, size: number, corner: number): T {
  const h = size / 2;
  path.moveTo(-h + corner, -h);
  path.lineTo(h - corner, -h).quadraticCurveTo(h, -h, h, -h + corner);
  path.lineTo(h, h - corner).quadraticCurveTo(h, h, h - corner, h);
  path.lineTo(-h + corner, h).quadraticCurveTo(-h, h, -h, h - corner);
  path.lineTo(-h, -h + corner).quadraticCurveTo(-h, -h, -h + corner, -h);
  return path;
}

function frame(outer: number, inner: number, corner: number): THREE.BufferGeometry {
  const shape = rounded(new THREE.Shape(), outer, corner);
  shape.holes.push(rounded(new THREE.Path(), inner, corner - (outer - inner) / 2));
  return new THREE.ShapeGeometry(shape, 5).rotateX(-Math.PI / 2);
}

/** A pad on every tile a tower can stand on. Its dark and light edges show up on any surface. */
export function tilePads(track: Track, { fill, strength, edge }: Place['pads']): THREE.InstancedMesh[] {
  const places: { at: [number, number, number] }[] = [];
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (track.isBuildable(x, y)) places.push({ at: [x, track.zoneAt(x, y) ? HIGH : LOW, y] });
    }
  }
  const layers: [THREE.BufferGeometry, number, number][] = [
    [new THREE.ShapeGeometry(rounded(new THREE.Shape(), 0.82, 0.1), 5).rotateX(-Math.PI / 2), fill, strength],
    [frame(0.94, 0.87, 0.15), edge, 0.42],
    [frame(0.87, 0.82, 0.115), 0xfff6e0, 0.5],
  ];
  return layers.map(([geometry, color, opacity]) => {
    const pads = many(geometry, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }), places);
    // Over the frost, flour and shade on the ground, under rings and stains.
    pads.renderOrder = -1;
    return pads;
  });
}

/** Lights the pads up while the player is looking for a place for a tower. */
export function lightPads(pads: THREE.InstancedMesh[], lit: boolean): void {
  for (const [i, pad] of pads.entries()) {
    const look = pad.material as THREE.MeshBasicMaterial;
    look.userData.opacity ??= look.opacity;
    // Mostly the edges: a strong fill would hide the surface. Every map has three layers, the fill first.
    look.opacity = look.userData.opacity * (lit ? (i % 3 === 0 ? 1.25 : 1.8) : 1);
  }
}
