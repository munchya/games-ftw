import { type SlopeColor } from '../data/slopes';
import { button, el } from './dom';
import { type Pic, photo } from './pics';
import { closeButton } from './window';

interface Chapter {
  name: string;
  pic: Pic;
  /** One sentence that says what the chapter is about. */
  lead: string;
  body(): HTMLElement[];
}

/** A first bold sentence and what it means. */
type Point = [string, string];

function list(kind: 'ol' | 'ul', points: Point[]): HTMLElement {
  const node = el(kind);
  node.append(
    ...points.map(([what, why]) => {
      const item = el('li');
      item.append(el('strong', '', what), ` ${why}`);
      return item;
    }),
  );
  return node;
}

function table(rows: [string | HTMLElement, string][]): HTMLElement {
  const node = el('dl');
  for (const [name, text] of rows) {
    const row = el('div');
    const term = el('dt');
    term.append(name);
    row.append(term, el('dd', '', text));
    node.append(row);
  }
  return node;
}

const color = (name: SlopeColor): HTMLElement => {
  const node = el('span', `piste ${name}`, name[0].toUpperCase() + name.slice(1));
  return node;
};

const CHAPTERS: Chapter[] = [
  {
    name: 'Your first resort',
    pic: 'guide-town',
    lead: 'Five steps take you from an empty mountain to the first happy guests.',
    body: () => [
      list('ol', [
        ['Build a lift.', 'Open Lifts and pick the chairlift. Yellow signs show good ways up. Click at the start of an arrow, then at its tip.'],
        ['Draw a slope.', 'Pick Slope. Click at the top of the lift, then a few times on the way down, and finish at the village or at the bottom of the lift.'],
        ['Build a ski rental and a restaurant.', 'They are under Buildings, in Food and skiing. Place them inside the orange line.'],
        ['Build a budget hotel.', 'More people can stay, and they pay for their rooms.'],
        ['Let time run and look around.', 'Complaints appear on the left. Click one to see what helps.'],
      ]),
      el('p', 'hint', 'New to games like this? Start with Bluebird Day. It has lots of money, and you can’t lose.'),
    ],
  },
  {
    name: 'Which way is up?',
    pic: 'guide-ways',
    lead: 'As soon as you pick a lift, the mountain is colored by height.',
    body: () => [
      list('ul', [
        ['Yellow, orange and red are higher than the village.', 'Blue is lower. Lifts out of the village should lead to orange or red.'],
        ['The arrows are suggestions.', 'Each says how far up it goes, and how hard a slope back down would be. You can build anywhere else, too.'],
        ['The small arrow at the mouse', 'points straight up the mountain while you build a lift, and straight down while you draw a slope.'],
        ['Numbers like +213', 'on a peak say how many meters it is above the village.'],
        ['The mountain button at the top right', 'shows the colors at any time. In the box with the colors you can switch between height and steepness.'],
      ]),
      el('p', 'hint', 'Lost? The button with four corners brings the view back, with the mountain in front of you.'),
    ],
  },
  {
    name: 'Slopes',
    pic: 'guide-draw',
    lead: 'The steepest part of a slope decides its color, and the color decides who can ski it.',
    body: () => [
      table([
        [color('green'), 'Flat. Beginners love it, good skiers get bored.'],
        [color('blue'), 'Gentle. Almost everyone likes it, so it is the best one to start with.'],
        [color('red'), 'Steep. Too hard for beginners.'],
        [color('black'), 'Very steep. Only for experts.'],
      ]),
      list('ul', [
        ['Too steep?', 'Don’t go straight down. A few clicks to the side make a bend, and the slope gets easier.'],
        ['Too crowded?', 'Click the slope and make it wider, or build another one next to it.'],
        ['Snow park or sledge run?', 'Choose it while drawing. Parks are for good skiers, sledge runs for families.'],
      ]),
    ],
  },
  {
    name: 'Happy guests',
    pic: 'restaurant',
    lead: 'Happy guests give more stars, and stars bring more guests.',
    body: () => [
      table([
        ['Long queue', 'Build a second lift, or click the lift and turn it into a faster one.'],
        ['Hungry', 'Another restaurant, or a mountain hut close to the slopes.'],
        ['No skis to rent', 'Another ski rental.'],
        ['Bumpy slopes', 'A groomer garage. Groomers work at night.'],
        ['No way to get here', 'Open Travel: car parks, buses, a railway and flights.'],
        ['Accidents', 'Ski patrol.'],
      ]),
      el('p', 'hint', 'Click any skier to read about their day, and Follow to go along with them.'),
    ],
  },
  {
    name: 'Money',
    pic: 'familyHotel',
    lead: 'Most of the money comes from ski passes, rooms and food. Wages and electricity cost the most.',
    body: () => [
      list('ul', [
        ['Set the ski pass price.', 'The Money window says what guests find fair. Stay close to it, and raise it as the resort grows.'],
        ['Watch the staff and the electricity.', 'When one runs out, nothing more can be built. Staff housing and power stations add more. The Resort window shows both.'],
        ['Don’t spend everything at once.', 'Keep some money for a storm or a broken lift.'],
        ['Goals pay rewards.', 'The next one is always on the left. Click it to see them all.'],
      ]),
      el('p', 'hint', 'In Mountain Boss you can borrow from the bank. It charges interest every week, so pay it back when you can.'),
    ],
  },
  {
    name: 'Snow and nights',
    pic: 'groomer',
    lead: 'A winter has 16 weeks. The weather changes, and every four weeks a night falls.',
    body: () => [
      list('ul', [
        ['Slopes wear out during the day.', 'At night the lifts stop, everyone skis home and the groomers make the snow smooth again.'],
        ['Too little snow?', 'Click a slope and add snow cannons. They work when it is cold.'],
        ['A lot of new snow?', 'Steep slopes can close because of avalanches. Ski patrol opens them again. Click the weather to see the danger.'],
        ['Lifts get old.', 'Service them now and then, or they stop with people on them.'],
      ]),
      el('p', 'hint', 'After each winter you see how it went, compared with the one before.'),
    ],
  },
  {
    name: 'Ski it yourself',
    pic: 'racer',
    lead: 'Everything you build can be skied: slalom, downhill, snow park or just for fun.',
    body: () => [
      table([
        ['← →', 'Turn'],
        ['↑', 'Go faster'],
        ['↓', 'Brake'],
        ['Space', 'Jump, and grab the skis in the air'],
        ['R', 'Start again'],
        ['Esc', 'Stop skiing'],
      ]),
      list('ul', [
        ['Open Ski & race', 'at the bottom and choose a slope.'],
        ['At the start of a race,', 'press ↑ at “Go!”, and again each time the bar turns yellow. Then follow the blue and red line through the gates.'],
        ['On a phone,', 'hold the left or right side of the screen to turn.'],
      ]),
    ],
  },
  {
    name: 'Mouse and keys',
    pic: 'skier',
    lead: 'You only need the mouse. The keys are faster.',
    body: () => [
      table([
        ['Drag', 'Move the map'],
        ['Right-drag', 'Turn the map. On a phone, use two fingers'],
        ['Scroll', 'Zoom in and out'],
        ['L, S, B', 'Lifts, slope, buildings'],
        ['K', 'Ski & race'],
        ['M, R, T', 'Money, resort, travel'],
        ['H', 'This guide'],
        ['Space', 'Pause'],
        ['Backspace', 'Take back the last point of a slope'],
        ['Enter', 'Finish the slope'],
        ['Esc', 'Cancel or close'],
      ]),
      el('p', 'hint', 'The resort saves itself in this browser every few seconds. Clearing the browser’s data deletes it.'),
    ],
  },
];

/** How everything works, for somebody who has never played. */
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
    const { name, pic, lead, body } = CHAPTERS[i];
    page.replaceChildren(photo(pic), el('h2', '', name), el('p', 'lead', lead), ...body());
    page.scrollTop = 0;
    picks.forEach((pick, k) => pick.setAttribute('aria-pressed', `${k === i}`));
    // Only sideways, on a phone.
    pages.scrollLeft = picks[i].offsetLeft - pages.clientWidth / 2 + picks[i].offsetWidth / 2;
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
