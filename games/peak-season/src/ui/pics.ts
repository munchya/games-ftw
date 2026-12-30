import type { BuildingType } from '../data/buildings';
import type { LiftType } from '../data/lifts';
import type { MountainId } from '../data/mountains';
import type { SlopeColor, SlopeUse } from '../data/slopes';
import { el } from './dom';

export type Pic = BuildingType | LiftType | SlopeColor | MountainId | 'park' | 'sledge' | 'skier' | 'boarder' | 'racer' | 'guide-ways' | 'guide-draw';

const files = import.meta.glob<string>('../pics/*.webp', { eager: true, query: '?url', import: 'default' });

/** Photos taken in the game itself, so what they show is what gets built. */
export const picUrl = (pic: Pic): string => files[`../pics/${pic}.webp`];

/** A photo. The words next to it already say what it shows. */
export function photo(pic: Pic, className = 'photo'): HTMLImageElement {
  const img = el('img', className);
  img.alt = '';
  img.draggable = false;
  img.decoding = 'async';
  img.src = picUrl(pic);
  return img;
}

export function setPhoto(img: HTMLImageElement, pic: Pic): void {
  if (img.dataset.pic === pic) return;
  img.dataset.pic = pic;
  img.src = picUrl(pic);
}

/** Until there is a photo of one. */
export const TRAIL_PIC: Pic = 'green';
export const slopePic = ({ use, color }: { use: SlopeUse; color: SlopeColor }): Pic => (use === 'park' || use === 'sledge' ? use : use === 'trail' ? TRAIL_PIC : color);
