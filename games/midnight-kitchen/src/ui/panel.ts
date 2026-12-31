import { PANTRY, SOLD_AS } from '../data/pantry';
import { STAR_IDS, type StarId } from '../data/stars';
import { houseRule, MELTS, PAUSED, POWER_HINTS, POWER_NAMES, STAR_NAMES, starHint, TOO_COLD, TOWER_HINTS, TOWER_NAMES, ZONE_HINTS } from '../data/names';
import { POWER_KINDS, POWERS } from '../data/powers';
import { RULES } from '../data/rules';
import { TOWER_KINDS, TOWERS } from '../data/towers';
import { WAVES } from '../data/waves';
import type { Game, Tower } from '../sim/game';
import type { Track } from '../sim/path';
import type { Point, PowerKind, TowerKind, TowerLevel } from '../sim/types';
import type { Portraits } from '../view/portraits';
import type { Selection } from '../view/world';
import { loadBest, saveBest, type Slot } from './best';
import { button, type Child, el, setText } from './dom';
import type { Loop } from '../../../shared/loop';
import { bestText } from './menu';
import { starCount } from './pantry';
import { placePopup } from './popup';
import { award, left, loadProgress, starsOf } from './progress';
import { Recipes } from './recipes';
import type { Sound } from './sound';
import { newcomers, waveStatus } from './status';

const CONFIRM_MS = 3000;
/** Clicks this soon after a button changed its meaning were meant for the old one. */
const SETTLE_MS = 300;
const storage = () => window.localStorage;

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
  private readonly music: HTMLButtonElement;
  private readonly restart: HTMLButtonElement;
  private readonly controls: HTMLElement;
  private readonly towers: { kind: TowerKind; pick: HTMLButtonElement; cost: HTMLElement }[];
  private readonly powers: { kind: PowerKind; use: HTMLButtonElement; note: HTMLElement }[];
  private readonly aiming = el('p', 'aiming');
  private readonly board: HTMLElement;
  private readonly top: HTMLElement;
  private readonly help: HTMLElement;
  private readonly popup = el('section', 'popup');
  private readonly pausedNote: HTMLElement;
  private readonly ending = el('div', 'ending');
  /** What the game that just ended achieved. */
  private result: { isBest: boolean; fresh: StarId[] } | null = null;
  private readonly recipes = new Recipes(() => this.game());
  private readonly rule = el('p', 'house-rule');
  private readonly helpText = el('p');
  private readonly best = el('p', 'hint');

  /** While the menu is in front, the keys belong to it. */
  covered = false;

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
    private readonly portraits: Portraits,
    private readonly actions: {
      restart(): void;
      /** Goes on after a win. */
      goOn(): void;
      menu(): void;
      pantry(): void;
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
    this.music = button('quiet', () => {
      this.sound.musicOn = !this.sound.musicOn;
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
      this.helpText,
      this.best,
    );
    const toolbar = el('nav', 'toolbar', this.start, this.pause, this.speed);
    const system = el(
      'nav',
      'system',
      button('quiet', () => this.actions.resetCamera(), 'Reset view'),
      this.mute,
      this.music,
      this.restart,
      button('quiet', () => this.actions.menu(), 'Menu'),
    );
    this.powers = POWER_KINDS.map((kind, i) => {
      const note = el('span', 'note');
      const use = button(`power ${kind}`, () => this.choosePower(kind), el('kbd', '', String(i + 1)), el('span', 'name', POWER_NAMES[kind]), note);
      return { kind, use, note };
    });
    this.towers = TOWER_KINDS.map(kind => {
      const cost = el('span', 'cost');
      const pick = button(
        `tower ${kind}`,
        () => this.chooseTower(kind),
        this.picture(kind, 0),
        el('span', 'name', TOWER_NAMES[kind]),
        cost,
      );
      return { kind, pick, cost };
    });
    this.controls = el('div', 'controls', dockGroup('Towers', 'towers', this.towers.map(t => t.pick)), dockGroup('Super powers', 'powers', this.powers.map(p => p.use)), toolbar);
    this.popup.setAttribute('aria-label', 'Tower');
    this.top = el('div', 'top', this.board, system, el('div', 'extras', this.rule, this.recipes.badges));
    root.append(this.top, this.popup, el('div', 'dock', this.help, this.aiming, this.pausedNote, this.controls), this.ending, this.recipes.dialog);

    document.addEventListener('keydown', event => {
      if (this.covered) return;
      if (this.recipes.isOpen) {
        // The game waits for a choice, so the other keys have nothing to do.
        if (!event.repeat && !event.metaKey && !event.ctrlKey) this.recipes.pick(Number(event.key) - 1);
        return;
      }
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
    this.sel.build = null;
  }

  private picture(kind: TowerKind, level: 0 | 1 | 2): HTMLElement {
    const image = el('img', 'portrait');
    image.src = this.portraits[kind][level];
    image.alt = '';
    image.draggable = false;
    return image;
  }

  /** The next clicks on tiles place it; choosing it again puts it back. */
  private chooseTower(kind: TowerKind): void {
    const game = this.game();
    if (!game.canChange || !game.owns(kind) || game.gold < TOWERS[kind][0].cost) return;
    const chosen = this.sel.build === kind ? null : kind;
    this.select(null);
    this.sel.build = chosen;
  }

  /** Places the chosen tower. On a tile that is taken nothing happens, so a click slightly off does not put it back. */
  place(tile: Point): void {
    const { build } = this.sel;
    // It stays chosen for the next one, as long as there are crumbs for it.
    if (build) this.game().build(build, tile.x, tile.y);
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
    setText(this.wave, game.endless ? `${game.wave}, endless` : `${game.wave} / ${WAVES.length}`);
    const status = waveStatus(game);
    setText(this.statusTitle, status.title);
    setText(this.statusDetail, status.detail);
    this.progress.style.width = `${status.progress * 100}%`;

    const between = game.phase === 'ready' || game.phase === 'countdown';
    const bonus = game.earlyBonus();
    this.start.disabled = !between || game.offer !== null || !game.canChange;
    setText(this.start, game.over ? 'Game over' : !between ? 'Wave under way' : bonus > 0 ? `Start wave (+${bonus})` : 'Start wave');
    this.pause.disabled = game.over;
    setText(this.pause, this.loop.paused ? 'Resume' : 'Pause');
    setText(this.speed, this.loop.speed === 1 ? '1x' : '2x');
    this.speed.setAttribute('aria-label', `Speed ${this.loop.speed}x`);
    setText(this.mute, this.sound.muted ? 'Unmute' : 'Mute');
    setText(this.music, this.sound.musicOn ? 'Music off' : 'Music on');
    this.music.disabled = this.sound.muted;
    setText(this.restart, performance.now() < this.confirmUntil ? 'Sure?' : 'Restart');
    this.updateHelp(game);
    this.pausedNote.hidden = !this.loop.paused || game.over;

    this.updateRule(game);
    this.recipes.update();
    this.updateTowers(game);
    this.updatePowers(game);
    this.updatePopup(game);
    this.updateEnding(game);
  }

  /** The third star, while it can still be won or was just lost. */
  private updateRule(game: Game): void {
    this.rule.hidden = game.endless || game.over;
    this.rule.classList.toggle('broken', !game.ruleKept);
    setText(this.rule, `${game.ruleKept ? '★' : '☆'} ${houseRule(game.track.map)}${game.ruleKept ? '' : ' (broken)'}`);
  }

  private updateTowers(game: Game): void {
    const { build } = this.sel;
    if (build && (!game.canChange || game.gold < TOWERS[build][0].cost)) this.sel.build = null;
    this.root.classList.toggle('placing', this.sel.build !== null);
    for (const { kind, pick, cost } of this.towers) {
      const owned = game.owns(kind);
      if (pick.dataset.owned !== String(owned)) {
        pick.dataset.owned = String(owned);
        const item = SOLD_AS[kind];
        const price = owned || !item ? `${TOWERS[kind][0].cost} crumbs` : `in the pantry for ${starCount(PANTRY[item].costs[0])}`;
        setText(cost, owned || !item ? String(TOWERS[kind][0].cost) : `★ ${PANTRY[item].costs[0]}`);
        pick.title = `${TOWER_NAMES[kind]}. ${TOWER_HINTS[kind]}${owned ? '' : ` Get it ${price}, then start a new game.`}`;
        pick.setAttribute('aria-label', `${TOWER_NAMES[kind]}, ${price}`);
      }
      pick.disabled = !owned || !game.canChange || game.gold < TOWERS[kind][0].cost;
      pick.setAttribute('aria-pressed', String(this.sel.build === kind));
    }
  }

  /** What to do with the chosen tower, and why it can not go on some tiles. */
  private placingHint(kind: TowerKind): string {
    const { aim } = this.sel;
    const zone = aim && this.game().track.zoneAt(Math.round(aim.x), Math.round(aim.y))?.zone;
    if (kind === 'frost' && zone === 'stove') return MELTS;
    if (kind === 'sniper' && zone === 'frost') return TOO_COLD;
    return `Click an outlined tile to place the ${TOWER_NAMES[kind]}. Right-click to cancel.`;
  }

  /** How to play before the first wave, and later who is new in the next one. */
  private updateHelp(game: Game): void {
    const first = game.wave === 0;
    const text = first
      ? 'Pick a tower below and click a tile, or click a tile first. Bugs may take either trail, and drop 50% more crumbs before the trails meet.'
      : newcomers(game);
    this.help.hidden = !text || this.sel.tile !== null || this.sel.build !== null || this.loop.paused;
    this.best.hidden = !first;
    if (this.help.hidden) return;
    setText(this.helpText, text);
    if (first) setText(this.best, bestText(loadBest(storage, slotOf(game))));
  }

  private updatePowers(game: Game): void {
    // The wave may end, or the game pause, while the player is still aiming.
    if (this.sel.power && (!game.canChange || game.powerState(this.sel.power) !== 'ready')) this.sel.power = null;
    this.root.classList.toggle('aiming-power', this.sel.power !== null);
    this.aiming.hidden = this.sel.power === null && this.sel.build === null;
    if (this.sel.build) setText(this.aiming, this.placingHint(this.sel.build));
    if (this.sel.power) setText(this.aiming, `${POWER_HINTS[this.sel.power]} Right-click or Escape cancels.`);
    for (const { kind, use, note } of this.powers) {
      const { unlockAfter } = POWERS[kind];
      const state = game.powerState(kind);
      const left = game.powerCooldown[kind];
      use.disabled = state !== 'ready' || !game.canChange;
      use.dataset.state = state;
      const active = kind === 'rush' && game.rushLeft > 0;
      use.classList.toggle('active', active);
      use.setAttribute('aria-pressed', String(this.sel.power === kind));
      use.style.setProperty('--cooling', String(left / game.powerWait(kind)));
      setText(note, active ? `${Math.ceil(game.rushLeft)} s to go` : state === 'locked' ? `Clear wave ${unlockAfter}` : state === 'cooling' ? `${Math.ceil(left)} s` : `${game.powerCost(kind)} crumbs`);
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
    const key = game.over ? 'over' : tower ? `tower ${tower.id} ${tower.level} ${game.recipes.length}` : tile ? `tile ${tile.x} ${tile.y}` : 'none';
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
      this.actions.toScreen(tile, hasTower ? 1.65 : 0.2),
      this.actions.toScreen({ x: tile.x, y: tile.y + 0.5 }, 0),
      { width: this.popup.offsetWidth, height: this.popup.offsetHeight },
      {
        left: 8,
        top: this.top.offsetTop + this.top.offsetHeight + 8,
        right: this.root.clientWidth - 8,
        bottom: this.controls.getBoundingClientRect().top - this.root.getBoundingClientRect().top - 8,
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
    const { track } = this.game();
    const hint = el('p', 'hint');
    const items = TOWER_KINDS.filter(kind => this.game().owns(kind)).map(kind => {
      const { cost } = TOWERS[kind][0];
      const buy = this.popupButton(
        `shop-item ${kind}`,
        () => {
          const { tile } = this.sel;
          if (tile) this.game().build(kind, tile.x, tile.y);
        },
        this.picture(kind, 0),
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
      return { item, buy, cost, allowed: track.canBuild(kind, at.x, at.y) };
    });
    const paused = pausedHint();
    this.popup.replaceChildren(this.header('Pick a tower'), ...zoneNote(track, at), el('ul', 'shop', ...items.map(i => i.item)), hint, paused);
    this.refreshPopup = () => {
      for (const { buy, cost, allowed } of items) buy.disabled = !allowed || !this.game().canChange || this.game().gold < cost;
      paused.hidden = !this.loop.paused;
      hint.hidden = this.loop.paused;
      const { preview } = this.sel;
      setText(hint, !preview ? 'Point at one to see its range.' : track.canBuild(preview, at.x, at.y) ? TOWER_HINTS[preview] : preview === 'frost' ? MELTS : TOO_COLD);
    };
  }

  private showTower(tower: Tower): void {
    const game = this.game();
    const { track } = game;
    const stats = game.statsOf(tower.kind, tower.level, tower.x, tower.y);
    const next = tower.level < 2 ? game.statsOf(tower.kind, (tower.level + 1) as 1 | 2, tower.x, tower.y) : null;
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
    const coffee = el('p', 'zone on-coffee');
    this.popup.replaceChildren(
      this.header(TOWER_NAMES[tower.kind], `Level ${tower.level + 1} of 3`),
      ...zoneNote(track, tower),
      coffee,
      el('div', 'about', this.picture(tower.kind, tower.level), statTable(stats, next)),
      el('div', 'actions', upgrade, sell),
      paused,
    );
    this.refreshPopup = () => {
      const { canChange, gold } = this.game();
      const boost = tower.kind === 'coffee' ? 1 : this.game().boostAt(tower.x, tower.y);
      coffee.hidden = boost === 1;
      setText(coffee, `Coffee: fires ${Math.round((boost - 1) * 100)}% faster`);
      upgrade.disabled = !canChange || cost === null || gold < cost;
      sell.disabled = !canChange;
      paused.hidden = !this.loop.paused;
    };
  }

  private updateEnding(game: Game): void {
    if (this.ending.hidden === !game.over) return;
    this.ending.hidden = !game.over;
    this.result = null;
    if (!game.over) return;
    const slot = slotOf(game);
    // Stars first: they also count old bests, which a new one may replace.
    const fresh = award(storage, slot, game.stars());
    this.result = { fresh, isBest: saveBest(storage, slot, { cleared: game.cleared, lives: game.lives }) };
    this.drawEnding();
  }

  /** Again after a visit to the pantry, where stars may have been spent. */
  drawEnding(): void {
    if (!this.result) return;
    const game = this.game();
    const { isBest, fresh } = this.result;
    const { title } = waveStatus(game);
    const won = game.phase === 'won';
    const progress = loadProgress(storage);
    const spare = left(progress);
    const have = starsOf(progress, slotOf(game));
    const stars = STAR_IDS.map(id =>
      el(
        'li',
        `${have.includes(id) ? 'full' : ''} ${fresh.includes(id) ? 'fresh' : ''}`,
        el('i', '', have.includes(id) ? '★' : '☆'),
        el('strong', '', STAR_NAMES[id]),
        el('span', '', starHint(id, game.track.map, game.difficulty)),
      ),
    );
    const spend = spare > 0 ? ` You have ${spare} to spend.` : '';
    this.ending.replaceChildren(
      el(
        'div',
        'ending-card',
        el('h1', '', title),
        ...(isBest ? [el('p', 'new-best', 'New best!')] : []),
        el('p', '', `${game.endless ? `Waves cleared: ${game.cleared}, endless` : `Waves cleared: ${game.cleared} of ${WAVES.length}`}. Cake left: ${game.lives} of ${RULES.startLives}.`),
        ...(isBest ? [] : [el('p', 'hint', bestText(loadBest(storage, slotOf(game))))]),
        el('ul', 'star-list', ...stars),
        ...(fresh.length > 0 || spare > 0 ? [el('p', 'new-best', `${fresh.length > 0 ? `+${starCount(fresh.length)}.` : ''}${spend}`.trim())] : []),
        el(
          'div',
          'menu-actions',
          ...(won ? [button('primary', () => this.actions.goOn(), 'Keep going, endless')] : []),
          button(won ? '' : 'primary', () => this.actions.restart(), 'Play again'),
          button('', () => this.actions.pantry(), 'Pantry'),
          button('quiet', () => this.actions.menu(), 'Menu'),
        ),
      ),
    );
  }
}

const slotOf = ({ track, difficulty }: Game): Slot => ({ map: track.id, difficulty });

/** Buttons that belong together, in a panel with their name on its edge. */
function dockGroup(title: string, className: string, buttons: HTMLButtonElement[]): HTMLElement {
  const name = el('span', 'group-name', title);
  name.setAttribute('aria-hidden', 'true');
  const group = el('div', `dock-group ${className}`, name, ...buttons);
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', title);
  return group;
}

/** Stands in the popup while its buttons are off. */
function pausedHint(): HTMLElement {
  return el('p', 'paused-hint', PAUSED);
}

/** Names the tile's zone and what it does, if it has one. */
function zoneNote(track: Track, { x, y }: Point): HTMLElement[] {
  const found = track.zoneAt(x, y);
  return found ? [el('p', `zone on-${found.zone}`, `${found.name}: ${ZONE_HINTS[found.zone]}`)] : [];
}

/** At most one decimal, without a trailing zero. */
const short = (value: number) => String(Number(value.toFixed(1)));

/** Current numbers, with the next level's beside them. */
function statTable(now: TowerLevel, next: TowerLevel | null): HTMLElement {
  const rows: [string, (l: TowerLevel) => string | null][] = [
    ['Speeds towers up by', l => (l.boost ? `${Math.round((l.boost - 1) * 100)}%` : null)],
    ['Damage', l => (l.boost ? null : short(l.damage))],
    ['Range', l => String(Number(l.range.toFixed(2)))],
    ['Shots per second', l => (l.boost ? null : (1 / l.cooldown).toFixed(1))],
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
