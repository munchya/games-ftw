import { MELTS, PAUSED, POWER_HINTS, POWER_NAMES, TOWER_HINTS, TOWER_NAMES, ZONE_HINTS } from '../data/names';
import { POWER_KINDS, POWERS } from '../data/powers';
import { RULES } from '../data/rules';
import { TOWER_KINDS, TOWERS } from '../data/towers';
import { WAVES } from '../data/waves';
import type { Game, Tower } from '../sim/game';
import { canBuild, zoneAt } from '../sim/path';
import { statsAt } from '../sim/stats';
import type { Point, PowerKind, TowerKind, TowerLevel } from '../sim/types';
import type { Selection } from '../view/world';
import { type Best, loadBest, saveBest } from './best';
import type { Loop } from '../../../shared/loop';
import { placePopup } from './popup';
import type { Sound } from './sound';
import { waveStatus } from './status';

const CONFIRM_MS = 3000;
/** Clicks this soon after a button changed its meaning were meant for the old one. */
const SETTLE_MS = 300;
const storage = () => window.localStorage;

function bestText(best: Best | null): string {
  return best ? `Best: ${best.cleared} of ${WAVES.length} waves, ${best.lives} cake left` : 'Best: none yet';
}

type Child = Node | string;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

function button(className: string, onClick: () => void, ...children: Child[]): HTMLButtonElement {
  const node = el('button', className, ...children);
  node.type = 'button';
  node.addEventListener('click', event => {
    // After a mouse click, give the keyboard back so Space pauses instead of clicking again.
    if (event.detail > 0) node.blur();
    onClick();
  });
  return node;
}

function setText(node: Node, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

/** The board across the top, the bubble by the chosen tile, the buttons below, and the end screen. */
export class Panel {
  private readonly crumbs = el('strong');
  private readonly cake = el('strong');
  private readonly wave = el('strong');
  private readonly statusTitle = el('strong');
  private readonly statusDetail = el('span');
  private readonly progress = el('i');

  private readonly start: HTMLButtonElement;
  private readonly pause: HTMLButtonElement;
  private readonly speed: HTMLButtonElement;
  private readonly mute: HTMLButtonElement;
  private readonly restart: HTMLButtonElement;
  private readonly toolbar: HTMLElement;
  private readonly powers: { kind: PowerKind; use: HTMLButtonElement; note: HTMLElement }[];
  private readonly aiming = el('p', 'aiming');
  private readonly board: HTMLElement;
  private readonly help: HTMLElement;
  private readonly popup = el('section', 'popup');
  private readonly pausedNote: HTMLElement;
  private readonly ending = el('div', 'ending');
  private readonly best = el('p', 'hint', bestText(loadBest(storage)));

  /** What the popup shows; it is rebuilt only when this changes. */
  private popupKey = '';
  private refreshPopup: () => void = () => {};
  private confirmUntil = 0;
  private popupChanged = -Infinity;

  constructor(
    private readonly root: HTMLElement,
    private readonly game: () => Game,
    private readonly loop: Loop,
    private readonly sel: Selection,
    private readonly sound: Sound,
    private readonly actions: {
      restart(): void;
      resetCamera(): void;
      /** Where a point `height` above a tile is on screen, in pixels from the stage's corner. */
      toScreen(tile: Point, height: number): Point;
    },
  ) {
    this.start = button('primary', () => this.game().startWave());
    this.pause = button('', () => this.togglePause());
    this.speed = button('', () => {
      this.loop.speed = this.loop.speed === 1 ? 2 : 1;
    });
    this.mute = button('quiet', () => {
      this.sound.muted = !this.sound.muted;
    });
    this.restart = button('quiet', () => this.askRestart());

    this.board = el(
      'header',
      'board',
      el('div', 'stat crumbs', el('span', '', 'Crumbs'), this.crumbs),
      el('div', 'stat cake', el('span', '', 'Cake'), this.cake),
      el('div', 'stat', el('span', '', 'Wave'), this.wave),
      el('div', 'status', this.statusTitle, this.statusDetail, el('div', 'progress', this.progress)),
    );
    this.pausedNote = button('paused-note', () => this.togglePause(), 'Paused. ', PAUSED);
    this.help = el(
      'div',
      'help',
      el('p', '', 'Click a tile to place a tower. Bugs may take either trail, and drop 50% more crumbs before the trails meet.'),
      this.best,
    );
    this.toolbar = el(
      'nav',
      'toolbar',
      this.start,
      this.pause,
      this.speed,
      button('quiet', () => this.actions.resetCamera(), 'Reset view'),
      this.mute,
      this.restart,
    );
    this.powers = POWER_KINDS.map((kind, i) => {
      const note = el('span', 'note');
      const use = button(`power ${kind}`, () => this.choosePower(kind), el('kbd', '', String(i + 1)), el('span', 'name', POWER_NAMES[kind]), note);
      return { kind, use, note };
    });
    this.popup.setAttribute('aria-label', 'Tower');
    root.append(this.board, this.popup, el('div', 'dock', this.help, this.aiming, this.pausedNote, el('div', 'controls', el('div', 'powers', ...this.powers.map(p => p.use)), this.toolbar)), this.ending);

    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') this.select(null);
      const power = POWER_KINDS[Number(event.key) - 1];
      if (power && !event.repeat && !event.metaKey && !event.ctrlKey) this.choosePower(power);
      if (event.key === ' ' && !(event.target instanceof HTMLButtonElement)) {
        event.preventDefault();
        if (!event.repeat) this.togglePause();
      }
    });
  }

  select(tile: Selection['tile']): void {
    this.sel.tile = tile;
    this.sel.preview = null;
    this.sel.power = null;
  }

  /** Uses the chosen power on a spot. */
  usePower(at: Point): void {
    if (this.sel.power && this.game().usePower(this.sel.power, at)) this.sel.power = null;
  }

  /** The next click on the counter uses it, unless it needs no spot; choosing it again puts it back. */
  private choosePower(kind: PowerKind): void {
    const game = this.game();
    if (!game.canChange || game.powerState(kind) !== 'ready') return;
    if (kind === 'rush') {
      game.usePower(kind);
      return;
    }
    const chosen = this.sel.power === kind ? null : kind;
    this.select(null);
    this.sel.power = chosen;
  }

  update(): void {
    const game = this.game();
    setText(this.crumbs, String(game.gold));
    setText(this.cake, `${game.lives} / ${RULES.startLives}`);
    this.cake.parentElement!.classList.toggle('low', game.lives <= 5);
    setText(this.wave, `${game.wave} / ${WAVES.length}`);
    const status = waveStatus(game);
    setText(this.statusTitle, status.title);
    setText(this.statusDetail, status.detail);
    this.progress.style.width = `${status.progress * 100}%`;

    const between = game.phase === 'ready' || game.phase === 'countdown';
    const bonus = game.earlyBonus();
    this.start.disabled = !between || !game.canChange;
    setText(this.start, game.over ? 'Game over' : !between ? 'Wave under way' : bonus > 0 ? `Start wave (+${bonus})` : 'Start wave');
    this.pause.disabled = game.over;
    setText(this.pause, this.loop.paused ? 'Resume' : 'Pause');
    setText(this.speed, this.loop.speed === 1 ? '1x' : '2x');
    this.speed.setAttribute('aria-label', `Speed ${this.loop.speed}x`);
    setText(this.mute, this.sound.muted ? 'Unmute' : 'Mute');
    setText(this.restart, performance.now() < this.confirmUntil ? 'Sure?' : 'Restart');
    this.help.hidden = game.wave > 0 || this.sel.tile !== null || this.loop.paused;
    this.pausedNote.hidden = !this.loop.paused || game.over;

    this.updatePowers(game);
    this.updatePopup(game);
    this.updateEnding(game);
  }

  private updatePowers(game: Game): void {
    // The wave may end, or the game pause, while the player is still aiming.
    if (this.sel.power && (!game.canChange || game.powerState(this.sel.power) !== 'ready')) this.sel.power = null;
    this.root.classList.toggle('aiming-power', this.sel.power !== null);
    this.aiming.hidden = this.sel.power === null;
    if (this.sel.power) setText(this.aiming, `${POWER_HINTS[this.sel.power]} Escape cancels.`);
    for (const { kind, use, note } of this.powers) {
      const { cost, cooldown, unlockAfter } = POWERS[kind];
      const state = game.powerState(kind);
      const left = game.powerCooldown[kind];
      use.disabled = state !== 'ready' || !game.canChange;
      use.dataset.state = state;
      const active = kind === 'rush' && game.rushLeft > 0;
      use.classList.toggle('active', active);
      use.setAttribute('aria-pressed', String(this.sel.power === kind));
      use.style.setProperty('--cooling', String(left / cooldown));
      setText(note, active ? `${Math.ceil(game.rushLeft)} s to go` : state === 'locked' ? `Clear wave ${unlockAfter}` : state === 'cooling' ? `${Math.ceil(left)} s` : `${cost} crumbs`);
    }
  }

  /** A button in the popup, which changes under the pointer after every click. */
  private popupButton(className: string, onClick: () => void, ...children: Child[]): HTMLButtonElement {
    return button(
      className,
      () => {
        const now = performance.now();
        if (now - this.popupChanged <= SETTLE_MS) return;
        this.popupChanged = now;
        onClick();
      },
      ...children,
    );
  }

  private togglePause(): void {
    if (!this.game().over) this.loop.paused = !this.loop.paused;
  }

  private askRestart(): void {
    const now = performance.now();
    if (this.game().over || now < this.confirmUntil) {
      if (!this.game().over && this.confirmUntil - now > CONFIRM_MS - SETTLE_MS) return;
      this.confirmUntil = 0;
      this.actions.restart();
    } else {
      this.confirmUntil = now + CONFIRM_MS;
    }
  }

  private updatePopup(game: Game): void {
    const { tile } = this.sel;
    const tower = tile ? game.towerAt(tile.x, tile.y) : undefined;
    const key = game.over ? 'over' : tower ? `tower ${tower.id} ${tower.level}` : tile ? `tile ${tile.x} ${tile.y}` : 'none';
    if (key !== this.popupKey) {
      this.popupKey = key;
      this.popupChanged = performance.now();
      this.sel.preview = null;
      this.refreshPopup = () => {};
      this.popup.hidden = game.over || !tile;
      if (tower) this.showTower(tower);
      else if (tile) this.showShop(tile);
    }
    if (this.popup.hidden || !tile) return;
    this.refreshPopup();
    this.placePopup(tile, tower !== undefined);
  }

  /** Follows the tile while the camera moves. */
  private placePopup(tile: Point, hasTower: boolean): void {
    const { x, y, side, tail } = placePopup(
      this.actions.toScreen(tile, hasTower ? 1.1 : 0.2),
      this.actions.toScreen({ x: tile.x, y: tile.y + 0.5 }, 0),
      { width: this.popup.offsetWidth, height: this.popup.offsetHeight },
      {
        left: 8,
        top: this.board.offsetTop + this.board.offsetHeight + 8,
        right: this.root.clientWidth - 8,
        bottom: this.toolbar.getBoundingClientRect().top - this.root.getBoundingClientRect().top - 8,
      },
    );
    this.popup.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    this.popup.style.setProperty('--tail', `${Math.round(tail)}px`);
    this.popup.dataset.side = side;
  }

  private header(title: string, level = ''): HTMLElement {
    const close = button('close', () => this.select(null), '×');
    close.setAttribute('aria-label', 'Close');
    return el('header', '', el('h2', '', title), el('span', 'hint', level), close);
  }

  private showShop(at: Point): void {
    const hint = el('p', 'hint');
    const items = TOWER_KINDS.map(kind => {
      const { cost } = TOWERS[kind][0];
      const buy = this.popupButton(
        `shop-item ${kind}`,
        () => {
          const { tile } = this.sel;
          if (tile) this.game().build(kind, tile.x, tile.y);
        },
        el('span', 'name', TOWER_NAMES[kind]),
        el('span', 'cost', String(cost)),
      );
      const preview = (value: TowerKind | null) => () => {
        this.sel.preview = value;
      };
      // On the list item, because a disabled button reports no pointer events.
      const item = el('li', '', buy);
      item.addEventListener('pointerenter', preview(kind));
      item.addEventListener('pointerleave', preview(null));
      buy.addEventListener('focus', preview(kind));
      return { item, buy, cost, allowed: canBuild(kind, at.x, at.y) };
    });
    const paused = pausedHint();
    this.popup.replaceChildren(this.header('Pick a tower'), ...zoneNote(at), el('ul', 'shop', ...items.map(i => i.item)), hint, paused);
    this.refreshPopup = () => {
      for (const { buy, cost, allowed } of items) buy.disabled = !allowed || !this.game().canChange || this.game().gold < cost;
      paused.hidden = !this.loop.paused;
      hint.hidden = this.loop.paused;
      const { preview } = this.sel;
      setText(hint, !preview ? 'Point at one to see its range.' : canBuild(preview, at.x, at.y) ? TOWER_HINTS[preview] : MELTS);
    };
  }

  private showTower(tower: Tower): void {
    const stats = statsAt(tower.kind, tower.level, tower.x, tower.y);
    const next = tower.level < 2 ? statsAt(tower.kind, (tower.level + 1) as 1 | 2, tower.x, tower.y) : null;
    const cost = this.game().upgradeCost(tower.id);
    const upgrade = this.popupButton(
      'primary',
      () => this.game().upgrade(tower.id),
      cost === null ? 'Max level' : `Upgrade (${cost})`,
    );
    const sell = this.popupButton(
      '',
      () => this.game().sell(tower.id),
      `Sell (+${this.game().sellValue(tower.id)})`,
    );
    const paused = pausedHint();
    this.popup.replaceChildren(
      this.header(TOWER_NAMES[tower.kind], `Level ${tower.level + 1} of 3`),
      ...zoneNote(tower),
      statTable(stats, next),
      el('div', 'actions', upgrade, sell),
      paused,
    );
    this.refreshPopup = () => {
      const { canChange, gold } = this.game();
      upgrade.disabled = !canChange || cost === null || gold < cost;
      sell.disabled = !canChange;
      paused.hidden = !this.loop.paused;
    };
  }

  private updateEnding(game: Game): void {
    if (this.ending.hidden === !game.over) return;
    this.ending.hidden = !game.over;
    if (!game.over) return;
    const { title } = waveStatus(game);
    const isBest = saveBest(storage, { cleared: game.cleared, lives: game.lives });
    if (isBest) setText(this.best, bestText({ cleared: game.cleared, lives: game.lives }));
    this.ending.replaceChildren(
      el(
        'div',
        'ending-card',
        el('h1', '', title),
        ...(isBest ? [el('p', 'new-best', 'New best!')] : []),
        el('p', '', `Waves cleared: ${game.cleared} of ${WAVES.length}`),
        el('p', '', `Cake left: ${game.lives} of ${RULES.startLives}`),
        ...(isBest ? [] : [el('p', 'hint', this.best.textContent ?? '')]),
        button('primary', () => this.actions.restart(), 'Play again'),
      ),
    );
  }
}

/** Stands in the popup while its buttons are off. */
function pausedHint(): HTMLElement {
  return el('p', 'paused-hint', PAUSED);
}

/** Names the tile's zone and what it does, if it has one. */
function zoneNote({ x, y }: Point): HTMLElement[] {
  const zone = zoneAt(x, y);
  return zone ? [el('p', `zone on-${zone}`, ZONE_HINTS[zone])] : [];
}

/** At most one decimal, without a trailing zero. */
const short = (value: number) => String(Number(value.toFixed(1)));

/** Current numbers, with the next level's beside them. */
function statTable(now: TowerLevel, next: TowerLevel | null): HTMLElement {
  const rows: [string, (l: TowerLevel) => string | null][] = [
    ['Damage', l => short(l.damage)],
    ['Range', l => String(Number(l.range.toFixed(2)))],
    ['Shots per second', l => (1 / l.cooldown).toFixed(1)],
    ['Blast size', l => (l.splash ? String(l.splash) : null)],
    ['Slows by', l => (l.slow ? `${Math.round((1 - l.slow.factor) * 100)}%` : null)],
  ];
  const table = el('dl', 'stats');
  for (const [label, read] of rows) {
    const value = read(now);
    if (value === null) continue;
    const later = next && read(next);
    table.append(el('dt', '', label), el('dd', '', value, later && later !== value ? el('em', '', ` → ${later}`) : ''));
  }
  return table;
}
