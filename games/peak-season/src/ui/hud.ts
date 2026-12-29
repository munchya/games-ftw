import type { Loop } from '../../../shared/loop';
import { BUILDING_TYPES, BUILDINGS, type BuildingType } from '../data/buildings';
import { boards, CROWD, GUESTS } from '../data/guests';
import { LIFT_TYPES, LIFTS } from '../data/lifts';
import { LIFT_COSTS, RESALE } from '../data/money';
import { type BuiltUse, USES, WIDTHS } from '../data/slopes';
import { WAYS } from '../data/travel';
import { SKIES, type Sky } from '../data/weather';
import { profit } from '../sim/business';
import { describeGround } from '../sim/land';
import type { Night } from '../sim/night';
import type { Complaint, Resort } from '../sim/resort';
import { along } from '../sim/slope';
import type { Point } from '../sim/terrain';
import { type Memory, nameOf } from '../sim/stories';
import { button, el, euros, setText } from './dom';
import { EventPanel } from './events';
import { Goals } from './goals';
import { MoneyPanel } from './money';
import { SnowPanel } from './snow';
import type { Sound } from './sound';
import { type Gear, gearFor } from '../view/ride';
import { BOARDS, fullName, SKIS } from '../data/brands';
import { RACE_KINDS, type RaceKind, RACES } from '../data/race';
import { clockText, raceable } from '../sim/race';
import type { Liked } from './storage';
import { ResortPanel, running } from './status';
import type { Tool, Tools } from './tools';
import { type Peek, PeekView } from './peek';
import { TravelPanel } from './travel';
import { fullness } from '../sim/crowding';
import { UsagePanel } from './usage';
import { crowd, doing, feel, roomOn, shape } from './words';

export type Selected = { lift: number } | { slope: number } | { building: number } | { guest: number } | null;

type Menu = 'lifts' | 'buildings' | 'money' | 'resort' | 'travel' | 'usage' | 'goals' | 'snow' | 'event' | null;

interface Actions {
  resetCamera(): void;
  /** Moves the camera to a spot on the mountain. */
  show(at: Point): void;
  /** Saves and goes to the start screen. */
  leave(): void;
  /** Lets the player ski down a slope. */
  ride(slope: number, gear: Gear, race?: RaceKind): void;
  liked: Liked;
  like(liked: Liked): void;
}

const NEWS_SECONDS = 9;
const SKY_SIGNS: Record<Sky, string> = { sunny: '☀', cloudy: '☁', snow: '❄', storm: '❄❄', warm: '💧' };

export class Hud {
  readonly node = el('div', 'hud');
  steepness = false;
  selected: Selected = null;
  /** The view moves along with the selected guest. */
  following = false;
  private menu: Menu = null;
  private readonly date = el('strong');
  private readonly people = el('strong');
  private readonly stars = el('strong');
  private readonly money = el('strong');
  private readonly trend = el('span');
  private readonly sky = el('strong');
  private readonly skyName = el('span');
  private readonly ground = el('div', 'ground');
  private readonly snow: SnowPanel;
  private readonly event: EventPanel;
  private readonly uses = new Map<BuiltUse, HTMLButtonElement>();
  private readonly park: HTMLButtonElement;
  private readonly blast: HTMLButtonElement;
  private readonly stepper = el('div', 'choice');
  private readonly liftTools = el('div', 'slope-tools');
  private readonly crew: HTMLButtonElement;
  private readonly service: HTMLButtonElement;
  private readonly better = el('div', 'actions');
  private betterShown = '';
  private readonly diary = el('ul', 'diary');
  private diaryShown = '';
  private readonly followButton: HTMLButtonElement;
  private readonly travel: TravelPanel;
  private readonly usage: UsagePanel;
  private readonly travelButton: HTMLButtonElement;
  private readonly goals: Goals;
  private readonly widthText = el('span');
  private readonly widthTools = el('div', 'levels');
  private readonly slopeWidth = el('strong');
  private readonly slopeTools = el('div', 'slope-tools');
  private readonly rides = new Map<Gear, HTMLButtonElement>();
  private readonly races = new Map<RaceKind, HTMLButtonElement>();
  private readonly raceRow = el('div', 'rides');
  private readonly brands = el('div', 'brands');
  private readonly wider: HTMLButtonElement;
  private readonly narrower: HTMLButtonElement;
  private readonly cannons: HTMLButtonElement;
  private readonly soundButton: HTMLButtonElement;
  private problemShown = '';
  private readonly worries = el('ul', 'worries');
  private readonly guide = el('ol', 'guide');
  private readonly steps: HTMLElement[];
  private readonly news = el('p', 'news');
  private readonly menus: Record<'lifts' | 'buildings', HTMLElement>;
  private readonly cards: { tool: Tool; card: HTMLButtonElement; price: HTMLElement; cost: () => number }[] = [];
  private readonly panel: MoneyPanel;
  private readonly status: ResortPanel;
  private readonly statusButton: HTMLButtonElement;
  private readonly toggles: [HTMLButtonElement, () => boolean][] = [];
  private readonly kinds: HTMLElement;
  private readonly drawBar = el('div', 'draw-bar');
  private readonly finish = button('Finish slope', () => this.tools.finish());
  private readonly undo = button('Undo point', () => this.tools.undo());
  private readonly pause: HTMLButtonElement;
  private readonly speed: HTMLButtonElement;
  private readonly tip = el('div', 'tip');
  private readonly peek = new PeekView();
  private readonly popup = el('section', 'popup');
  private readonly title = el('h2');
  private readonly facts = el('dl');
  private readonly note = el('p');
  private readonly removeButton: HTMLButtonElement;
  private worriesShown = '';
  private factsShown = '';
  private newsShown: { at: number } | null = null;
  private newsUntil = 0;
  private sure = false;

  constructor(
    private readonly resort: Resort,
    private readonly loop: Loop,
    private readonly tools: Tools,
    private readonly night: Night,
    private readonly sound: Sound,
    actions: Actions,
  ) {
    const board = el('header', 'board');
    const stat = (name: string, ...values: HTMLElement[]) => {
      const box = el('div', 'stat');
      box.append(el('span', '', name), ...values);
      return box;
    };
    const purse = button('', () => this.open('money'), 'purse');
    purse.setAttribute('aria-label', 'Money');
    purse.append(this.money, this.trend);
    board.append(stat(resort.mountain.name, this.date), stat('On the mountain', this.people), stat('Rating', this.stars), this.weatherStat(), purse);

    this.steps = [
      'Open Lifts and pick one. Start it inside the orange line around the village and end it higher up.',
      'Pick Slope. Draw from the top of the lift back down to the village.',
      'Open Buildings. Guests need a ski rental and a restaurant.',
      'Build a hotel, so more people can come. Watch what guests complain about here.',
    ].map(text => el('li', '', text));
    this.guide.append(...this.steps);

    this.menus = { lifts: el('div', 'menu'), buildings: el('div', 'menu') };
    for (const type of LIFT_TYPES) {
      const { staff, power } = LIFT_COSTS[type];
      this.card('lifts', type, LIFTS[type].name, LIFTS[type].hint, staff, power, () => resort.liftCost({ type, length: 1000, rise: 200 }), ' for 1 km');
    }
    for (const type of BUILDING_TYPES) {
      const { name, hint, staff, power } = BUILDINGS[type];
      this.card('buildings', type, name, hint, staff, power, () => resort.buildingCost(type));
    }
    this.panel = new MoneyPanel(resort, () => this.open(null));

    this.status = new ResortPanel(resort, () => this.open(null), type => this.choose(type));

    let [low, high] = [Infinity, -Infinity];
    for (const h of resort.terrain.heights) [low, high] = [Math.min(low, h), Math.max(high, h)];
    const write = (h: number) => `${Math.round(h).toLocaleString('en')} m`;
    this.extremes = `Mountain: ${write(low)} to ${write(high)}`;
    this.travel = new TravelPanel(resort, () => this.open(null), type => this.choose(type));
    this.usage = new UsagePanel(resort, () => this.open(null), slope => {
      this.select({ slope: slope.id });
      actions.show(along(slope.path, slope.length / 2));
    });
    this.snow = new SnowPanel(resort, () => this.open(null));
    this.event = new EventPanel(resort, () => this.open('event'), () => this.open(null), (slope, kind) => actions.ride(slope, 'skis', kind));
    this.goals = new Goals(resort, () => this.open('goals'), () => this.open(null));

    const bar = el('nav', 'toolbar');
    const toggle = (text: string, click: () => void, on: () => boolean) => {
      const node = button(text, click);
      this.toggles.push([node, on]);
      return node;
    };
    this.pause = button('Pause', () => {
      loop.paused = !loop.paused;
    });
    this.speed = button('1x', () => {
      loop.speed = loop.speed === 4 ? 1 : loop.speed * 2;
    });
    this.statusButton = toggle('Resort', () => this.open('resort'), () => this.menu === 'resort');
    this.travelButton = toggle('Travel', () => this.open('travel'), () => this.menu === 'travel');
    this.soundButton = button('Sound', () => {
      sound.muted = !sound.muted;
    });
    bar.append(
      toggle('Lifts', () => this.open('lifts'), () => this.menu === 'lifts' || (tools.active !== null && tools.active in LIFTS)),
      toggle('Slope', () => this.choose('slope'), () => tools.active === 'slope'),
      toggle('Buildings', () => this.open('buildings'), () => this.menu === 'buildings' || (tools.active !== null && tools.active in BUILDINGS)),
      toggle('Money', () => this.open('money'), () => this.menu === 'money'),
      this.statusButton,
      this.travelButton,
      toggle('Stats', () => this.open('usage'), () => this.menu === 'usage'),
      el('hr'),
      toggle('Heights', () => {
        this.steepness = !this.steepness;
      }, () => this.steepness),
      this.pause,
      this.speed,
      button('Reset view', actions.resetCamera),
      this.soundButton,
      button('Menu', actions.leave),
    );
    const step = WIDTHS.step;
    this.widthTools.append(button('−', () => tools.widen(-step)), this.widthText, button('+', () => tools.widen(step)));
    this.widthTools.children[0].setAttribute('aria-label', 'Narrower slope');
    this.widthTools.children[2].setAttribute('aria-label', 'Wider slope');
    const kinds = el('div', 'levels');
    for (const use of Object.keys(USES) as BuiltUse[]) {
      const pick = button(USES[use].name, () => tools.make(use));
      pick.title = USES[use].hint;
      this.uses.set(use, pick);
      kinds.append(pick);
    }
    this.kinds = kinds;
    this.drawBar.append(kinds, this.widthTools, this.finish, this.undo, button('Cancel', () => tools.choose(null)));

    this.removeButton = button('Remove', () => this.remove(), 'remove');
    const slopeId = () => (this.selected && 'slope' in this.selected ? this.selected.slope : -1);
    const resize = (by: number) => () => {
      const slope = resort.slopes.find(s => s.id === slopeId());
      this.problemShown = (slope && resort.setWidth(slope.id, slope.width + by)) ?? '';
    };
    this.narrower = button('−', resize(-step));
    this.wider = button('+', resize(step));
    this.narrower.setAttribute('aria-label', 'Make it narrower');
    this.wider.setAttribute('aria-label', 'Make it wider');
    this.cannons = button('', () => {
      this.problemShown = resort.addCannons(slopeId()) ?? '';
    });
    this.park = button('', () => {
      const slope = resort.slopes.find(s => s.id === slopeId());
      this.problemShown = (slope && resort.setPark(slope.id, slope.use !== 'park')) ?? '';
    });
    this.blast = button('', () => {
      this.problemShown = resort.blast(slopeId()) ?? '';
    }, 'main');
    const liftId = () => (this.selected && 'lift' in this.selected ? this.selected.lift : -1);
    this.crew = button('', () => {
      this.problemShown = resort.sendCrew(liftId()) ?? '';
    }, 'main');
    this.service = button('', () => {
      this.problemShown = resort.serviceLift(liftId()) ?? '';
    });
    this.liftTools.append(this.crew, this.service, this.better);
    this.followButton = button('Follow', () => {
      this.following = !this.following;
    });
    const stepper = el('div', 'levels');
    stepper.append(this.narrower, this.slopeWidth, this.wider);
    this.stepper.append(el('span', '', 'Width'), stepper);
    const rides = el('div', 'rides');
    for (const [gear, text] of [['skis', 'Ski it'], ['board', 'Snowboard it'], ['sledge', 'Sledge it']] as const) {
      const go = button(text, () => actions.ride(slopeId(), gear), 'main');
      this.rides.set(gear, go);
      rides.append(go);
    }
    this.raceRow.append(el('span', '', 'Race'));
    for (const kind of RACE_KINDS) {
      const go = button(RACES[kind].name, () => actions.ride(slopeId(), 'skis', kind));
      go.title = RACES[kind].hint;
      this.races.set(kind, go);
      this.raceRow.append(go);
    }
    const liked = { ...actions.liked };
    for (const [part, designs, name] of [['ski', SKIS, 'Your skis'], ['board', BOARDS, 'Your snowboard']] as const) {
      const choice = el('select');
      choice.setAttribute('aria-label', name);
      choice.append(...designs.map((d, i) => new Option(fullName(d), `${i}`)));
      choice.value = `${liked[part]}`;
      choice.addEventListener('change', () => {
        liked[part] = Number(choice.value);
        actions.like(liked);
        choice.blur();
      });
      this.brands.append(choice);
    }
    this.slopeTools.append(rides, this.brands, this.raceRow, this.blast, this.stepper, this.cannons, this.park);
    const close = button('×', () => this.select(null), 'close');
    close.setAttribute('aria-label', 'Close');
    this.popup.append(close, this.title, this.facts, this.slopeTools, this.liftTools, this.note, this.diary, this.followButton, this.removeButton);
    this.news.setAttribute('role', 'status');
    this.news.hidden = true;

    const side = el('aside', 'side');
    side.append(this.guide, this.goals.chip, this.event.chip, this.worries);
    this.node.append(
      board, side, this.news, this.drawBar, bar,
      this.menus.lifts, this.menus.buildings, this.panel.node, this.status.node, this.travel.node, this.usage.node, this.goals.node, this.snow.node, this.event.node, this.ground, this.tip, this.peek.node, this.popup,
    );
  }

  private weatherStat(): HTMLElement {
    const box = button('', () => this.open('snow'), 'stat sky');
    box.setAttribute('aria-label', 'Weather and snow');
    box.append(this.skyName, this.sky);
    return box;
  }

  private card(menu: 'lifts' | 'buildings', tool: Tool, name: string, hint: string, staff: number, power: number, cost: () => number, per = ''): void {
    const card = button('', () => this.choose(tool), 'card');
    const price = el('b');
    const needs = tool === 'housing' || tool === 'power' ? '' : ` ${staff} staff, ${power} kW`;
    card.append(el('strong', '', name), price, el('span', '', hint), el('small', '', needs));
    this.cards.push({ tool, card, price, cost });
    setText(price, `${euros(cost())}${per}`);
    this.menus[menu].append(card);
  }

  open(menu: Menu): void {
    this.menu = this.menu === menu ? null : menu;
    if (this.menu) {
      this.tools.choose(null);
      this.select(null);
    }
  }

  /** Whether Escape closed something. */
  escape(): boolean {
    if (this.tools.active) this.tools.choose(null);
    else if (this.menu) this.open(null);
    else if (this.selected) this.select(null);
    else return false;
    return true;
  }

  /** Single letters for the windows people look at most. */
  key(key: string): void {
    const menu = ({ l: 'lifts', b: 'buildings', m: 'money', r: 'resort', t: 'travel' } as const)[key.toLowerCase()];
    if (menu) this.open(menu);
    else if (key.toLowerCase() === 's') this.choose('slope');
  }

  choose(tool: Tool): void {
    this.menu = null;
    this.select(null);
    this.tools.choose(tool);
  }

  select(selected: Selected): void {
    const same = selected && this.selected && 'guest' in selected && 'guest' in this.selected && selected.guest === this.selected.guest;
    this.selected = selected;
    if (!same) {
      this.following = false;
      this.resort.watched = selected && 'guest' in selected ? selected.guest : null;
      this.resort.farewell = null;
    }
    this.sure = false;
    this.problemShown = '';
    if (selected && this.menu) this.menu = null;
  }

  /** Whether the map should show how busy each slope is. */
  get showsUse(): boolean {
    return this.menu === 'usage';
  }
  /** The slope the player points at in the list. */
  get listed(): number | null {
    return this.menu === 'usage' ? this.usage.pointed : null;
  }

  get selectedId(): number | null {
    const { selected } = this;
    if (!selected || 'guest' in selected) return null;
    return 'lift' in selected ? selected.lift : 'slope' in selected ? selected.slope : selected.building;
  }

  private remove(): void {
    const id = this.selectedId;
    if (id === null) return;
    if (!this.sure) {
      this.sure = true;
      return;
    }
    if (this.resort.remove(id)) {
      this.sound.cue('removed');
      this.select(null);
    }
  }

  private describe(complaint: Complaint): { text: string; go: (() => void) | null } {
    const { lifts, slopes } = this.resort;
    const build = () => this.menu !== 'buildings' && this.open('buildings');
    switch (complaint.kind) {
      case 'queue':
        return { text: `Queue too long at ${lifts.find(l => l.id === complaint.id)?.name}`, go: () => this.select({ lift: complaint.id }) };
      case 'crowded':
        return { text: `${slopes.find(s => s.id === complaint.id)?.name} is too crowded. Make it wider or build another`, go: () => this.select({ slope: complaint.id }) };
      case 'noSlopes':
        return { text: `No good way around for ${GUESTS[complaint.guest].name.toLowerCase()}s`, go: null };
      case 'fewSlopes':
        return { text: 'Too few different slopes', go: null };
      case 'hungry':
      {
        const free = this.resort.buildings.some(b => (b.type === 'restaurant' || b.type === 'mountainRestaurant') && b.guests < BUILDINGS[b.type].room!);
        // With tables free, they are hungry because a lift queue or a long way keeps them from getting there.
        return free ? { text: 'Hungry, and too far from food', go: build } : { text: 'No free table to eat', go: build };
      }
      case 'rental':
        return { text: 'No skis or snowboards left to rent', go: build };
      case 'bumpy':
        return { text: 'Bumpy slopes, more groomers needed', go: build };
      case 'accident':
        return { text: 'Accidents, more ski patrol needed', go: build };
      case 'snow':
        return { text: 'Not enough snow, try snow cannons', go: null };
      case 'travel':
        return { text: 'No way to get here', go: () => this.menu !== 'travel' && this.open('travel') };
      case 'avalanche':
        return { text: 'An avalanche caught a group', go: () => this.menu !== 'snow' && this.open('snow') };
      case 'stopped':
        return { text: 'Stuck on a lift that stopped', go: null };
      case 'price':
        return { text: 'Ski passes are too expensive', go: () => this.menu !== 'money' && this.open('money') };
    }
  }

  /** `at` is where the selected thing is on the screen, `cursor` the pointer, `peek` what it is on. */
  update(now: number, at: { x: number; y: number } | null, cursor: { x: number; y: number } | null, ground: Point | null, peek: Peek | null): void {
    const { resort, loop, tools } = this;
    const { business } = resort;
    setText(this.date, `Winter ${business.winter}, week ${business.week}${this.night.active || this.night.closing ? ' ☾' : ''}`);
    setText(this.people, `${resort.people}`);
    const { weather, terrain, village } = resort;
    const level = terrain.height(village.x, village.z);
    const [name, degrees] = [SKIES[weather.sky].name, Math.round(weather.degreesAt(level))];
    setText(this.skyName, `${SKY_SIGNS[weather.sky]} ${name}`);
    setText(this.sky, `${degrees}°, ${Math.round(weather.snow)} cm`);
    this.sky.parentElement!.title = `Avalanche danger ${weather.danger} of 5. `
      + `${Math.round(weather.depthAt(level))} cm of snow in the village, more higher up`;
    this.sky.classList.toggle('warn', weather.snow < 30);
    this.sky.parentElement!.classList.toggle('alert', weather.danger >= 4);
    this.ground.hidden = !ground;
    if (ground) {
      const height = terrain.height(ground.x, ground.z);
      const above = Math.round(height - level);
      const steep = Math.round(terrain.grade(ground.x, ground.z) * 100);
      const kind = resort.land ? describeGround(resort.land, ground) : '';
      setText(this.ground, `${kind ? `${kind}, ` : ''}${Math.round(height).toLocaleString('en')} m high, ${Math.abs(above)} m ${above < 0 ? 'below' : 'above'} the village, ${steep}% steep${this.steepness ? `. ${this.extremes}` : ''}`);
    }
    const stars = resort.stars;
    setText(this.stars, stars === null ? 'New' : `${stars.toFixed(1)} ★`);
    setText(this.money, euros(business.money));
    this.money.classList.toggle('warn', business.money < 0);
    setText(this.trend, business.last ? `${profit(business.last) >= 0 ? '+' : ''}${euros(profit(business.last))} last week` : 'Prices and loans');

    const has = (type: BuildingType) => resort.buildings.some(b => b.type === type);
    const done = [
      resort.lifts.length > 0,
      resort.slopes.some(s => !resort.network.problems.has(s.id)),
      has('rental') && has('restaurant'),
      has('budgetHotel') || has('familyHotel') || has('luxuryHotel'),
    ];
    this.steps.forEach((step, i) => {
      step.hidden = done[i];
      step.classList.toggle('now', !done[i] && done.slice(0, i).every(Boolean));
    });
    this.guide.hidden = done.every(Boolean);
    this.updateWorries();

    if (resort.news && resort.news !== this.newsShown) {
      this.newsShown = resort.news;
      this.newsUntil = now + NEWS_SECONDS * 1000;
      this.news.classList.toggle('good', resort.news.kind === 'goal');
      setText(this.news, resort.news.text);
    }
    this.news.hidden = now > this.newsUntil;

    for (const name of ['lifts', 'buildings'] as const) this.menus[name].hidden = this.menu !== name;
    if (this.menu) for (const { price, cost } of this.cards) price.classList.toggle('warn', cost() > business.money);
    this.panel.node.hidden = this.menu !== 'money';
    this.panel.update();
    this.status.node.hidden = this.menu !== 'resort';
    this.status.update();
    this.travel.node.hidden = this.menu !== 'travel';
    this.travel.update();
    this.travelButton.classList.toggle('alert', resort.stranded > 4);
    this.usage.node.hidden = this.menu !== 'usage';
    this.usage.update();
    this.goals.node.hidden = this.menu !== 'goals';
    this.goals.update();
    this.snow.node.hidden = this.menu !== 'snow';
    this.snow.update();
    this.event.node.hidden = this.menu !== 'event';
    this.event.update();
    this.kinds.hidden = tools.active !== 'slope';
    for (const [use, node] of this.uses) node.setAttribute('aria-pressed', `${tools.use === use}`);
    this.soundButton.setAttribute('aria-pressed', `${!this.sound.muted}`);
    this.widthTools.hidden = tools.active !== 'slope' || tools.use === 'sledge';
    setText(this.widthText, `${tools.width} m wide`);
    this.statusButton.classList.toggle('alert', running(resort));
    for (const [node, on] of this.toggles) node.setAttribute('aria-pressed', `${on()}`);
    setText(this.pause, loop.paused ? 'Play' : 'Pause');
    setText(this.speed, `${loop.speed}x`);
    this.drawBar.hidden = tools.active === null;
    this.finish.hidden = tools.active !== 'slope';
    this.finish.disabled = !tools.canFinish;
    this.undo.hidden = !tools.drawing;

    this.tip.hidden = !tools.hint || !cursor;
    if (tools.hint && cursor) {
      setText(this.tip, tools.hint.text);
      this.tip.classList.toggle('bad', tools.hint.bad);
      const { offsetWidth, offsetHeight } = this.tip;
      const { clientWidth, clientHeight } = this.node;
      const x = Math.min(cursor.x + 18, clientWidth - offsetWidth - 8);
      const y = cursor.y + 18 + offsetHeight > clientHeight - 80 ? cursor.y - offsetHeight - 14 : cursor.y + 18;
      this.tip.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    }
    this.peek.update(tools.active || this.menu ? null : peek, cursor, this.node);
    this.updatePopup(at);
  }

  private updateWorries(): void {
    const { lifts, slopes } = this.resort;
    // What needs an answer now comes before complaints.
    const urgent = [
      ...lifts.filter(l => l.broken !== null).map(l => ({ text: l.crew ? `${l.name} is being repaired` : `${l.name} has stopped!`, id: { lift: l.id } })),
      ...slopes.filter(s => s.closed > 0).map(s => ({ text: `${s.name} is closed: avalanche danger`, id: { slope: s.id } })),
    ].slice(0, 3);
    const worries = this.resort.worries
      .filter(w => w.complaint.kind === 'noSlopes' || w.people >= CROWD.each * 3)
      .slice(0, 3 - Math.min(2, urgent.length))
      .map(w => ({ ...w, ...this.describe(w.complaint) }));
    // Rounded, so the list doesn't flicker.
    const about = (people: number) => Math.max(10, Math.round(people / 50) * 50);
    const key = [...urgent.map(u => `${u.text}${JSON.stringify(u.id)}`), ...worries.map(w => `${w.text}${about(w.people)}`)].join('|');
    if (key === this.worriesShown) return;
    this.worriesShown = key;
    this.worries.replaceChildren(
      ...urgent.map(({ text, id }) => {
        const li = el('li', 'urgent');
        li.append(button(text, () => this.select(id)));
        return li;
      }),
      ...worries.map(({ text, people, go }) => {
        const li = el('li');
        const label = `${text} (${about(people)} people)`;
        li.append(go ? button(label, go) : el('span', '', label));
        return li;
      }),
    );
  }

  private updatePopup(at: { x: number; y: number } | null): void {
    const { resort, selected } = this;
    const facts: [string, string][] = [];
    let title = '';
    let note = '';
    let mark = '';
    const week = (id: number) => {
      const item = resort.business.lastItems.get(id);
      if (item && item.earned > 0) facts.push(['Earned last week', euros(item.earned)]);
      if (item) facts.push(['Cost last week', euros(item.cost)]);
    };
    const problem = (id: number) => resort.network.problems.get(id) ?? '';
    if (selected && 'lift' in selected) {
      const lift = resort.lifts.find(l => l.id === selected.lift);
      if (!lift) return this.closePopup();
      title = lift.name;
      const minutes = Math.round((resort.waitSeconds(lift) * CROWD.timeScale) / 60);
      facts.push(
        ['Type', LIFTS[lift.type].name],
        ['Length', `${Math.round(lift.length)} m`],
        ['Climbs', `${Math.round(lift.rise)} m`],
        ['Top', this.height(lift.top)],
        ['Bottom', this.height(lift.bottom)],
        ['Queue', `${lift.queue.length * CROWD.each} people`],
        ['Wait', minutes < 1 ? 'none' : `about ${minutes} min`],
        ['Shape', shape(lift.age)],
      );
      week(lift.id);
      note = this.problemShown || (lift.broken !== null ? (lift.crew ? `The repair crew needs ${Math.ceil(lift.broken)} more seconds.` : 'It has stopped, with people on it. The crew is much faster than waiting.') : problem(lift.id));
    } else if (selected && 'slope' in selected) {
      const slope = resort.slopes.find(s => s.id === selected.slope);
      if (!slope) return this.closePopup();
      title = slope.name;
      mark = slope.color;
      facts.push(
        ['Color', slope.color],
        ['Length', `${Math.round(slope.length)} m`],
        ['Top', this.height(slope.path[0])],
        ['Bottom', this.height(slope.path[slope.path.length - 1])],
        ['Condition', `${feel(resort.condition(slope))}, ${Math.round(resort.condition(slope) * 100)}%`],
        ['Snow', `${Math.round(resort.snowOn(slope))} cm`],
        ['Steepest', `${Math.round(slope.steepest * 100)}%`],
        ['People on it', `${slope.skiers * CROWD.each} of ${roomOn(slope)}`],
        ['Crowd', crowd(fullness(slope))],
      );
      for (const kind of RACE_KINDS) if (slope.best?.[kind]) facts.push([`Your ${RACES[kind].name.toLowerCase()}`, clockText(slope.best[kind].time)]);
      week(slope.id);
      note = slope.closed > 0 ? 'Closed: snow could slide onto it. Ski patrol is making it safe.' : problem(slope.id);
    } else if (selected && 'building' in selected) {
      const building = resort.buildings.find(b => b.id === selected.building);
      if (!building) return this.closePopup();
      const { room, staff, power } = BUILDINGS[building.type];
      title = building.name;
      if (room) facts.push(['Guests', `${building.guests * CROWD.each} of ${room * CROWD.each}`]);
      facts.push(['Staff', `${staff}`]);
      const wait = (building.opens ?? 0) - resort.business.weeks;
      if (wait > 0) facts.push(['Opens in', `${wait} ${wait === 1 ? 'week' : 'weeks'}`]);
      if (power > 0) facts.push(['Electricity', `${power} kW`]);
      week(building.id);
      note = resort.keepReason(building.id) ?? '';
    } else if (selected) {
      const { farewell } = resort;
      const gone = farewell?.guest.id === selected.guest ? farewell : null;
      const asleep = resort.sleepers.find(g => g.id === selected.guest);
      const guest = gone?.guest ?? resort.guests.find(g => g.id === selected.guest) ?? asleep;
      if (!guest) return this.closePopup();
      title = nameOf(guest.id);
      const mood = guest.mood > 0.75 ? 'delighted' : guest.mood > 0.5 ? 'happy' : guest.mood > 0.3 ? 'so-so' : 'fed up';
      const hotel = resort.buildings.find(b => b.id === guest.hotel);
      facts.push([boards(guest) ? 'Snowboards' : 'Skis', guest.tour ? 'with touring skis' : { beginner: 'as a beginner', regular: 'well', expert: 'like a pro' }[guest.kind]], ['Mood', mood], ['Now', gone ? 'gone home' : asleep ? 'in the village for the night' : doing(guest)]);
      if (gone) facts.push(['Gives you', guest.tour ? 'no rating' : `${gone.stars.toFixed(1)} ★`]);
      else facts.push(['Lift rides', `${guest.runs}`], ['Came by', WAYS[guest.way].name.toLowerCase()], ['Stays', hotel ? `in the ${hotel.name.toLowerCase()}` : 'for the day']);
      if (!gone && !asleep && guest.doing === 'skiing') facts.push(['Speed', `${Math.round(guest.speed * 3.6)} km/h`]);
      if (!gone) note = `“${guest.thought}”`;
      this.followButton.hidden = gone !== null || asleep !== undefined;
      this.tellStory(guest.diary);
    }
    const slope = selected && 'slope' in selected ? resort.slopes.find(s => s.id === selected.slope) : undefined;
    const isGuest = selected !== null && 'guest' in selected;
    this.diary.hidden = !isGuest;
    if (!isGuest) this.followButton.hidden = true;
    this.followButton.setAttribute('aria-pressed', `${this.following}`);
    setText(this.followButton, this.following ? 'Following. Stop' : 'Follow');
    this.updateLift(selected && 'lift' in selected ? selected.lift : null);
    this.slopeTools.hidden = !slope;
    if (slope) {
      for (const [gear, go] of this.rides) {
        go.hidden = !gearFor(slope.use).includes(gear);
        go.disabled = slope.closed > 0;
      }
      this.brands.hidden = slope.use === 'sledge';
      for (const [kind, go] of this.races) {
        go.hidden = !raceable(slope, kind);
        go.disabled = slope.closed > 0;
      }
      this.raceRow.hidden = [...this.races.values()].every(go => go.hidden);
      this.blast.hidden = slope.closed === 0;
      setText(this.blast, `Open it now by helicopter, ${euros(resort.helicopterCost)}`);
      this.stepper.hidden = this.park.hidden = slope.use === 'sledge';
      setText(this.park, slope.use === 'park' ? 'Take the snow park away' : `Make it a snow park, ${euros(resort.parkCost(slope))}`);
      setText(this.slopeWidth, `${slope.width} m`);
      this.narrower.disabled = slope.width <= WIDTHS.min;
      this.wider.disabled = slope.width >= WIDTHS.max;
      this.wider.title = `Wider for ${euros(resort.widthCost(slope, slope.width + WIDTHS.step))}, with room for ${roomOn({ ...slope, width: slope.width + WIDTHS.step })} people`;
      setText(this.cannons, slope.cannons ? 'Has snow cannons' : `Add snow cannons, ${euros(resort.cannonCost(slope))}`);
      this.cannons.disabled = slope.cannons;
      if (this.problemShown) note = this.problemShown;
    }
    const away = selected !== null && 'guest' in selected && (resort.farewell !== null || resort.sleepers.some(g => g.id === selected.guest));
    // Someone who has left still says goodbye, in the middle of the screen.
    if (away && !at) at = { x: this.node.clientWidth / 2, y: this.node.clientHeight / 2 };
    if (!selected || !at) {
      this.popup.hidden = true;
      return;
    }
    this.popup.hidden = false;
    setText(this.title, title);
    this.popup.dataset.color = mark;
    const key = facts.flat().join('|');
    if (key !== this.factsShown) {
      this.factsShown = key;
      this.facts.replaceChildren(...facts.flatMap(([name, value]) => [el('dt', '', name), el('dd', '', value)]));
    }
    setText(this.note, note);
    this.note.hidden = !note;
    this.note.classList.toggle('problem', !('guest' in selected));
    const id = this.selectedId;
    this.removeButton.hidden = id === null;
    if (id !== null) {
      const owned = [...resort.lifts, ...resort.slopes, ...resort.buildings].find(o => o.id === id)!;
      this.removeButton.disabled = resort.keepReason(id) !== null;
      setText(this.removeButton, this.sure ? 'Sure? Click again' : `Remove, get ${euros(owned.price * RESALE)} back`);
    }
    const { offsetWidth, offsetHeight } = this.popup;
    const { clientWidth, clientHeight } = this.node;
    const fit = (v: number, room: number, from: number) => Math.round(Math.max(from, Math.min(room, v)));
    const x = fit(at.x + 24, clientWidth - offsetWidth - 10, 10);
    const y = fit(at.y - offsetHeight / 2, clientHeight - offsetHeight - 84, 84);
    this.popup.style.transform = `translate(${x}px, ${y}px)`;
  }

  /** Repairs, service and better kinds, for the selected lift. */
  private updateLift(id: number | null): void {
    const { resort } = this;
    const lift = resort.lifts.find(l => l.id === id);
    this.liftTools.hidden = !lift;
    if (!lift) return;
    this.crew.hidden = lift.broken === null || lift.crew;
    setText(this.crew, `Send the repair crew, ${euros(resort.crewCost)}`);
    this.service.hidden = lift.broken !== null;
    this.service.disabled = lift.age < 0.05;
    setText(this.service, lift.age < 0.05 ? 'Just serviced' : `Service it, ${euros(resort.serviceCost(lift))}`);
    const kinds = resort.betterThan(lift);
    const key = kinds.map(type => `${id}${type}${resort.upgradeCost(lift, type)}`).join();
    if (key === this.betterShown) return;
    this.betterShown = key;
    this.better.replaceChildren(
      ...(kinds.length > 0 ? [el('span', '', 'Turn it into a')] : []),
      ...kinds.map(type => {
        const node = button(`${LIFTS[type].name}, ${euros(resort.upgradeCost(lift, type))}`, () => {
          this.problemShown = resort.upgradeLift(lift.id, type) ?? '';
          if (!this.problemShown) this.sound.cue('built');
        });
        node.title = `${LIFTS[type].hint}. ${LIFTS[type].capacity} people an hour.`;
        return node;
      }),
    );
  }

  /** What the selected guest will tell at home. */
  private tellStory(diary: readonly Memory[]): void {
    const key = diary.map(m => m.text).join('|');
    if (key === this.diaryShown) return;
    this.diaryShown = key;
    this.diary.replaceChildren(...diary.map(({ text, feel }) => el('li', feel > 0 ? 'good' : feel < 0 ? 'bad' : '', text)));
  }

  /** The highest and lowest places on the whole map. */
  private readonly extremes: string;

  private height(p: Point): string {
    return `${Math.round(this.resort.terrain.height(p.x, p.z)).toLocaleString('en')} m`;
  }

  private closePopup(): void {
    this.select(null);
    this.popup.hidden = true;
  }
}
