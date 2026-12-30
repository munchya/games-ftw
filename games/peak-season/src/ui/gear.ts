import { BOARDS, type Design, fullName, NORDIC_SKIS, SKIS } from '../data/brands';
import type { Gear } from '../view/ride';
import { el } from './dom';
import type { Liked } from './storage';

const PARTS: Record<keyof Liked, { designs: Design[]; name: string; gear: Gear }> = {
  ski: { designs: SKIS, name: 'Your skis', gear: 'skis' },
  board: { designs: BOARDS, name: 'Your snowboard', gear: 'board' },
  nordic: { designs: NORDIC_SKIS, name: 'Your cross-country skis', gear: 'nordic' },
};
export const GEAR_PARTS = Object.keys(PARTS) as (keyof Liked)[];
export const gearOf = (part: keyof Liked): Gear => PARTS[part].gear;

/** A list to choose skis or a board from. All lists share `liked`; `show` picks up what was chosen in another one. */
export function gearChoice(part: keyof Liked, liked: Liked, like: (liked: Liked) => void): { node: HTMLSelectElement; show(): void } {
  const { designs, name } = PARTS[part];
  const node = el('select');
  node.setAttribute('aria-label', name);
  node.append(...designs.map((d, i) => new Option(fullName(d), `${i}`)));
  const show = () => {
    if (node.value !== `${liked[part]}`) node.value = `${liked[part]}`;
  };
  show();
  node.addEventListener('change', () => {
    liked[part] = Number(node.value);
    like(liked);
    node.blur();
  });
  return { node, show };
}
