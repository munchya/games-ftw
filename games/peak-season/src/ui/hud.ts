import type { Loop } from '../../../shared/loop';
import { CROWD, GUESTS } from '../data/guests';
import { LIFT_TYPES, LIFTS } from '../data/lifts';
import type { Mountain } from '../data/mountains';
import type { Complaint, Resort } from '../sim/resort';
import type { Tool, Tools } from './tools';

export type Selected = { lift: number } | { slope: number } | { guest: number } | null;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

/** Only touches the page when something changed. */
function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

const TOOLS: { tool: Tool; name: string; hint: string }[] = [
  ...LIFT_TYPES.map(tool => ({ tool, name: LIFTS[tool].name, hint: LIFTS[tool].hint })),
  { tool: 'slope', name: 'Slope', hint: 'Draw a way down' },
];

export class Hud {
  private readonly people = el('strong');
  private readonly stars = el('strong');
  private readonly worries = el('ul', 'worries');
  private readonly guide = el('ol', 'guide');
  private readonly steps: HTMLElement[];
  private readonly buttons = new Map<Tool, HTMLButtonElement>();
  private readonly drawBar = el('div', 'draw-bar');
  private readonly finish = this.button('Finish slope', () => this.tools.finish());
  private readonly pause: HTMLButtonElement;
  private readonly speed: HTMLButtonElement;
  private readonly steep: HTMLButtonElement;
  private readonly tip = el('div', 'tip');
  private readonly popup = el('section', 'popup');
  private readonly title = el('h2');
  private readonly facts = el('dl');
  private readonly note = el('p');
  private readonly removeButton: HTMLButtonElement;
  private worriesShown = '';
  private factsShown = '';
  private sure = false;
  steepness = false;
  selected: Selected = null;

  constructor(
    parent: HTMLElement,
    mountain: Mountain,
    private readonly resort: Resort,
    private readonly loop: Loop,
    private readonly tools: Tools,
    resetCamera: () => void,
  ) {
    const board = el('header', 'board');
    const place = el('div', 'place');
    place.append(el('h1', '', mountain.name), el('span', '', mountain.country));
    const stat = (name: string, value: HTMLElement) => {
      const box = el('div', 'stat');
      box.append(el('span', '', name), value);
      return box;
    };
    board.append(place, stat('On the mountain', this.people), stat('Rating', this.stars));

    this.steps = [
      'Pick a lift below. Start it in the orange circle around the village and end it higher up.',
      'Pick Slope. Draw from the top of the lift back down to the village.',
      'Watch who comes. Click a lift, a slope or a guest to learn more.',
    ].map(text => el('li', '', text));
    this.guide.append(...this.steps);

    const bar = el('nav', 'toolbar');
    for (const { tool, name, hint } of TOOLS) {
      const button = this.button(name, () => this.choose(tool));
      button.title = hint;
      button.classList.add('tool');
      this.buttons.set(tool, button);
      bar.append(button);
    }
    this.steep = this.button('Steepness', () => {
      this.steepness = !this.steepness;
    });
    this.pause = this.button('Pause', () => {
      loop.paused = !loop.paused;
    });
    this.speed = this.button('1x', () => {
      loop.speed = loop.speed === 4 ? 1 : loop.speed * 2;
    });
    bar.append(el('hr'), this.steep, this.pause, this.speed, this.button('Reset view', resetCamera));

    this.drawBar.append(
      this.finish,
      this.button('Undo point', () => tools.undo()),
      this.button('Cancel', () => tools.choose(null)),
    );

    this.removeButton = this.button('Remove', () => this.remove());
    const close = this.button('×', () => this.select(null));
    close.className = 'close';
    close.setAttribute('aria-label', 'Close');
    this.popup.append(close, this.title, this.facts, this.note, this.removeButton);

    const side = el('aside', 'side');
    side.append(this.guide, this.worries);
    const credit = el('small', 'credit', mountain.credit);
    parent.append(credit, board, side, this.drawBar, bar, this.tip, this.popup);
  }

  private button(text: string, click: () => void): HTMLButtonElement {
    const button = el('button', '', text);
    button.type = 'button';
    button.addEventListener('click', () => {
      click();
      // Leaves the keyboard shortcuts to the map.
      button.blur();
    });
    return button;
  }

  choose(tool: Tool): void {
    this.select(null);
    this.tools.choose(tool);
  }

  select(selected: Selected): void {
    this.selected = selected;
    this.sure = false;
  }

  private remove(): void {
    const { selected } = this;
    if (!selected || 'guest' in selected) return;
    if (!this.sure) {
      this.sure = true;
      return;
    }
    this.resort.remove('lift' in selected ? selected.lift : selected.slope);
    this.select(null);
  }

  private describe(complaint: Complaint): { text: string; select: Selected } {
    const { lifts, slopes } = this.resort;
    switch (complaint.kind) {
      case 'queue':
        return { text: `Queue too long at ${lifts.find(l => l.id === complaint.id)?.name}`, select: { lift: complaint.id } };
      case 'crowded':
        return { text: `${slopes.find(s => s.id === complaint.id)?.name} is too crowded`, select: { slope: complaint.id } };
      case 'noSlopes':
        return { text: `No good way around for ${GUESTS[complaint.guest].name.toLowerCase()}s`, select: null };
      case 'fewSlopes':
        return { text: 'Too few different slopes', select: null };
      case 'hungry':
        return { text: 'Nowhere to eat', select: null };
      case 'rental':
        return { text: 'No skis to rent', select: null };
      case 'bumpy':
        return { text: 'Bumpy slopes: build a groomer garage', select: null };
      case 'accident':
        return { text: 'Accidents: build more ski patrol', select: null };
      case 'price':
        return { text: 'Ski passes are too expensive', select: null };
    }
  }

  /** `at` is where the selected thing is on the screen, `cursor` the pointer. */
  update(at: { x: number; y: number } | null, cursor: { x: number; y: number } | null): void {
    const { resort, loop, tools } = this;
    setText(this.people, `${resort.people}`);
    const stars = resort.stars;
    setText(this.stars, stars === null ? 'New' : `${stars.toFixed(1)} ★`);

    const done = [resort.lifts.length > 0, resort.slopes.some(s => !resort.network.problems.has(s.id)), resort.mood !== null];
    this.steps.forEach((step, i) => {
      step.classList.toggle('done', done[i]);
      step.classList.toggle('now', !done[i] && done.slice(0, i).every(Boolean));
    });
    this.guide.hidden = done.every(Boolean);

    const worries = resort.worries.filter(w => w.complaint.kind === 'noSlopes' || w.people >= CROWD.each * 3).slice(0, 3).map(w => ({ ...w, ...this.describe(w.complaint) }));
    // Rounded, so the list doesn't flicker.
    const about = (people: number) => Math.max(10, Math.round(people / 50) * 50);
    const key = worries.map(w => `${w.text}${about(w.people)}`).join('|');
    if (key !== this.worriesShown) {
      this.worriesShown = key;
      this.worries.replaceChildren(
        ...worries.map(({ text, people, select }) => {
          const li = el('li');
          const label = `${text} (${about(people)} people)`;
          li.append(select ? this.button(label, () => this.select(select)) : el('span', '', label));
          return li;
        }),
      );
    }

    for (const [tool, button] of this.buttons) button.setAttribute('aria-pressed', `${tools.active === tool}`);
    this.steep.setAttribute('aria-pressed', `${this.steepness}`);
    setText(this.pause, loop.paused ? 'Play' : 'Pause');
    setText(this.speed, `${loop.speed}x`);
    this.drawBar.hidden = !tools.drawing;
    this.finish.hidden = tools.active !== 'slope';
    this.finish.disabled = !tools.canFinish;

    this.tip.hidden = !tools.hint || !cursor;
    if (tools.hint && cursor) {
      setText(this.tip, tools.hint.text);
      this.tip.classList.toggle('bad', tools.hint.bad);
      const { offsetWidth, offsetHeight, parentElement } = this.tip;
      const x = Math.min(cursor.x + 18, parentElement!.clientWidth - offsetWidth - 8);
      const y = cursor.y + 18 + offsetHeight > parentElement!.clientHeight - 80 ? cursor.y - offsetHeight - 14 : cursor.y + 18;
      this.tip.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    }
    this.updatePopup(at);
  }

  private updatePopup(at: { x: number; y: number } | null): void {
    const { resort, selected } = this;
    const facts: [string, string][] = [];
    let title = '';
    let note = '';
    let mark = '';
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
        ['Carried', `${lift.carried * CROWD.each} people`],
      );
      note = resort.network.problems.get(lift.id) ?? '';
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
      note = resort.network.problems.get(slope.id) ?? '';
    } else if (selected) {
      const guest = resort.guests.find(g => g.id === selected.guest);
      if (!guest) return this.closePopup();
      title = GUESTS[guest.kind].name;
      const mood = guest.mood > 0.75 ? 'delighted' : guest.mood > 0.5 ? 'happy' : guest.mood > 0.3 ? 'so-so' : 'fed up';
      facts.push(['Mood', mood], ['Lift rides', `${guest.runs}`], ['Now', guest.doing]);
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
    this.removeButton.hidden = 'guest' in selected;
    setText(this.removeButton, this.sure ? 'Sure? Click again' : 'Remove');
    const { offsetWidth, offsetHeight, parentElement } = this.popup;
    const fit = (v: number, room: number, from: number) => Math.round(Math.min(room, Math.max(from, v)));
    const x = fit(at.x + 24, parentElement!.clientWidth - offsetWidth - 10, 10);
    const y = fit(at.y - offsetHeight / 2, parentElement!.clientHeight - offsetHeight - 84, 84);
    this.popup.style.transform = `translate(${x}px, ${y}px)`;
  }

  private closePopup(): void {
    this.select(null);
    this.popup.hidden = true;
  }
}
