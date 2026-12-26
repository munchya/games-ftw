import type { Loop } from '../../../shared/loop';
import { BUILDING_TYPES, BUILDINGS, type BuildingType } from '../data/buildings';
import { CROWD, GUESTS } from '../data/guests';
import { LIFT_TYPES, LIFTS } from '../data/lifts';
import { LIFT_COSTS, RESALE } from '../data/money';
import type { Mountain } from '../data/mountains';
import { profit } from '../sim/business';
import type { Night } from '../sim/night';
import type { Complaint, Resort } from '../sim/resort';
import { button, el, euros, setText } from './dom';
import { MoneyPanel } from './money';
import { ResortPanel, running } from './status';
import type { Tool, Tools } from './tools';

export type Selected = { lift: number } | { slope: number } | { building: number } | { guest: number } | null;

type Menu = 'lifts' | 'buildings' | 'money' | 'resort' | null;

interface Actions {
  resetCamera(): void;
  /** Saves and goes to the start screen. */
  leave(): void;
}

const NEWS_SECONDS = 9;

export class Hud {
  readonly node = el('div', 'hud');
  steepness = false;
  selected: Selected = null;
  private menu: Menu = null;
  private readonly date = el('strong');
  private readonly people = el('strong');
  private readonly stars = el('strong');
  private readonly money = el('strong');
  private readonly trend = el('span');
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
  private readonly drawBar = el('div', 'draw-bar');
  private readonly finish = button('Finish slope', () => this.tools.finish());
  private readonly undo = button('Undo point', () => this.tools.undo());
  private readonly pause: HTMLButtonElement;
  private readonly speed: HTMLButtonElement;
  private readonly tip = el('div', 'tip');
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
    mountain: Mountain,
    private readonly resort: Resort,
    private readonly loop: Loop,
    private readonly tools: Tools,
    private readonly night: Night,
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
    board.append(stat(mountain.name, this.date), stat('On the mountain', this.people), stat('Rating', this.stars), purse);

    this.steps = [
      'Open Lifts and pick one. Start it in the orange circle around the village and end it higher up.',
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
    bar.append(
      toggle('Lifts', () => this.open('lifts'), () => this.menu === 'lifts' || (tools.active !== null && tools.active in LIFTS)),
      toggle('Slope', () => this.choose('slope'), () => tools.active === 'slope'),
      toggle('Buildings', () => this.open('buildings'), () => this.menu === 'buildings' || (tools.active !== null && tools.active in BUILDINGS)),
      toggle('Money', () => this.open('money'), () => this.menu === 'money'),
      this.statusButton,
      el('hr'),
      toggle('Steepness', () => {
        this.steepness = !this.steepness;
      }, () => this.steepness),
      this.pause,
      this.speed,
      button('Reset view', actions.resetCamera),
      button('Menu', actions.leave),
    );
    this.drawBar.append(this.finish, this.undo, button('Cancel', () => tools.choose(null)));

    this.removeButton = button('Remove', () => this.remove(), 'remove');
    const close = button('×', () => this.select(null), 'close');
    close.setAttribute('aria-label', 'Close');
    this.popup.append(close, this.title, this.facts, this.note, this.removeButton);
    this.news.setAttribute('role', 'status');
    this.news.hidden = true;

    const side = el('aside', 'side');
    side.append(this.guide, this.worries);
    this.node.append(
      board, side, this.news, this.drawBar, bar,
      this.menus.lifts, this.menus.buildings, this.panel.node, this.status.node, this.tip, this.popup,
    );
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
    const menu = ({ l: 'lifts', b: 'buildings', m: 'money', r: 'resort' } as const)[key.toLowerCase()];
    if (menu) this.open(menu);
    else if (key.toLowerCase() === 's') this.choose('slope');
  }

  choose(tool: Tool): void {
    this.menu = null;
    this.select(null);
    this.tools.choose(tool);
  }

  select(selected: Selected): void {
    this.selected = selected;
    this.sure = false;
    if (selected && this.menu) this.menu = null;
  }

  private get selectedId(): number | null {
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
    if (this.resort.remove(id)) this.select(null);
  }

  private describe(complaint: Complaint): { text: string; go: (() => void) | null } {
    const { lifts, slopes } = this.resort;
    const build = () => this.menu !== 'buildings' && this.open('buildings');
    switch (complaint.kind) {
      case 'queue':
        return { text: `Queue too long at ${lifts.find(l => l.id === complaint.id)?.name}`, go: () => this.select({ lift: complaint.id }) };
      case 'crowded':
        return { text: `${slopes.find(s => s.id === complaint.id)?.name} is too crowded`, go: () => this.select({ slope: complaint.id }) };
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
        return { text: 'No skis left to rent', go: build };
      case 'bumpy':
        return { text: 'Bumpy slopes, more groomers needed', go: build };
      case 'accident':
        return { text: 'Accidents, more ski patrol needed', go: build };
      case 'price':
        return { text: 'Ski passes are too expensive', go: () => this.menu !== 'money' && this.open('money') };
    }
  }

  /** `at` is where the selected thing is on the screen, `cursor` the pointer. */
  update(now: number, at: { x: number; y: number } | null, cursor: { x: number; y: number } | null): void {
    const { resort, loop, tools } = this;
    const { business } = resort;
    setText(this.date, `Winter ${business.winter}, week ${business.week}${this.night.active ? ' ☾' : ''}`);
    setText(this.people, `${resort.people}`);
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
      setText(this.news, resort.news.text);
    }
    this.news.hidden = now > this.newsUntil;

    for (const name of ['lifts', 'buildings'] as const) this.menus[name].hidden = this.menu !== name;
    if (this.menu) for (const { price, cost } of this.cards) price.classList.toggle('warn', cost() > business.money);
    this.panel.node.hidden = this.menu !== 'money';
    this.panel.update();
    this.status.node.hidden = this.menu !== 'resort';
    this.status.update();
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
    this.updatePopup(at);
  }

  private updateWorries(): void {
    const worries = this.resort.worries
      .filter(w => w.complaint.kind === 'noSlopes' || w.people >= CROWD.each * 3)
      .slice(0, 3)
      .map(w => ({ ...w, ...this.describe(w.complaint) }));
    // Rounded, so the list doesn't flicker.
    const about = (people: number) => Math.max(10, Math.round(people / 50) * 50);
    const key = worries.map(w => `${w.text}${about(w.people)}`).join('|');
    if (key === this.worriesShown) return;
    this.worriesShown = key;
    this.worries.replaceChildren(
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
        ['Queue', `${lift.queue.length * CROWD.each} people`],
        ['Wait', minutes < 1 ? 'none' : `about ${minutes} min`],
      );
      week(lift.id);
      note = problem(lift.id);
    } else if (selected && 'slope' in selected) {
      const slope = resort.slopes.find(s => s.id === selected.slope);
      if (!slope) return this.closePopup();
      title = slope.name;
      mark = slope.color;
      facts.push(
        ['Color', slope.color],
        ['Length', `${Math.round(slope.length)} m`],
        ['Drops', `${Math.round(slope.drop)} m`],
        ['Steepest', `${Math.round(slope.steepest * 100)}%`],
        ['On it now', `${slope.skiers * CROWD.each} people`],
      );
      week(slope.id);
      note = problem(slope.id);
    } else if (selected && 'building' in selected) {
      const building = resort.buildings.find(b => b.id === selected.building);
      if (!building) return this.closePopup();
      const { room, staff, power } = BUILDINGS[building.type];
      title = building.name;
      if (room) facts.push(['Guests', `${building.guests * CROWD.each} of ${room * CROWD.each}`]);
      facts.push(['Staff', `${staff}`]);
      if (power > 0) facts.push(['Electricity', `${power} kW`]);
      week(building.id);
      note = resort.keepReason(building.id) ?? '';
    } else if (selected) {
      const guest = resort.guests.find(g => g.id === selected.guest);
      if (!guest) return this.closePopup();
      title = GUESTS[guest.kind].name;
      const mood = guest.mood > 0.75 ? 'delighted' : guest.mood > 0.5 ? 'happy' : guest.mood > 0.3 ? 'so-so' : 'fed up';
      const hotel = resort.buildings.find(b => b.id === guest.hotel);
      facts.push(['Mood', mood], ['Lift rides', `${guest.runs}`], ['Now', guest.doing], ['Stays', hotel ? `in the ${hotel.name.toLowerCase()}` : 'for the day']);
      if (guest.doing === 'skiing') facts.push(['Speed', `${Math.round(guest.speed * 3.6)} km/h`]);
      note = `“${guest.thought}”`;
    }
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

  private closePopup(): void {
    this.select(null);
    this.popup.hidden = true;
  }
}
