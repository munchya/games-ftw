import { LEVEL_NAMES, type LevelName, LEVELS, MEDALS, NO_RACES, RACE_KINDS, type RaceKind, RACES, TRAIL_KINDS } from '../data/race';
import { clockText, raceable } from '../sim/race';
import { SHOW } from '../data/tricks';
import { medalPoints } from '../sim/tricks';
import { cupKey, PARK_CUP, type Resort, type SlopeState } from '../sim/resort';
import type { Graphics } from '../view/light';
import { type Gear, gearFor } from '../view/ride';
import { button, el, euros, setText } from './dom';
import type { gearChoice, swatches } from './gear';
import type { Mirror } from '../view/mirror';
import { photo, slopePic } from './pics';
import { windowHead } from './window';

const TABS = { race: 'Race', trail: 'Cross-country', park: 'Snow park', free: 'Just ski' } as const;
type Tab = keyof typeof TABS;
const GRAPHICS: Record<Graphics, [name: string, hint: string]> = {
  auto: ['Automatic', 'As beautiful as this device can show it smoothly'],
  high: ['High', 'Soft shade and glow, even if it gets slower'],
  simple: ['Simple', 'For slower devices, and to save battery'],
};
const GEAR: Record<Gear, string> = { skis: 'Ski', board: 'Snowboard', sledge: 'Sledge', nordic: 'Just ski' };

export const medalMark = (rank: number): HTMLElement => {
  const node = el('i', `medal rank${rank}`, `${rank}`);
  node.setAttribute('role', 'img');
  node.setAttribute('aria-label', `${MEDALS[rank - 1]} medal`);
  return node;
};

export interface SkiActions {
  ride(slope: number, gear: Gear, race?: RaceKind, level?: LevelName): void;
  close(): void;
  /** Starts drawing a slope. */
  draw(): void;
  /** The same for a cross-country trail. */
  drawTrail(): void;
  /** The list of cross-country skis. */
  skis: ReturnType<typeof gearChoice>;
  /** The list of skis for slopes, the suits, the helmets, and a picture of all that. */
  outfit: { skis: ReturnType<typeof gearChoice>; suit: ReturnType<typeof swatches>; shell: ReturnType<typeof swatches>; mirror: Mirror };
  /** Whether there can be races now. */
  readonly day: boolean;
  /** Opens the window of a slope. */
  show(slope: number): void;
  /** How much is drawn while skiing. */
  graphics: Graphics;
}

/** Everything the player can do on their own skis, in one place. */
export class SkiPanel {
  readonly node = el('section', 'money skiing');
  private tab: Tab = 'race';
  private level: LevelName | null = null;
  private readonly tabs = new Map<Tab, HTMLButtonElement>();
  private readonly lead = el('p');
  private readonly levels = el('div', 'choice levels-of-race');
  private readonly list = el('div', 'runs');
  private readonly skis = el('div');
  private readonly outfit = el('div', 'outfit');
  private shown = '';

  constructor(
    private readonly resort: Resort,
    private readonly actions: SkiActions,
  ) {
    this.node.hidden = true;
    if (resort.slopes.length === 0 && resort.trails.length > 0) this.tab = 'trail';
    const tabs = el('div', 'tabs');
    for (const tab of Object.keys(TABS) as Tab[]) {
      const node = button(TABS[tab], () => (this.tab = tab));
      this.tabs.set(tab, node);
      tabs.append(node);
    }
    this.node.append(windowHead('Ski it yourself', 'racer', actions.close), tabs, this.levels, this.lead, this.list, this.skis, this.outfit, this.picture());
    const { skis, suit, shell, mirror } = actions.outfit;
    const choices = el('div', 'choices');
    for (const [text, { node }] of [['Your suit', suit], ['Your helmet', shell], ['Your skis', skis]] as const) {
      const row = el('div');
      row.append(el('span', '', text), node);
      choices.append(row);
    }
    this.outfit.append(mirror.node, choices);
    const label = el('label', 'graphics');
    label.append(el('span', '', 'Your skis'), actions.skis.node);
    this.skis.append(label);
  }

  /** The setting for the picture while skiing. */
  private picture(): HTMLElement {
    const row = el('div', 'graphics');
    const pick = el('div', 'choice');
    const nodes = Object.entries(GRAPHICS).map(([name, [text, hint]]) => {
      const node = button(text, () => {
        this.actions.graphics = name as Graphics;
        show();
      });
      node.title = hint;
      return [name, node] as const;
    });
    const show = () => nodes.forEach(([name, node]) => node.setAttribute('aria-pressed', `${name === this.actions.graphics}`));
    show();
    pick.append(...nodes.map(([, node]) => node));
    row.append(el('span', '', 'Graphics while skiing'), pick);
    return row;
  }

  update(): void {
    const { mirror } = this.actions.outfit;
    // Trails are skied in another suit.
    mirror.on = !this.node.hidden && this.tab !== 'trail' && this.resort.slopes.length > 0;
    if (this.node.hidden) return;
    const { resort, tab, actions } = this;
    for (const [name, node] of this.tabs) node.setAttribute('aria-pressed', `${name === tab}`);
    const open = LEVEL_NAMES.filter(l => resort.unlocked(l));
    const level = this.level && open.includes(this.level) ? this.level : open[open.length - 1];
    const key = JSON.stringify([tab, level, open, this.actions.day, resort.groomed.map(s => [s.id, s.name, s.closed > 0, s.use, s.length, s.best, s.cups, s.show]), resort.business.winter]);
    if (key === this.shown) return;
    this.shown = key;
    const runs: SlopeState[] = tab === 'trail' ? resort.trails : resort.slopes;
    const races = tab === 'race' || tab === 'trail';
    this.levels.hidden = !races || runs.length === 0;
    this.skis.hidden = tab !== 'trail' || runs.length === 0;
    this.outfit.hidden = tab === 'trail' || resort.slopes.length === 0;
    actions.skis.show();
    actions.outfit.skis.show();
    this.levels.replaceChildren(...LEVEL_NAMES.map((name, i) => {
      const node = button(LEVELS[name].name, () => (this.level = name));
      node.disabled = !open.includes(name);
      if (node.disabled) node.title = `Win a medal in the ${LEVELS[LEVEL_NAMES[i - 1]].name} first`;
      node.setAttribute('aria-pressed', `${name === level}`);
      return node;
    }));
    const slopes = runs.filter(s => (tab === 'race' ? RACE_KINDS.some(k => raceable(s, k)) : tab === 'park' ? s.use === 'park' : true));
    const { prizes, hint } = LEVELS[level];
    const money = (all: number[]) => all.map(p => euros(Math.round((p * resort.mountain.wealth) / 1000) * 1000)).join(', ');
    setText(this.lead, tab === 'trail' ? (runs.length === 0 ? 'No cross-country trail yet. Draw a loop that starts and ends near the village.' : !this.actions.day ? NO_RACES : `Sprint: 1.2 km at most, all out. Distance: 3 km or more, so save some energy. ${hint} Prizes: ${money(prizes)}.`)
      : resort.slopes.length === 0 ? 'You need a lift and a slope before you can ski here.'
      : slopes.length === 0 ? (tab === 'race' ? 'A slalom needs a slope of at least 280 m, a downhill 600 m.' : 'No snow park yet. Pick one of your slopes and turn it into one.')
      : tab === 'race' && !this.actions.day ? NO_RACES
      : tab === 'race' ? `${hint} Prizes: ${money(prizes)}.`
      : tab === 'park' ? `Spin, flip and grab off the jumps, and slide on the rails. Different tricks in a row make a combo. Prizes: ${money(SHOW.prizes)}. Gold makes your park famous until the winter ends.`
      : 'No clock. You will see what your guests see, and get tips for the slope.');
    if (tab === 'trail' && runs.length === 0) this.list.replaceChildren(button('Draw a trail', this.actions.drawTrail, 'main'));
    else if (runs.length === 0) this.list.replaceChildren(button('Draw a slope', this.actions.draw, 'main'));
    else if (slopes.length === 0 && tab === 'park') {
      this.list.replaceChildren(...resort.slopes.filter(s => s.use === 'ski').slice(0, 6).map(s => this.row(s, [button('Look at it', () => this.actions.show(s.id))])));
    } else this.list.replaceChildren(...slopes.map(s => this.row(s, tab === 'trail' ? [...this.races(s, level), ...this.rides(s)] : races ? this.races(s, level) : this.rides(s))));
  }

  private row(slope: SlopeState, buttons: HTMLElement[]): HTMLElement {
    const row = el('div', 'run');
    const name = el('strong', '', slope.name);
    name.prepend(el('i', `dot ${slope.color}`));
    const go = el('div', 'rides');
    go.append(...buttons);
    row.append(photo(slopePic(slope), 'thumb'), name, el('span', '', slope.closed > 0 ? 'Closed' : this.tab === 'park' && slope.show ? `Best: ${slope.show.score.toLocaleString('en')} points` : `${Math.round(slope.length)} m`), go);
    const cup = this.tab === 'park' && slope.cups?.[PARK_CUP];
    if (cup) name.append(medalMark(cup.rank));
    if (this.tab === 'park' && slope.use === 'park') go.before(this.needs(slope));
    return row;
  }

  /** How many points each medal of a park needs. */
  private needs(slope: SlopeState): HTMLElement {
    const points = medalPoints(slope.length);
    const node = el('div', 'needs', points ? '' : 'Too short for medals');
    node.append(...(points ?? []).map((p, i) => {
      const one = el('span');
      one.append(medalMark(i + 1), p.toLocaleString('en'));
      return one;
    }));
    return node;
  }

  private races(slope: SlopeState, level: LevelName): HTMLElement[] {
    return [...RACE_KINDS, ...TRAIL_KINDS].filter(k => raceable(slope, k)).map(kind => {
      const go = button('', () => this.actions.ride(slope.id, gearFor(slope.use)[0], kind, level));
      const best = slope.best?.[kind];
      const cup = slope.cups?.[cupKey(kind, level)];
      go.append(el('b', '', RACES[kind].name), el('small', '', best ? clockText(best.time) : 'No time yet'));
      if (cup) go.append(medalMark(cup.rank));
      go.title = this.actions.day ? RACES[kind].hint : NO_RACES;
      go.disabled = slope.closed > 0 || !this.actions.day;
      return go;
    });
  }

  private rides(slope: SlopeState): HTMLElement[] {
    return gearFor(slope.use).map(gear => {
      const go = button(GEAR[gear], () => this.actions.ride(slope.id, gear));
      go.disabled = slope.closed > 0;
      return go;
    });
  }
}
