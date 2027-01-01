import type { Loop } from '../../../shared/loop';
import { BUILDINGS, type BuildingType } from '../data/buildings';
import { boards, CROWD, GUESTS } from '../data/guests';
import { LIFT_TYPES, LIFTS } from '../data/lifts';
import { PATROL } from '../data/patrol';
import { SCHOOL } from '../data/school';
import { LIFT_COSTS, RESALE, WEEKS_IN_WINTER } from '../data/money';
import { TRAIL_GRADES, type TrailColor } from '../data/trail';
import { type BuiltUse, COLORS, USES, WIDTHS } from '../data/slopes';
import { WAYS } from '../data/travel';
import { SKIES } from '../data/weather';
import { profit } from '../sim/business';
import { describeGround } from '../sim/land';
import type { Night } from '../sim/night';
import type { Complaint, Resort } from '../sim/resort';
import { along } from '../sim/slope';
import type { Point } from '../sim/terrain';
import { type Memory, nameOf } from '../sim/stories';
import { button, el, euros, setText } from './dom';
import { icon, type Icon, setIcon } from './icons';
import { type Pic, photo, setPhoto, slopePic } from './pics';
import { closeButton } from './window';
import { EventPanel } from './events';
import { Goals } from './goals';
import { GroupPanel } from './groups';
import { GROUPS } from '../data/groups';
import { MoneyPanel } from './money';
import { SnowPanel } from './snow';
import type { Sound } from './sound';
import { type Gear, gearFor } from '../view/ride';
import { GEAR_PARTS, gearChoice, gearOf, swatches } from './gear';
import { dressed } from './outfit';
import { Mirror } from '../view/mirror';
import { type LevelName, NO_RACES, RACE_KINDS, type RaceKind, RACES, TRAIL_KINDS } from '../data/race';
import { ChallengePanel } from './challenge';
import type { Graphics } from '../view/light';
import { SkiPanel } from './skiing';
import { clockText, raceable } from '../sim/race';
import type { Liked } from './storage';
import { ResortPanel, running } from './status';
import { isBuilding, type Tool, type Tools } from './tools';
import { type Peek, PeekView } from './peek';
import { TravelPanel } from './travel';
import { LIVELY } from '../data/spots';
import { STREET } from '../data/street';
import { HEIGHT_COLORS } from '../view/world';
import { fullness } from '../sim/crowding';
import { UsagePanel } from './usage';
import { crowd, doing, feel, inClass, onPatrol, percent, roomOn, shape } from './words';

export type Selected = { lift: number } | { slope: number } | { building: number } | { street: number } | { guest: number } | { patrol: number } | { lesson: number } | null;

type Menu = 'lifts' | 'buildings' | 'money' | 'resort' | 'travel' | 'usage' | 'goals' | 'groups' | 'snow' | 'event' | 'skiing' | 'challenge' | null;

interface Actions {
  resetCamera(): void;
  /** Moves the camera to a spot on the mountain. */
  show(at: Point): void;
  /** Saves and goes to the start screen. */
  leave(): void;
  /** Lets the player ski down a slope. */
  ride(slope: number, gear: Gear, race?: RaceKind, level?: LevelName): void;
  /** Shows the review of the last winter. */
  look(): void;
  /** Opens the guide for new players. */
  learn(): void;
  liked: Liked;
  like(liked: Liked): void;
  /** How much is drawn while skiing. */
  graphics: Graphics;
}

const NEWS_SECONDS = 9;
/** The buildings menu shows one of these at a time, so it stays one row high. */
const SHELVES = {
  guests: { name: 'Food and skiing', types: ['rental', 'restaurant', 'mountainRestaurant', 'school'] },
  hotels: { name: 'Hotels', types: ['budgetHotel', 'familyHotel', 'luxuryHotel', 'chalets'] },
  evening: { name: 'Evenings', types: ['bar', 'fine', 'spa'] },
  crew: { name: 'Staff and power', types: ['housing', 'power', 'groomer', 'patrol'] },
  travel: { name: 'Getting here', types: ['parking', 'station'] },
  streets: { name: 'Streets', types: [] },
} satisfies Record<string, { name: string; types: BuildingType[] }>;
type Shelf = keyof typeof SHELVES;
/** What to do first, in this order, with a photo of it. */
const STEPS: [Pic, string][] = [
  ['chair', 'Open Lifts and pick one. Follow one of the arrows: click where it starts, then at its tip.'],
  ['blue', 'Pick Slope. Draw from the top of the lift back down to the village.'],
  ['rental', 'Open Buildings. Guests need a ski rental and a restaurant.'],
  ['budgetHotel', 'Build a hotel, so more people can come. Watch what guests complain about here.'],
];

export class Hud {
  readonly node = el('div', 'hud');
  /** Whether the player wants the help colors even when nothing is being built. */
  private heights = false;
  /** Which help colors they are. */
  private colors: 'height' | 'steep' = 'height';
  private readonly legend = el('section', 'legend');
  private readonly scales: Record<'height' | 'steep', { pick: HTMLButtonElement; scale: HTMLElement }>;
  selected: Selected = null;
  /** The view moves along with the selected guest. */
  following = false;
  private menu: Menu = null;
  private readonly date = el('span');
  private readonly people = el('strong');
  private readonly stars = el('strong');
  private readonly money = el('strong');
  private readonly trend = el('span');
  private readonly sky = el('strong');
  private readonly skyName = el('span');
  private readonly ground = el('div', 'ground');
  private readonly snow: SnowPanel;
  private readonly event: EventPanel;
  private readonly skiing: SkiPanel;
  private readonly challenge: ChallengePanel;
  /** Says that slopes can be raced, until somebody did. */
  private readonly invite: HTMLButtonElement;
  private readonly uses = new Map<BuiltUse | 'trail', HTMLButtonElement>();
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
  private readonly groups: GroupPanel;
  private readonly widthText = el('span');
  private readonly widthTools = el('div', 'levels');
  private readonly slopeWidth = el('strong');
  private readonly slopeTools = el('div', 'slope-tools');
  private readonly rides = new Map<Gear, HTMLButtonElement>();
  private readonly races = new Map<RaceKind, HTMLButtonElement>();
  private readonly raceRow = el('div', 'rides');
  private readonly raceName = el('span', '', 'Race');
  private readonly brands = el('div', 'brands');
  private readonly choices: ReturnType<typeof gearChoice>[];
  private readonly wider: HTMLButtonElement;
  private readonly narrower: HTMLButtonElement;
  private readonly cannons: HTMLButtonElement;
  private readonly soundButton: HTMLButtonElement;
  private readonly musicButton: HTMLButtonElement;
  private problemShown = '';
  private readonly worries = el('ul', 'worries');
  private readonly guide = el('section', 'guide');
  private readonly guidePic = photo(STEPS[0][0]);
  private readonly guideStep = el('small');
  private readonly guideText = el('p');
  private readonly skyIcon = icon('sunny');
  private readonly season = el('i');
  private readonly pauseIcon = icon('pause');
  private readonly soundIcon = icon('sound');
  private readonly musicIcon = icon('music');
  private readonly shelves = new Map<Shelf, { tab: HTMLButtonElement; row: HTMLElement }>();
  private shelf: Shelf = 'guests';
  private readonly building = el('div', 'making');
  private readonly buildingPic = photo('chair', 'thumb');
  private readonly buildingName = el('strong');
  private readonly popupPic = photo('chair');
  private readonly heads = el('dl', 'heads');
  private readonly details = el('details');
  private readonly news = el('p', 'news');
  private readonly menus: Record<'lifts' | 'buildings', HTMLElement>;
  private readonly cards: { tool: Tool; card: HTMLButtonElement; price: HTMLElement; note: HTMLElement; needs: string; cost: () => number }[] = [];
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
  private tipShown = '';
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
    private readonly actions: Actions,
  ) {
    const board = el('header', 'board');
    const stat = (name: string, sign: Icon, value: HTMLElement) => {
      const box = el('div', 'stat');
      box.title = name;
      value.setAttribute('aria-label', name);
      box.append(icon(sign), value);
      return box;
    };
    const place = el('div', 'where');
    const winter = el('div', 'track');
    winter.append(this.season);
    place.append(el('strong', '', resort.mountain.name), this.date, winter);
    const purse = button('', () => this.open('money'), 'purse');
    purse.setAttribute('aria-label', 'Money');
    purse.append(this.money, this.trend);

    const words = el('div');
    words.append(this.guideStep, this.guideText, button('How to play', actions.learn));
    this.guide.append(this.guidePic, words);

    this.menus = { lifts: el('div', 'menu'), buildings: el('div', 'menu') };
    const liftRow = el('div', 'shelf');
    this.menus.lifts.append(liftRow);
    for (const type of LIFT_TYPES) {
      const { staff, power } = LIFT_COSTS[type];
      this.card(liftRow, type, LIFTS[type].name, LIFTS[type].hint, staff, power, () => resort.liftCost({ type, length: 1000, rise: 200 }), ' for 1 km');
    }
    const tabs = el('div', 'tabs');
    this.menus.buildings.append(tabs);
    for (const shelf of Object.keys(SHELVES) as Shelf[]) {
      const tab = button(SHELVES[shelf].name, () => (this.shelf = shelf));
      const row = el('div', 'shelf');
      tabs.append(tab);
      this.menus.buildings.append(row);
      this.shelves.set(shelf, { tab, row });
      for (const type of SHELVES[shelf].types) {
        const { name, hint, staff, power } = BUILDINGS[type];
        this.card(row, type, name, hint, staff, power, () => resort.buildingCost(type));
      }
      if (shelf === 'streets') this.card(row, 'street', 'Street', 'Different places on one street all earn more', 0, 0, () => resort.streetCost({ length: 100 }), ' for 100 m');
    }
    this.panel = new MoneyPanel(resort, () => this.open(null));

    this.status = new ResortPanel(resort, () => this.open(null), type => this.choose(type), actions.look);

    let high = 0;
    for (const h of resort.terrain.heights) high = Math.max(high, h);
    const write = (h: number) => `${Math.round(h).toLocaleString('en')} m`;
    const home = resort.terrain.height(resort.village.x, resort.village.z);
    const scale = (kind: 'height' | 'steep', name: string, ...parts: HTMLElement[]) => {
      const box = el('div', `scale ${kind}`);
      box.append(...parts);
      return { pick: button(name, () => (this.colors = kind)), scale: box };
    };
    const band = el('i');
    band.style.background = `linear-gradient(90deg, ${HEIGHT_COLORS.map(({ at, color }) => `#${color.toString(16).padStart(6, '0')} ${at < 0 ? 25 + at * 25 : 25 + at * 75}%`).join(', ')})`;
    const marks = el('p');
    marks.append(el('span', 'home', `Village ${write(home)}`), el('span', '', write(high)));
    const colored = [...COLORS.map(c => el('span', c, `${c[0].toUpperCase()}${c.slice(1)}`)), el('span', 'never', 'Too steep')];
    this.scales = { height: scale('height', 'Height', band, marks), steep: scale('steep', 'Steepness', ...colored) };
    const picks = el('div', 'tabs');
    picks.append(this.scales.height.pick, this.scales.steep.pick);
    this.legend.append(picks, this.scales.height.scale, this.scales.steep.scale);
    this.travel = new TravelPanel(resort, () => this.open(null), type => this.choose(type));
    this.usage = new UsagePanel(resort, () => this.open(null), slope => {
      this.select({ slope: slope.id });
      actions.show(along(slope.path, slope.length / 2));
    });
    this.snow = new SnowPanel(resort, () => this.open(null));
    this.event = new EventPanel(resort, () => this.open('event'), () => this.open(null), (slope, kind) => actions.ride(slope, 'skis', kind, 'world'), () => night.day);
    const liked = { ...actions.liked };
    this.choices = GEAR_PARTS.map(part => gearChoice(part, liked, actions.like));
    this.skiing = new SkiPanel(resort, {
      skis: gearChoice('nordic', liked, actions.like),
      outfit: { skis: gearChoice('ski', liked, actions.like), suit: swatches('suit', liked, actions.like), shell: swatches('shell', liked, actions.like), mirror: new Mirror(() => dressed(liked, 'skis')) },
      drawTrail: () => {
        this.choose('slope');
        tools.make('trail');
      },
      ride: actions.ride,
      close: () => this.open(null),
      draw: () => this.choose('slope'),
      show: slope => this.select({ slope }),
      get day() { return night.day; },
      get graphics() { return actions.graphics; },
      set graphics(next) { actions.graphics = next; },
    });
    this.challenge = new ChallengePanel(resort, () => this.open('challenge'), () => this.open(null));
    this.invite = button('', () => this.open('skiing'), 'goal invite');
    this.invite.append(photo('racer'), el('strong', '', 'Race on your own slope'), el('span', '', 'Slalom or downhill, for medals and prize money'));
    this.goals = new Goals(resort, () => this.open('goals'), () => this.open(null));
    this.groups = new GroupPanel(resort, () => this.open('groups'), () => this.open(null));

    const bar = el('nav', 'toolbar');
    const toggle = (text: string, sign: Icon | Pic, click: () => void, on: () => boolean) => {
      const big = sign === 'chair' || sign === 'red' || sign === 'school' || sign === 'racer';
      const node = button('', click, big ? 'big' : '');
      node.append(big ? photo(sign) : icon(sign as Icon), el('span', '', text));
      this.toggles.push([node, on]);
      return node;
    };
    /** A small button with only a sign on it. */
    const small = (name: string, sign: SVGSVGElement, click: () => void) => {
      const node = button('', click);
      node.title = name;
      node.setAttribute('aria-label', name);
      node.append(sign);
      return node;
    };
    this.pause = small('Pause', this.pauseIcon, () => {
      loop.paused = !loop.paused;
    });
    this.speed = button('1x', () => {
      loop.speed = loop.speed === 4 ? 1 : loop.speed * 2;
    });
    this.speed.title = 'How fast time passes';
    const time = el('div', 'time');
    time.append(this.pause, this.speed);
    board.append(place, time, this.guestStat(), stat('Rating', 'star', this.stars), this.weatherStat(), purse);
    this.statusButton = toggle('Resort', 'resort', () => this.open('resort'), () => this.menu === 'resort');
    this.travelButton = toggle('Travel', 'bus', () => this.open('travel'), () => this.menu === 'travel');
    this.soundButton = small('Sound', this.soundIcon, () => {
      sound.muted = !sound.muted;
    });
    this.musicButton = small('Music', this.musicIcon, () => {
      sound.music = sound.muted || !sound.music;
    });
    bar.append(
      toggle('Lifts', 'chair', () => this.open('lifts'), () => this.menu === 'lifts' || (tools.active !== null && tools.active in LIFTS)),
      toggle('Slope', 'red', () => this.choose('slope'), () => tools.active === 'slope'),
      toggle('Buildings', 'school', () => this.open('buildings'), () => this.menu === 'buildings' || tools.active === 'street' || (tools.active !== null && tools.active in BUILDINGS)),
      toggle('Ski & race', 'racer', () => this.open('skiing'), () => this.menu === 'skiing'),
      el('hr'),
      toggle('Money', 'money', () => this.open('money'), () => this.menu === 'money'),
      this.statusButton,
      this.travelButton,
      toggle('Stats', 'stats', () => this.open('usage'), () => this.menu === 'usage'),
    );
    const corner = el('div', 'corner');
    const heights = small('Heights', icon('heights'), () => {
      if (this.heights) this.heights = false;
      else [this.heights, this.colors] = [true, 'height'];
    });
    this.toggles.push([heights, () => this.heights]);
    corner.append(heights, small('Reset view', icon('view'), actions.resetCamera), this.soundButton, this.musicButton, small('How to play', icon('help'), actions.learn), small('Menu', icon('menu'), actions.leave));
    const step = WIDTHS.step;
    this.widthTools.append(button('−', () => tools.widen(-step)), this.widthText, button('+', () => tools.widen(step)));
    this.widthTools.children[0].setAttribute('aria-label', 'Narrower slope');
    this.widthTools.children[2].setAttribute('aria-label', 'Wider slope');
    const kinds = el('div', 'kinds');
    for (const use of Object.keys(USES) as (keyof typeof USES)[]) {
      const pick = button('', () => tools.make(use));
      pick.append(photo(slopePic({ use, color: 'blue' })), el('span', '', USES[use].name));
      pick.title = USES[use].hint;
      this.uses.set(use, pick);
      kinds.append(pick);
    }
    this.kinds = kinds;
    this.building.append(this.buildingPic, this.buildingName);
    this.drawBar.append(this.building, kinds, this.widthTools, this.finish, this.undo, button('Cancel', () => tools.choose(null)));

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
    for (const [gear, text] of [['skis', 'Ski it'], ['nordic', 'Ski it'], ['board', 'Snowboard it'], ['sledge', 'Sledge it']] as const) {
      const go = button(text, () => actions.ride(slopeId(), gear), 'main');
      this.rides.set(gear, go);
      rides.append(go);
    }
    this.raceRow.append(this.raceName);
    for (const kind of [...RACE_KINDS, ...TRAIL_KINDS]) {
      const go = button(RACES[kind].name, () => actions.ride(slopeId(), kind === 'sprint' || kind === 'distance' ? 'nordic' : 'skis', kind));
      go.title = RACES[kind].hint;
      this.races.set(kind, go);
      this.raceRow.append(go);
    }
    this.brands.append(...this.choices.map(c => c.node));
    const changes = el('div', 'changes');
    changes.append(this.cannons, this.park);
    this.slopeTools.append(this.blast, rides, this.brands, this.raceRow, this.stepper, changes);
    const head = el('header', 'head');
    head.append(this.popupPic, this.title, closeButton(() => this.select(null)));
    this.details.append(el('summary', '', 'More numbers'), this.facts);
    this.popup.append(head, this.heads, this.details, this.slopeTools, this.liftTools, this.note, this.diary, this.followButton, this.removeButton);
    this.news.setAttribute('role', 'status');
    this.news.hidden = true;

    const side = el('aside', 'side');
    side.append(this.guide, this.invite, this.challenge.chip, this.groups.chip, this.goals.chip, this.event.chip, this.worries);
    this.node.append(
      board, corner, side, this.legend, this.news, this.drawBar, bar,
      this.menus.lifts, this.menus.buildings, this.panel.node, this.status.node, this.travel.node, this.usage.node, this.groups.node, this.goals.node, this.snow.node, this.event.node, this.skiing.node, this.challenge.node, this.ground, this.tip, this.peek.node, this.popup,
    );
  }

  private guestStat(): HTMLElement {
    const box = button('', () => this.open(this.resort.groups.active ? 'groups' : null), 'stat');
    box.title = 'Guests on the mountain, and what they need';
    box.setAttribute('aria-label', 'Guests');
    box.append(icon('people'), this.people);
    return box;
  }

  private weatherStat(): HTMLElement {
    const box = button('', () => this.open('snow'), 'stat sky');
    box.setAttribute('aria-label', 'Weather and snow');
    box.append(this.skyIcon, this.sky, this.skyName);
    return box;
  }

  private card(shelf: HTMLElement, tool: Exclude<Tool, 'slope'>, name: string, hint: string, staff: number, power: number, cost: () => number, per = ''): void {
    const card = button('', () => (isBuilding(tool) && this.resort.groups.lockedBy(tool) ? this.open('groups') : this.choose(tool)), 'card');
    const price = el('b');
    const needs = tool === 'street' ? 'Small houses are homes for staff' : tool === 'housing' || tool === 'power' ? '' : `${staff} staff, ${power} kW`;
    const note = el('small', '', needs);
    card.append(photo(tool), price, el('strong', '', name), el('span', '', hint), note);
    this.cards.push({ tool, card, price, note, needs, cost });
    setText(price, `${euros(cost())}${per}`);
    shelf.append(card);
  }

  open(menu: Menu): void {
    this.menu = this.menu === menu ? null : menu;
    if (this.menu === 'groups') requestAnimationFrame(() => this.groups.reveal());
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
    const menu = ({ l: 'lifts', b: 'buildings', m: 'money', r: 'resort', t: 'travel', k: 'skiing', g: 'groups' } as const)[key.toLowerCase()];
    if (menu) this.open(menu === 'groups' && !this.resort.groups.active ? null : menu);
    else if (key.toLowerCase() === 's') this.choose('slope');
    else if (key.toLowerCase() === 'h') this.actions.learn();
  }

  /** The help colors on the mountain now, if any. */
  get help(): 'height' | 'steep' | null {
    const { active } = this.tools;
    return this.heights || active === 'slope' || (active !== null && active in LIFTS) ? this.colors : null;
  }

  choose(tool: Tool): void {
    // Lifts go up, and slopes must not be too steep.
    if (!isBuilding(tool) && tool !== 'street') this.colors = tool === 'slope' ? 'steep' : 'height';
    this.menu = null;
    this.select(null);
    this.tools.choose(tool);
  }

  select(selected: Selected): void {
    const same = selected && this.selected && 'guest' in selected && 'guest' in this.selected && selected.guest === this.selected.guest || selected && this.selected && 'patrol' in selected && 'patrol' in this.selected && selected.patrol === this.selected.patrol || selected && this.selected && 'lesson' in selected && 'lesson' in this.selected && selected.lesson === this.selected.lesson;
    this.selected = selected;
    if (!same) {
      this.following = false;
      this.resort.watched = selected && 'guest' in selected ? selected.guest : null;
      this.resort.farewell = null;
    }
    this.sure = false;
    if (!same) this.details.open = false;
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
    if (!selected || 'guest' in selected || 'patrol' in selected || 'lesson' in selected) return null;
    return 'lift' in selected ? selected.lift : 'slope' in selected ? selected.slope : 'street' in selected ? selected.street : selected.building;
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
    const { lifts } = this.resort;
    const build = (shelf: Shelf) => () => {
      this.shelf = shelf;
      if (this.menu !== 'buildings') this.open('buildings');
    };
    switch (complaint.kind) {
      case 'queue':
        return { text: `Queue too long at ${lifts.find(l => l.id === complaint.id)?.name}`, go: () => this.select({ lift: complaint.id }) };
      case 'crowded':
      {
        const run = this.resort.runOf(complaint.id);
        return { text: `${run?.name} is too crowded. ${run?.use === 'trail' ? 'Build another trail' : 'Make it wider or build another'}`, go: () => this.select({ slope: complaint.id }) };
      }
      case 'noSlopes':
        return { text: `No good way around for ${GUESTS[complaint.guest].name.toLowerCase()}s`, go: null };
      case 'fewSlopes':
        return { text: 'Too few different slopes', go: null };
      case 'hungry':
      {
        const free = this.resort.buildings.some(b => (b.type === 'restaurant' || b.type === 'mountainRestaurant') && b.guests < BUILDINGS[b.type].room!);
        // With tables free, they are hungry because a lift queue or a long way keeps them from getting there.
        return free ? { text: 'Hungry, and too far from food', go: build('guests') } : { text: 'No free table to eat', go: build('guests') };
      }
      case 'rental':
        return { text: 'No skis or snowboards left to rent', go: build('guests') };
      case 'bumpy':
        return { text: 'Bumpy slopes, more groomers needed', go: build('crew') };
      case 'accident':
        return { text: 'Accidents, more ski patrol needed', go: build('crew') };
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
    setText(this.date, `Winter ${business.winter}, week ${business.week}${this.night.active || this.night.closing ? ', night' : ''}`);
    this.season.style.width = `${(business.week / WEEKS_IN_WINTER) * 100}%`;
    setText(this.people, resort.people.toLocaleString('en'));
    const { weather, terrain, village } = resort;
    const level = terrain.height(village.x, village.z);
    const [name, degrees] = [SKIES[weather.sky].name, Math.round(weather.degreesAt(level))];
    setIcon(this.skyIcon, weather.sky);
    setText(this.skyName, `${Math.round(weather.snow)} cm of snow`);
    setText(this.sky, `${name}, ${degrees}°`);
    this.sky.parentElement!.title = `Avalanche danger ${weather.danger} of 5. `
      + `${Math.round(weather.depthAt(level))} cm of snow in the village, more higher up`;
    this.skyName.classList.toggle('warn', weather.snow < 30);
    this.sky.parentElement!.classList.toggle('alert', weather.danger >= 4);
    this.ground.hidden = !ground;
    if (ground) {
      const height = terrain.height(ground.x, ground.z);
      const above = Math.round(height - level);
      const steep = Math.round(terrain.grade(ground.x, ground.z) * 100);
      const kind = resort.land ? describeGround(resort.land, ground) : '';
      setText(this.ground, `${kind ? `${kind}, ` : ''}${Math.round(height).toLocaleString('en')} m high, ${Math.abs(above)} m ${above < 0 ? 'below' : 'above'} the village, ${steep}% steep`);
    }
    const stars = resort.stars;
    setText(this.stars, stars === null ? 'New' : stars.toFixed(1));
    setText(this.money, euros(business.money));
    this.money.classList.toggle('warn', business.money < 0);
    setText(this.trend, business.last ? `${profit(business.last) >= 0 ? '+' : ''}${euros(profit(business.last))} last week` : 'Prices and loans');

    const has = (type: BuildingType) => resort.buildings.some(b => b.type === type);
    const done = [
      resort.lifts.length > 0,
      resort.slopes.some(s => !resort.network.problems.has(s.id)),
      has('rental') && has('restaurant'),
      has('budgetHotel') || has('familyHotel') || has('luxuryHotel') || has('chalets'),
    ];
    const step = done.indexOf(false);
    if (step >= 0) {
      setPhoto(this.guidePic, STEPS[step][0]);
      setText(this.guideStep, `First steps, ${step + 1} of ${STEPS.length}`);
      setText(this.guideText, STEPS[step][1]);
    }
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
    for (const [shelf, { tab, row }] of this.shelves) {
      tab.setAttribute('aria-pressed', `${shelf === this.shelf}`);
      row.hidden = shelf !== this.shelf;
    }
    if (this.menu) for (const { tool, card, price, note, needs, cost } of this.cards) {
      price.classList.toggle('warn', cost() > business.money);
      const group = isBuilding(tool) ? resort.groups.lockedBy(tool) : null;
      card.classList.toggle('locked', group !== null);
      setText(note, group ? `Once ${GROUPS[group].name.toLowerCase()} come` : needs);
    }
    this.panel.node.hidden = this.menu !== 'money';
    this.panel.update();
    this.status.node.hidden = this.menu !== 'resort';
    this.status.update();
    this.travel.node.hidden = this.menu !== 'travel';
    this.travel.update();
    this.travelButton.classList.toggle('alert', resort.stranded > 4);
    this.usage.node.hidden = this.menu !== 'usage';
    this.usage.update();
    this.groups.node.hidden = this.menu !== 'groups';
    this.groups.update();
    this.goals.node.hidden = this.menu !== 'goals';
    this.goals.update();
    this.snow.node.hidden = this.menu !== 'snow';
    this.snow.update();
    this.event.node.hidden = this.menu !== 'event';
    this.event.update();
    this.skiing.node.hidden = this.menu !== 'skiing';
    this.skiing.update();
    this.challenge.node.hidden = this.menu !== 'challenge';
    this.challenge.update();
    this.invite.hidden = !done[0] || !done[1] || this.menu === 'skiing' || !resort.slopes.some(s => raceable(s, 'slalom')) || resort.slopes.some(s => s.best);
    this.goals.chip.hidden = resort.challenge !== null && resort.challenge.stars === null;
    // One thing at a time: first the first steps, then what guests need.
    this.groups.chip.hidden = !resort.groups.active || !this.guide.hidden;
    this.kinds.hidden = tools.active !== 'slope';
    for (const [use, node] of this.uses) node.setAttribute('aria-pressed', `${tools.use === use}`);
    setIcon(this.soundIcon, this.sound.muted ? 'silent' : 'sound');
    this.soundButton.title = this.sound.muted ? 'Turn sound on' : 'Turn sound off';
    const music = this.sound.music && !this.sound.muted;
    setIcon(this.musicIcon, music ? 'music' : 'noMusic');
    this.musicButton.title = music ? 'Turn music off' : 'Turn music on';
    this.legend.hidden = !this.help;
    for (const kind of ['height', 'steep'] as const) {
      this.scales[kind].pick.setAttribute('aria-pressed', `${this.colors === kind}`);
      this.scales[kind].scale.hidden = this.colors !== kind;
    }
    this.building.hidden = !tools.active || tools.active === 'slope';
    if (tools.active && tools.active !== 'slope') {
      setPhoto(this.buildingPic, tools.active);
      setText(this.buildingName, tools.active === 'street' ? 'Street' : isBuilding(tools.active) ? BUILDINGS[tools.active].name : LIFTS[tools.active].name);
    }
    this.widthTools.hidden = tools.active !== 'slope' || tools.use === 'sledge' || tools.use === 'trail';
    setText(this.finish, tools.active === 'street' ? 'Finish street' : tools.use === 'trail' ? 'Finish trail' : 'Finish slope');
    setText(this.widthText, `${tools.width} m wide`);
    this.statusButton.classList.toggle('alert', running(resort));
    for (const [node, on] of this.toggles) node.setAttribute('aria-pressed', `${on()}`);
    setIcon(this.pauseIcon, loop.paused ? 'play' : 'pause');
    this.pause.title = loop.paused ? 'Play' : 'Pause';
    this.pause.setAttribute('aria-label', this.pause.title);
    this.pause.classList.toggle('waiting', loop.paused);
    setText(this.speed, `${loop.speed}x`);
    this.drawBar.hidden = tools.active === null;
    this.finish.hidden = tools.active !== 'slope' && tools.active !== 'street';
    this.finish.disabled = !tools.canFinish;
    this.undo.hidden = !tools.drawing;

    this.tip.hidden = !tools.hint || !cursor;
    if (tools.hint && cursor) {
      const { text, notes = [] } = tools.hint;
      const key = [text, ...notes.map(n => n.text)].join('|');
      if (key !== this.tipShown) {
        this.tipShown = key;
        this.tip.replaceChildren(text, ...notes.map(n => el('small', n.good ? 'good' : 'bad', n.text)));
      }
      this.tip.classList.toggle('bad', tools.hint.bad);
      const { offsetWidth, offsetHeight } = this.tip;
      const { clientWidth, clientHeight } = this.node;
      const x = Math.min(cursor.x + 18, clientWidth - offsetWidth - 8);
      const y = cursor.y + 18 + offsetHeight > clientHeight - 100 ? cursor.y - offsetHeight - 14 : cursor.y + 18;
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
    /** What matters most, in large, and everything else. */
    const heads: [string, string][] = [];
    const facts: [string, string][] = [];
    let pic: Pic = 'skier';
    let title = '';
    let note = '';
    /** Whether the note is only a tip. */
    let tip = false;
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
      pic = lift.type;
      heads.push(['Queue', `${lift.queue.length * CROWD.each}`], ['Wait', minutes < 1 ? 'None' : `${minutes} min`], ['Shape', shape(lift.age)]);
      facts.push(
        ['Type', LIFTS[lift.type].name],
        ['Length', `${Math.round(lift.length)} m`],
        ['Climbs', `${Math.round(lift.rise)} m`],
        ['Top', this.height(lift.top)],
        ['Bottom', this.height(lift.bottom)],
      );
      week(lift.id);
      note = this.problemShown || (lift.broken !== null ? (lift.crew ? `The repair crew needs ${Math.ceil(lift.broken)} more seconds.` : 'It has stopped, with people on it. The crew is much faster than waiting.') : problem(lift.id));
    } else if (selected && 'slope' in selected) {
      const slope = resort.runOf(selected.slope);
      if (!slope) return this.closePopup();
      const trail = resort.trails.find(t => t === slope);
      title = slope.name;
      mark = slope.color;
      pic = slopePic(slope);
      heads.push([feel(resort.condition(slope)), `${Math.round(resort.condition(slope) * 100)}%`], ['Snow', `${Math.round(resort.snowOn(slope))} cm`], [`of ${roomOn(slope)} people`, `${slope.skiers * CROWD.each}`]);
      if (trail) {
        facts.push(
          ['Grade', TRAIL_GRADES[trail.color as TrailColor].name],
          ['Length', `${(trail.length / 1000).toFixed(1)} km`],
          ['Climbs', `${Math.round(trail.climb)} m a lap`],
          ['Steepest', `${Math.round(trail.steepest * 100)}%`],
          ['Laps this week', `${(trail.runs[0] * CROWD.each).toLocaleString('en')}`],
          ['Crowd', crowd(fullness(trail))],
        );
      } else facts.push(
        ['Color', slope.color],
        ['Length', `${Math.round(slope.length)} m`],
        ['Top', this.height(slope.path[0])],
        ['Bottom', this.height(slope.path[slope.path.length - 1])],
        ['Steepest', `${Math.round(slope.steepest * 100)}%`],
        ['Crowd', crowd(fullness(slope))],
      );
      for (const kind of [...RACE_KINDS, ...TRAIL_KINDS]) if (slope.best?.[kind]) facts.push([`Your ${RACES[kind].name.toLowerCase()}`, clockText(slope.best[kind].time)]);
      week(slope.id);
      note = slope.closed > 0 ? 'Closed: snow could slide onto it. Ski patrol is making it safe.' : problem(slope.id);
    } else if (selected && 'building' in selected) {
      const building = resort.buildings.find(b => b.id === selected.building);
      if (!building) return this.closePopup();
      const { room, staff, power } = BUILDINGS[building.type];
      title = building.name;
      pic = building.type;
      if (room) heads.push([`of ${(room * CROWD.each).toLocaleString('en')} guests`, (building.guests * CROWD.each).toLocaleString('en')]);
      heads.push(['Staff', `${staff}`]);
      if (building.type === 'patrol') facts.push(['Pairs from here', `${PATROL.perStation}`], ['Free pairs', `${resort.patrol.free.length} of ${resort.patrol.size}`]);
      if (building.type === 'school') {
        const classes = resort.school.of(building.id);
        facts.push(['Kids’ groups out now', `${classes.filter(l => l.kids && l.legs.length > 0).length} of ${SCHOOL.groups}`], ['Private lessons out now', `${classes.filter(l => !l.kids && l.legs.length > 0).length} of ${SCHOOL.alone}`]);
        if (!resort.school.hasSlope && !resort.closing) note = 'Classes need a lift with a green or blue slope back to the village.';
      }
      const wait = (building.opens ?? 0) - resort.business.weeks;
      if (wait > 0) facts.push(['Opens in', `${wait} ${wait === 1 ? 'week' : 'weeks'}`]);
      const spot = resort.spotOf(building.id);
      if (power > 0) (spot ? facts : heads).push(['Electricity', `${power} kW`]);
      if (spot) {
        heads.push(['Spot', spot.by === 0 ? 'Ordinary' : percent(spot.by)]);
        for (const r of spot.reasons) facts.push([r.text, percent(r.by)]);
      }
      week(building.id);
      note = resort.keepReason(building.id) ?? '';
    } else if (selected && 'street' in selected) {
      const street = resort.streets.find(s => s.id === selected.street);
      if (!street) return this.closePopup();
      title = street.name;
      pic = 'street';
      const homes = street.lots.slice(0, street.homes).filter(l => resort.standing.has(l)).length;
      heads.push(['Long', `${Math.round(street.length)} m`], ['Small houses', `${homes}`]);
      const more = street.lots.length - street.homes;
      if (more > 0) heads.push(['On the way', `${more}`]);
      heads.push(['Staff homes', `${homes * STREET.staff}`]);
      const kinds = resort.livelyOf(street.id);
      const bonus = Math.min(LIVELY.most, Math.max(0, kinds - 1) * LIVELY.each);
      facts.push(['Different places', `${kinds}`], ['They earn', bonus > 0 ? percent(bonus) : 'nothing extra yet']);
      tip = !note && bonus < LIVELY.most;
      if (tip) note = 'Every new kind of place, like a bar or a ski rental, makes all of them on this street earn more.';
      note = resort.keepReason(street.id) ?? '';
    } else if (selected && 'patrol' in selected) {
      const { patrol } = resort;
      const pair = patrol.pairs.find(p => p.id === selected.patrol);
      if (!pair) return this.closePopup();
      const call = patrol.callOf(pair);
      const on = pair.edge && (pair.edge.kind === 'ski' ? resort.slopes : resort.lifts).find(o => o.id === (pair.edge!.kind === 'ski' ? pair.edge!.slope.id : pair.edge!.lift.id));
      title = 'Ski patrol';
      pic = 'patrol';
      facts.push(['Now', onPatrol(pair, call, patrol.favorOf(pair))], ...(on ? [['Where', on.name] as [string, string]] : []), ['Free pairs', `${patrol.free.length} of ${patrol.pairs.length}`]);
      if (!call && pair.doing === 'skiing' && pair.speed > 0) facts.push(['Speed', `${Math.round(pair.speed * 3.6)} km/h`]);
      note = call ? 'They close only the spot around the accident. Everyone else skis past it.' : 'They ski all day, and help wherever somebody gets hurt. Each station brings two more pairs.';
      this.followButton.hidden = false;
    } else if (selected && 'lesson' in selected) {
      const lesson = resort.school.lessons.find(l => l.id === selected.lesson);
      const leg = lesson?.legs[lesson.legs.length - 1];
      if (!lesson || !leg) return this.closePopup();
      const on = leg.kind === 'walk' ? undefined : leg.kind === 'ski' ? resort.slopes.find(s => s.id === leg.slope.id) : resort.lifts.find(l => l.id === leg.lift.id);
      title = lesson.kids ? 'Kids’ ski class' : 'Private ski lesson';
      pic = 'school';
      facts.push(['Now', inClass(lesson)], ...(on ? [['Where', on.name] as [string, string]] : []), lesson.kids ? ['Kids', `${lesson.pupils}`] : ['Pupil', nameOf(lesson.id * 37 + lesson.round * 101 + 7)], ['Instructors', lesson.kids ? 'one ahead, one behind' : '1']);
      note = lesson.says && leg.kind === 'ski' ? `“${lesson.says}”` : 'They practice on your easy slopes, and stop at the edge when there is something to explain.';
      this.followButton.hidden = false;
    } else if (selected) {
      const { farewell } = resort;
      const gone = farewell?.guest.id === selected.guest ? farewell : null;
      const asleep = resort.sleepers.find(g => g.id === selected.guest);
      const guest = gone?.guest ?? resort.guests.find(g => g.id === selected.guest) ?? asleep;
      if (!guest) return this.closePopup();
      title = nameOf(guest.id);
      pic = guest.group === 'nordic' ? 'nordic' : boards(guest) ? 'boarder' : 'skier';
      const mood = guest.mood > 0.75 ? 'delighted' : guest.mood > 0.5 ? 'happy' : guest.mood > 0.3 ? 'so-so' : 'fed up';
      const hotel = resort.buildings.find(b => b.id === guest.hotel);
      facts.push([boards(guest) ? 'Snowboards' : 'Skis', guest.tour ? 'with touring skis' : { beginner: 'as a beginner', regular: 'well', expert: 'like a pro' }[guest.kind]], ['Mood', mood], ['Now', gone ? 'gone home' : asleep ? 'in the village for the night' : doing(guest)]);
      if (guest.group === 'nordic') facts[0] = ['Skis cross-country', { beginner: 'as a beginner', regular: 'well', expert: 'like a pro' }[guest.kind]];
      if (gone) facts.push(['Gives you', guest.tour ? 'no rating' : `${gone.stars.toFixed(1)} ★`]);
      else facts.push([guest.group === 'nordic' ? 'Laps' : 'Lift rides', `${guest.runs}`], ['Came by', WAYS[guest.way].name.toLowerCase()], ['Stays', hotel ? `in the ${hotel.name.toLowerCase()}` : 'for the day']);
      if (!gone && !asleep && guest.doing === 'skiing') facts.push(['Speed', `${Math.round(guest.speed * 3.6)} km/h`]);
      if (!gone) note = `“${guest.thought}”`;
      this.followButton.hidden = gone !== null || asleep !== undefined;
      this.tellStory(guest.diary);
      if (guest.group) facts.unshift(['Is a', GROUPS[guest.group].one]);
    }
    const slope = selected && 'slope' in selected ? resort.runOf(selected.slope) : undefined;
    const isGuest = selected !== null && 'guest' in selected;
    this.diary.hidden = !isGuest;
    const isPatrol = selected !== null && ('patrol' in selected || 'lesson' in selected);
    if (!isGuest && !isPatrol) this.followButton.hidden = true;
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
      GEAR_PARTS.forEach((part, i) => {
        this.choices[i].show();
        this.choices[i].node.hidden = !gearFor(slope.use).includes(gearOf(part));
      });
      for (const [kind, go] of this.races) {
        go.hidden = !raceable(slope, kind);
        go.disabled = slope.closed > 0 || !this.night.day;
        go.title = this.night.day ? RACES[kind].hint : NO_RACES;
      }
      setText(this.raceName, this.night.day ? 'Race' : 'Race, by day only');
      this.raceRow.hidden = [...this.races.values()].every(go => go.hidden);
      this.blast.hidden = slope.closed === 0;
      setText(this.blast, `Open it now by helicopter, ${euros(resort.helicopterCost)}`);
      this.stepper.hidden = this.park.hidden = slope.use === 'sledge' || slope.use === 'trail';
      this.cannons.hidden = slope.use === 'trail';
      setText(this.park, slope.use === 'park' ? 'Remove snow park' : `Snow park, ${euros(resort.parkCost(slope))}`);
      setText(this.slopeWidth, `${slope.width} m`);
      this.narrower.disabled = slope.width <= WIDTHS.min;
      this.wider.disabled = slope.width >= WIDTHS.max;
      this.wider.title = `Wider for ${euros(resort.widthCost(slope, slope.width + WIDTHS.step))}, with room for ${roomOn({ ...slope, width: slope.width + WIDTHS.step })} people`;
      setText(this.cannons, slope.cannons ? 'Has snow cannons' : `Snow cannons, ${euros(resort.cannonCost(slope))}`);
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
    setPhoto(this.popupPic, pic);
    const key = [...heads, ['/'], ...facts].flat().join('|');
    if (key !== this.factsShown) {
      this.factsShown = key;
      const rows = (list: [string, string][]) => list.map(([name, value]) => {
        const row = el('div');
        row.append(el('dt', '', name), el('dd', '', value));
        return row;
      });
      this.heads.replaceChildren(...rows(heads));
      this.facts.replaceChildren(...rows(facts));
    }
    this.heads.hidden = heads.length === 0;
    this.details.hidden = facts.length === 0;
    // Without large numbers above, these are not extra.
    this.details.classList.toggle('open', isGuest || isPatrol);
    if (isGuest || isPatrol) this.details.open = true;
    setText(this.note, note);
    this.note.hidden = !note;
    this.note.classList.toggle('problem', !isGuest && !isPatrol && !tip);
    const id = this.selectedId;
    this.removeButton.hidden = id === null;
    if (id !== null) {
      const owned = [...resort.lifts, ...resort.groomed, ...resort.buildings, ...resort.streets].find(o => o.id === id)!;
      this.removeButton.disabled = resort.keepReason(id) !== null;
      setText(this.removeButton, this.sure ? 'Sure? Click again' : `Remove, get ${euros(owned.price * RESALE)} back`);
    }
    const { offsetWidth, offsetHeight } = this.popup;
    const { clientWidth, clientHeight } = this.node;
    const fit = (v: number, room: number, from: number) => Math.round(Math.max(from, Math.min(room, v)));
    const x = fit(at.x + 24, clientWidth - offsetWidth - 10, 10);
    const y = fit(at.y - offsetHeight / 2, clientHeight - offsetHeight - 104, 76);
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


  private height(p: Point): string {
    return `${Math.round(this.resort.terrain.height(p.x, p.z)).toLocaleString('en')} m`;
  }

  private closePopup(): void {
    this.select(null);
    this.popup.hidden = true;
  }
}
