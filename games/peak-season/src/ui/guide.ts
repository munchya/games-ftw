import { button, el } from './dom';
import { type Pic, photo } from './pics';
import { closeButton } from './window';

/** A picture, what it is about, and a few words. Nobody reads more than that. */
type Tile = [pic: Pic, title: string, text: string];

/** `steps` are numbered. */
function tiles(kind: 'steps' | 'slopes' | 'fixes', all: Tile[]): HTMLElement {
  const node = el(kind === 'steps' ? 'ol' : 'ul', `tiles ${kind}`);
  node.append(
    ...all.map(([pic, title, text]) => {
      const item = el('li');
      item.append(photo(pic), el('strong', '', title), el('span', '', text));
      return item;
    }),
  );
  return node;
}

function keys(title: string, rows: [string, string][]): HTMLElement {
  const node = el('dl');
  node.append(
    el('h2', '', title),
    ...rows.map(([key, text]) => {
      const row = el('div');
      row.append(el('dt', '', key), el('dd', '', text));
      return row;
    }),
  );
  return node;
}

const CHAPTERS: { name: string; body(): HTMLElement[] }[] = [
  {
    name: 'Build',
    body: () => [
      tiles('steps', [
        ['guide-ways', 'Build a lift', 'Follow a yellow arrow. Red is high, blue is low.'],
        ['guide-draw', 'Draw a slope', 'Click from the top back down to the lift.'],
        ['rental', 'Add ski rental and food', 'Inside the orange line.'],
        ['budgetHotel', 'Add a hotel', 'More guests, more money.'],
      ]),
    ],
  },
  {
    name: 'Slopes',
    body: () => [
      tiles('slopes', [
        ['green', 'Green', 'Beginners'],
        ['blue', 'Blue', 'Almost everyone. Start here.'],
        ['red', 'Red', 'Good skiers'],
        ['black', 'Black', 'Experts only'],
      ]),
      el('p', 'hint', 'Too steep? Draw bends.'),
    ],
  },
  {
    name: 'Trails',
    body: () => [
      tiles('slopes', [
        ['trail', 'Draw a trail', 'Pick Slope, then Cross-country trail. Click a loop that starts and ends in the village.'],
        ['nordic', 'Cross-country skiers', 'They come for the trail and need no lift, only ski rental and a restaurant.'],
      ]),
      el('p', 'hint', 'Click a trail to ski it yourself, for fun or in a race.'),
    ],
  },
  {
    name: 'Guests',
    body: () => [
      tiles('slopes', [
        ['familyHotel', 'Families', 'Easy fun for everyone'],
        ['racer', 'Sport skiers', 'Steep slopes and a bar'],
        ['luxuryHotel', 'Luxury guests', 'The best of everything'],
        ['chalets', 'Celebrities', 'Private chalets and flights'],
      ]),
      el('p', 'hint', 'Give a group all it needs, and the next one comes. Good spots earn more: watch the ring while you build.'),
    ],
  },
  {
    name: 'Problems',
    body: () => [
      tiles('fixes', [
        ['fast', 'Long queues', 'Faster lift'],
        ['mountainRestaurant', 'Hungry guests', 'Restaurant'],
        ['groomer', 'Bumpy slopes', 'Groomer garage'],
        ['patrol', 'Accidents', 'Ski patrol'],
        ['parking', 'Guests can’t get here', 'Car park or buses'],
        ['housing', 'No staff left', 'Staff housing'],
        ['power', 'No electricity left', 'Power station'],
        ['familyHotel', 'Little money', 'Fair pass price, more hotels'],
        ['street', 'Places earn too little', 'Different places on one street'],
      ]),
    ],
  },
  {
    name: 'Controls',
    body: () => {
      const both = el('div', 'keys');
      both.append(
        keys('Map', [['Drag', 'Move'], ['Right-drag', 'Turn'], ['Scroll', 'Zoom'], ['Space', 'Pause'], ['Enter', 'Finish a slope'], ['Esc', 'Cancel']]),
        keys('Skiing', [['← →', 'Turn'], ['↑', 'Faster, push at the start'], ['↓', 'Brake'], ['Space', 'Jump'], ['R', 'Start again'], ['Esc', 'Stop']]),
        keys('Cross-country', [['← →', 'One leg after the other, in rhythm'], ['↑', 'Both poles, tuck downhill'], ['↓', 'Brake']]),
      );
      return [both, el('p', 'hint', 'On a phone: two fingers turn the map. When skiing, hold the left or right side to turn. On a trail, tap left and right in turn, and swipe to change tracks.')];
    },
  },
];

/** The game in six pages of pictures, for somebody who has never played. */
export function guideScreen(close: () => void): HTMLElement {
  const shade = el('div', 'shade');
  const box = el('section', 'manual');
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', 'How to play');
  box.tabIndex = -1;
  const pages = el('nav', 'pages');
  const page = el('article');
  const steps = el('footer');
  let at = 0;
  const open = (i: number) => {
    at = i;
    page.replaceChildren(...CHAPTERS[i].body());
    page.scrollTop = 0;
    picks.forEach((pick, k) => pick.setAttribute('aria-pressed', `${k === i}`));
    const next = CHAPTERS[i + 1];
    steps.replaceChildren(...(i > 0 ? [button('Back', () => open(i - 1))] : []), next ? button(`Next: ${next.name}`, () => open(i + 1), 'main') : button('Start playing', leave, 'main'));
  };
  const leave = () => {
    document.removeEventListener('keydown', press, true);
    close();
  };
  const press = (event: KeyboardEvent) => {
    // Another screen may have taken its place.
    if (!shade.isConnected) return document.removeEventListener('keydown', press, true);
    if (event.key === 'Escape') leave();
    else if (event.key === 'ArrowRight' && at < CHAPTERS.length - 1) open(at + 1);
    else if (event.key === 'ArrowLeft' && at > 0) open(at - 1);
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
  const picks = CHAPTERS.map(({ name }, i) => button(name, () => open(i)));
  pages.append(el('h1', '', 'How to play'), ...picks);
  box.append(pages, page, steps, closeButton(leave));
  shade.append(box);
  open(0);
  // Once it is on the page.
  queueMicrotask(() => {
    document.addEventListener('keydown', press, true);
    box.focus();
  });
  return shade;
}
