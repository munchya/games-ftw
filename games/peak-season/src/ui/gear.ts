import { BOARDS, type Design, fullName, NORDIC_SKIS, SKIS } from '../data/brands';
import type { Gear } from '../view/ride';
import { el } from './dom';
import { SHELLS, SUITS } from '../data/suits';
import type { Liked } from './storage';

/** What can be chosen from the lists of brands. */
export type Part = 'ski' | 'board' | 'nordic';

const PARTS: Record<Part, { designs: Design[]; name: string; gear: Gear }> = {
  ski: { designs: SKIS, name: 'Your skis', gear: 'skis' },
  board: { designs: BOARDS, name: 'Your snowboard', gear: 'board' },
  nordic: { designs: NORDIC_SKIS, name: 'Your cross-country skis', gear: 'nordic' },
};
export const GEAR_PARTS = Object.keys(PARTS) as Part[];
export const gearOf = (part: Part): Gear => PARTS[part].gear;

/** A list to choose skis or a board from. All lists share `liked`; `show` picks up what was chosen in another one. */
export function gearChoice(part: Part, liked: Liked, like: (liked: Liked) => void): { node: HTMLSelectElement; show(): void } {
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

/** Buttons in the colors of all suits, or of all helmets. After the last suit comes the jacket. */
export function swatches(part: 'suit' | 'shell', liked: Liked, like: (liked: Liked) => void): { node: HTMLElement; show(): void } {
  const node = el('div', 'swatches');
  node.setAttribute('role', 'group');
  node.setAttribute('aria-label', part === 'suit' ? 'Your suit' : 'Your helmet');
  const name = el('span', 'name');
  const all = part === 'suit' ? [...SUITS.map(s => ({ name: s.name, paint: `linear-gradient(135deg, ${s.base} 45%, ${s.look === 'race' || s.look === 'carbon' ? s.bright[0] : s.second} 45% 72%, ${s.look === 'race' ? s.second : s.bright[1]} 72%)` })), { name: 'Jacket and trousers', paint: 'linear-gradient(180deg, #f4511e 55%, #1f2a44 55%)' }]
    : SHELLS.map(s => ({ name: s.name, paint: s.glitter ? `repeating-conic-gradient(${s.color} 0 8%, #ffffff 8% 11%, ${s.color} 11% 19%, #00000055 19% 21%)` : s.color }));
  const nodes = all.map((one, i) => {
    const pick = el('button');
    pick.type = 'button';
    pick.title = one.name;
    pick.setAttribute('aria-label', one.name);
    pick.style.background = one.paint;
    pick.addEventListener('click', () => {
      liked[part] = i;
      like(liked);
      show();
    });
    return pick;
  });
  const show = () => {
    nodes.forEach((n, i) => n.setAttribute('aria-pressed', `${i === liked[part]}`));
    name.textContent = all[liked[part]].name;
  };
  show();
  node.append(...nodes, name);
  return { node, show };
}
