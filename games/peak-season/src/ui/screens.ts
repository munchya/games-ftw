import { type ModeName, MODES, WEEKS_IN_WINTER } from '../data/money';
import { type Mountain, type MountainId, MOUNTAINS } from '../data/mountains';
import type { Saved } from '../sim/resort';
import { CHALLENGE_IDS, CHALLENGES, type ChallengeId } from '../data/challenges';
import type { Review } from '../sim/season';
import { button, el, euros } from './dom';
import { photo, slopePic } from './pics';
import { medalMark } from './skiing';

/** The first screen: pick a mountain, then carry on with its saved resort or start a new one in either mode. */
export function startScreen(
  mountain: Mountain,
  saves: Record<MountainId, Saved | null>,
  pick: (id: MountainId) => void,
  carryOn: () => void,
  start: (mode: ModeName) => void,
  /** Straight to the window with races and snow parks. */
  ski: () => void,
  /** Opens the guide for new players. */
  learn: () => void,
  challenges: { won: Partial<Record<ChallengeId, number>>; saved: ReadonlySet<ChallengeId>; go(id: ChallengeId, again: boolean): void },
): HTMLElement {
  const shade = el('div', 'shade start');
  const box = el('section', 'screen');
  shade.append(box);
  box.append(el('h1', '', 'Peak Season'), el('p', 'lead', 'Build your own ski resort on a real mountain. Then race on its slopes and trails yourself.'));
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
    box.append(resume);
    if (saved.slopes.length > 0 || saved.trails?.length) {
      const race = button('', ski, 'mode race');
      race.append(photo('racer'), el('strong', '', 'Ski and race'), el('span', '', 'Slalom, downhill, snow park and cross-country in your own resort'));
      box.append(race);
    }
    box.append(el('h2', '', `Or start again on ${mountain.name}`));
  } else {
    const guide = button('', learn, 'mode learn');
    guide.append(photo('guide-ways'), el('strong', '', 'New here?'), el('span', '', 'See how to build your first resort'));
    box.append(guide, el('h2', '', 'How do you want to play?'));
  }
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
  const list = el('div', 'challenges');
  for (const id of CHALLENGE_IDS) {
    const { name, hint, mountain: where, weeks } = CHALLENGES[id];
    const own = challenges.saved.has(id);
    const card = el('div', 'challenge');
    const go = button('', () => challenges.go(id, false), 'mode');
    const stars = challenges.won[id] ?? 0;
    const text = el('strong', '', name);
    if (stars) {
      const mark = el('i', 'stars', '★'.repeat(stars));
      mark.setAttribute('aria-label', `Won with ${stars} ${stars === 1 ? 'star' : 'stars'}`);
      text.append(' ', mark);
    }
    go.append(text, el('span', '', hint), el('small', '', own ? 'Continue' : `${MOUNTAINS[where].name}, ${weeks} weeks`));
    card.append(go);
    if (own) card.append(button('Start over', () => challenges.go(id, true), 'quiet'));
    list.append(card);
  }
  box.append(modes, el('h2', '', 'Or take on a challenge'), list, ...(saved ? [button('How to play', learn, 'quiet')] : []), button('All games', () => location.assign('../'), 'quiet'), el('small', 'credit', `${mountain.credit} People: MakeHuman, CC0.`));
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

/** What a window over the game looks like: a photo, a title, some content, and what to do next. */
function sheet(kind: string, pic: Parameters<typeof photo>[0], title: string, text: string): { shade: HTMLElement; box: HTMLElement; actions: HTMLElement } {
  const shade = el('div', 'shade');
  const box = el('section', `screen closed ${kind}`);
  shade.append(box);
  box.append(photo(pic), el('h1', '', title), el('p', '', text));
  return { shade, box, actions: el('div', 'actions') };
}

const stars = (rating: number): HTMLElement => {
  const node = el('p', 'rating');
  node.setAttribute('role', 'img');
  node.setAttribute('aria-label', `${rating} of 5 stars`);
  for (let i = 0; i < 5; i++) node.append(el('i', rating >= i + 1 ? 'full' : rating > i ? 'half' : '', '★'));
  return node;
};

/** The end of a winter: how it went, and whether it was better than the one before. */
export function reviewScreen(resort: string, now: Review, before: Review | null, next: () => void): HTMLElement {
  const words = now.rating >= 4.5 ? 'A winter people will talk about for years.' : now.rating >= 3.5 ? 'A strong winter. Guests will be back.' : now.rating >= 2.5 ? 'A decent winter, with room to grow.' : 'A hard winter. The next one can only get better.';
  const { shade, box, actions } = sheet('review', now.slope ? slopePic({ use: now.slope.use as 'ski', color: now.slope.color as 'blue' }) : 'mountainRestaurant', `Winter ${now.winter} in ${resort}`, words);
  box.append(stars(now.rating));
  const facts = el('dl');
  const whole = (n: number) => n.toLocaleString('en');
  const fact = (name: string, value: string, change: number | null = null, write = whole) => {
    const row = el('div');
    const dd = el('dd', '', value);
    if (change !== null && Math.round(change) !== 0) dd.append(' ', el('small', change > 0 ? 'up' : 'down', `${change > 0 ? '+' : ''}${write(change)}`));
    row.append(el('dt', '', name), dd);
    facts.append(row);
  };
  const than = (key: 'guests' | 'profit' | 'most') => (before && before.weeks === now.weeks ? now[key] - before[key] : null);
  fact('Guests', whole(now.guests), than('guests'));
  fact('Profit', euros(now.profit), than('profit'), euros);
  fact('Busiest moment', `${whole(now.most)} people`, than('most'));
  if (now.top) fact('Best week', `Week ${now.top.week}, ${euros(now.top.profit)}`);
  if (now.slope) fact('Favorite slope', `${now.slope.name}, ${whole(now.slope.runs)} runs`);
  fact('What guests say', now.stars === null ? 'No ratings yet' : `${now.stars.toFixed(1)} of 5`);
  if (now.records) fact('Your own records', `${now.records}`);
  const won = now.medals.flatMap((n, i) => (n ? [[n, i + 1] as const] : []));
  if (won.length) {
    fact('Your medals', '');
    for (const [n, rank] of won) facts.lastElementChild!.lastElementChild!.append(`${n} × `, medalMark(rank), ' ');
  }
  if ((now.weeks ?? WEEKS_IN_WINTER) < WEEKS_IN_WINTER) box.append(el('p', '', `Only the last ${now.weeks === 1 ? 'week was' : `${now.weeks} weeks were`} counted. Winter reviews were new then.`));
  box.append(facts);
  actions.append(button(`On to winter ${now.winter + 1}`, next, 'main'));
  box.append(actions);
  return shade;
}

/** A challenge is over. `won` is the number of stars, 0 if time ran out. */
export function challengeScreen(id: ChallengeId, won: number, weeks: number, aims: { text: string; now: string; ok: boolean }[], on: (() => void) | null, again: () => void, leave: () => void): HTMLElement {
  const { name, mountain } = CHALLENGES[id];
  const { shade, box, actions } = sheet(won ? 'review' : '', mountain, won ? 'You did it!' : 'Not this time', won ? `${name}, finished in ${weeks} ${weeks === 1 ? 'week' : 'weeks'}. ${won < 3 ? 'Faster gives more stars.' : 'Nobody could have done it better.'}` : `${name}: time is up. This is how far you got.`);
  if (won) {
    const row = el('p', 'rating');
    row.setAttribute('role', 'img');
    row.setAttribute('aria-label', `${won} of 3 stars`);
    for (let i = 0; i < 3; i++) row.append(el('i', i < won ? 'full' : '', '★'));
    box.append(row);
  }
  const list = el('ul', 'wishes');
  list.append(...aims.map(a => el('li', a.ok ? 'ok' : '', `${a.text} (${a.now})`)));
  box.append(list);
  if (on) actions.append(button('Keep playing', on, 'main'));
  actions.append(button('Try again', again, on ? '' : 'main'), button('Main menu', leave));
  box.append(actions);
  return shade;
}
