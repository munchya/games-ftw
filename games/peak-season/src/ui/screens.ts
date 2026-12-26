import { type ModeName, MODES, WEEKS_IN_WINTER } from '../data/money';
import type { Mountain } from '../data/mountains';
import type { Saved } from '../sim/resort';
import { button, el, euros } from './dom';

function screen(title: string, text: string): { shade: HTMLElement; box: HTMLElement } {
  const shade = el('div', 'shade');
  const box = el('section', 'screen');
  box.append(el('h1', '', title), el('p', '', text));
  shade.append(box);
  return { shade, box };
}

/** The first screen: carry on with a saved resort, or start a new one in either mode. */
export function startScreen(mountain: Mountain, saved: Saved | null, carryOn: () => void, start: (mode: ModeName) => void): HTMLElement {
  const { shade, box } = screen('Peak Season', `Build your own ski resort on the real ${mountain.name} in ${mountain.country}.`);
  if (saved) {
    const { weeks, money } = saved.business;
    const resume = button('', carryOn, 'mode resume');
    resume.append(
      el('strong', '', 'Continue'),
      el('span', '', `${MODES[saved.mode].name}, winter ${Math.floor(weeks / WEEKS_IN_WINTER) + 1}, week ${(weeks % WEEKS_IN_WINTER) + 1}, ${euros(money)}`),
    );
    box.append(resume, el('h2', '', 'Or start a new resort'));
  } else box.append(el('h2', '', 'How do you want to play?'));
  const modes = el('div', 'modes');
  const picks = (Object.keys(MODES) as ModeName[]).map(name => {
    const { name: title, hint, money } = MODES[name];
    const hintNode = el('span', '', hint);
    let sure = false;
    const pick = button('', () => {
      if (!saved || sure) return start(name);
      sure = true;
      hintNode.textContent = 'This replaces your saved resort. Click again to start.';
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
  const { shade, box } = screen('The resort has closed', 'The money ran out, and the bank won’t help again. Every good boss learns from it.');
  const actions = el('div', 'actions');
  actions.append(button(`Go back to the start of winter ${winter}`, back, 'main'), button('Main menu', leave));
  box.append(actions);
  return shade;
}
