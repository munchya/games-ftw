import { type ModeName, MODES, WEEKS_IN_WINTER } from '../data/money';
import { type Mountain, type MountainId, MOUNTAINS } from '../data/mountains';
import type { Saved } from '../sim/resort';
import { button, el, euros } from './dom';
import { photo } from './pics';

/** The first screen: pick a mountain, then carry on with its saved resort or start a new one in either mode. */
export function startScreen(
  mountain: Mountain,
  saves: Record<MountainId, Saved | null>,
  pick: (id: MountainId) => void,
  carryOn: () => void,
  start: (mode: ModeName) => void,
): HTMLElement {
  const shade = el('div', 'shade start');
  const box = el('section', 'screen');
  shade.append(box);
  box.append(el('h1', '', 'Peak Season'), el('p', 'lead', 'Build your own ski resort on a real mountain.'));
  const saved = saves[mountain.id];
  const when = ({ business: { weeks } }: Saved) => `Winter ${Math.floor(weeks / WEEKS_IN_WINTER) + 1}, week ${(weeks % WEEKS_IN_WINTER) + 1}`;
  const mountains = el('div', 'mountains');
  for (const m of Object.values(MOUNTAINS)) {
    const own = saves[m.id];
    const card = button('', () => m !== mountain && pick(m.id), 'mountain');
    card.append(photo(m.id), el('strong', '', m.name), el('small', '', `${m.country}, ${m.level.toLowerCase()}`));
    if (own) card.append(el('small', 'own', when(own)));
    card.setAttribute('aria-pressed', `${m === mountain}`);
    mountains.append(card);
  }
  box.append(mountains, el('p', 'about', mountain.hint));
  if (saved) {
    const resume = button('', carryOn, 'mode resume');
    resume.append(el('strong', '', `Continue ${mountain.name}`), el('span', '', `${MODES[saved.mode].name}, ${when(saved).toLowerCase()}, ${euros(saved.business.money)}`));
    box.append(resume, el('h2', '', `Or start again on ${mountain.name}`));
  } else box.append(el('h2', '', 'How do you want to play?'));
  const modes = el('div', 'modes');
  const picks = (Object.keys(MODES) as ModeName[]).map(name => {
    const { name: title, hint, money } = MODES[name];
    const hintNode = el('span', '', hint);
    let sure = false;
    const pick = button('', () => {
      if (!saved || sure) return start(name);
      sure = true;
      hintNode.textContent = `This replaces your resort on ${mountain.name}. Click again to start.`;
      pick.classList.add('sure');
    }, 'mode');
    pick.append(el('strong', '', title), hintNode, el('small', '', `Start with ${euros(money)}`));
    return pick;
  });
  modes.append(...picks);
  box.append(modes, button('All games', () => location.assign('../'), 'quiet'), el('small', 'credit', mountain.credit));
  return shade;
}

export function closedScreen(winter: number, back: () => void, leave: () => void): HTMLElement {
  const shade = el('div', 'shade');
  const box = el('section', 'screen closed');
  shade.append(box);
  box.append(photo('mountainRestaurant'), el('h1', '', 'The resort has closed'), el('p', '', 'The money ran out, and the bank won’t help again. Every good boss learns from it.'));
  const actions = el('div', 'actions');
  actions.append(button(`Go back to the start of winter ${winter}`, back, 'main'), button('Main menu', leave));
  box.append(actions);
  return shade;
}
