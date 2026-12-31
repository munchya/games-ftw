import { Vector3 } from 'three';
import { ClickTracker } from '../../shared/clicks';
import { Loop } from '../../shared/loop';
import { RULES } from './data/rules';
import { Game, STEP } from './sim/game';
import type { Track } from './sim/path';
import type { MapId, Point } from './sim/types';
import type { Slot } from './ui/best';
import { Menu } from './ui/menu';
import { Panel } from './ui/panel';
import { Pantry } from './ui/pantry';
import { loadProgress, settle } from './ui/progress';
import { loadGame, storeGame } from './ui/save';
import { Sound } from './ui/sound';
import { Effects } from './view/effects';
import { pickTile, spotAt, tileAt } from './view/picking';
import { createKitchen, type Kitchen } from './view/scene';
import { type Selection, World } from './view/world';

const stage = document.querySelector<HTMLElement>('#stage')!;
const canvas = document.querySelector<HTMLCanvasElement>('#view')!;

const storage = () => window.localStorage;
/** After these there is something new to save, if the game is between two waves. */
const WORTH_SAVING = ['waveCleared', 'built', 'upgraded', 'sold', 'power', 'picked'];

function start(kitchen: Kitchen): void {
  settle(storage);
  const world = new World(kitchen.scene);
  const effects = new Effects(kitchen.scene, kitchen.camera, {
    calm: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  });
  const sound = new Sound(storage);
  const flash = document.querySelector<HTMLElement>('#flash')!;
  const sel: Selection = { tile: null, preview: null, build: null, power: null, aim: null };
  let time = 0;
  const loop = new Loop(() => {
    game.step();
    time += STEP;
  });
  const held = () => loop.paused;
  const newGame = (slot?: Slot) => new Game(Math.floor(Math.random() * 2 ** 32), { ...slot, held, stock: loadProgress(storage).stock });
  let game = newGame();
  /** Whether the player has started `game`, or it is only there to look at. */
  let playing = false;
  /** Empty games, one per map, to show behind the menu. */
  const empty = new Map<MapId, Game>();
  let shown: Track | null = null;

  const save = () => {
    const saved = playing ? game.save() : null;
    if (saved) storeGame(storage, saved);
  };
  const enter = (next: Game) => {
    game = next;
    playing = true;
    loop.paused = false;
    effects.clear();
    panel.select(null);
    menu.close();
  };
  const openMenu = () => {
    loop.paused = true;
    panel.select(null);
    menu.open(playing && !game.over ? game : null);
  };

  const portraits = kitchen.portraits();
  const panel = new Panel(stage, () => game, loop, sel, sound, portraits, {
    restart() {
      storeGame(storage, null);
      enter(newGame({ map: game.track.id, difficulty: game.difficulty }));
    },
    goOn() {
      if (game.goOn()) save();
    },
    menu: openMenu,
    pantry: () => pantry.open(() => panel.drawEnding()),
    resetCamera: kitchen.resetCamera,
    toScreen(tile, height) {
      const p = new Vector3(tile.x, height, tile.y).project(kitchen.camera);
      return { x: ((p.x + 1) / 2) * stage.clientWidth, y: ((1 - p.y) / 2) * stage.clientHeight };
    },
  });

  const menu = new Menu(stage, storage, {
    play: slot => enter(newGame(slot)),
    carryOn: saved => enter(Game.restore(saved, held)),
    back() {
      menu.close();
      loop.paused = false;
    },
    pantry: () => pantry.open(() => menu.refresh()),
  });
  const pantry = new Pantry(stage, storage, portraits);

  /** The game to draw: behind the menu that is the chosen map, unless the player is in a game there. */
  const visible = (): Game => {
    if (!menu.isOpen || (playing && game.track.id === menu.map)) return game;
    if (!empty.has(menu.map)) empty.set(menu.map, newGame({ map: menu.map, difficulty: 'normal' }));
    return empty.get(menu.map)!;
  };

  for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, () => sound.unlock());

  const clicks = new ClickTracker();
  const pointer = (event: PointerEvent): Point => ({ x: event.clientX, y: event.clientY });
  /** In normalized device coordinates. */
  const onCanvas = (event: PointerEvent): [number, number] => {
    const rect = canvas.getBoundingClientRect();
    return [((event.clientX - rect.left) / rect.width) * 2 - 1, 1 - ((event.clientY - rect.top) / rect.height) * 2];
  };
  canvas.addEventListener('pointerdown', event => {
    if (event.isPrimary && event.button === 0) clicks.down(pointer(event));
  });
  canvas.addEventListener('pointermove', event => {
    if (event.isPrimary) clicks.move(pointer(event));
    sel.aim = spotAt(...onCanvas(event), kitchen.camera);
  });
  canvas.addEventListener('pointerleave', () => {
    sel.aim = null;
  });
  canvas.addEventListener('pointerup', event => {
    if (!event.isPrimary || !clicks.up(pointer(event))) return;
    if (sel.power) {
      const spot = spotAt(...onCanvas(event), kitchen.camera);
      if (spot) panel.usePower(spot);
      return;
    }
    if (sel.build) {
      // The tile the preview stands on, even where a tower in front of it covers it.
      const place = tileAt(...onCanvas(event), kitchen.camera);
      if (place) panel.place(place);
      return;
    }
    const tile = pickTile(...onCanvas(event), kitchen.camera, game.towers);
    panel.select(tile && game.track.isBuildable(tile.x, tile.y) ? tile : null);
  });

  // A right click anywhere puts back the chosen tower or power, and closes the popup.
  stage.addEventListener('pointerdown', event => {
    if (event.button === 2) panel.select(null);
  });
  stage.addEventListener('contextmenu', event => event.preventDefault());

  new ResizeObserver(() => kitchen.resize(stage.clientWidth, stage.clientHeight)).observe(stage);
  kitchen.resize(stage.clientWidth, stage.clientHeight);
  kitchen.resetCamera();

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !game.over) loop.paused = true;
    if (document.hidden) save();
  });

  openMenu();
  let last = performance.now();
  const frame = (now: number) => {
    const elapsed = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    loop.frame(now);
    const view = visible();
    if (view.track !== shown) {
      shown = view.track;
      kitchen.setMap(shown);
      effects.clear();
    }
    const events = game.drainEvents();
    if (events.some(e => WORTH_SAVING.includes(e.type))) save();
    if (events.some(e => e.type === 'won' || e.type === 'lost')) storeGame(storage, null);
    effects.add(events);
    effects.update(loop.paused ? 0 : elapsed * loop.speed);
    sound.play(events);
    sound.accompany(view.track.id, view.phase === 'wave', loop.paused);
    if (events.some(e => e.type === 'leaked')) {
      flash.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 450, easing: 'ease-out' });
    }
    kitchen.lightTiles(sel.build !== null);
    world.sync(view, sel, time);
    kitchen.setBites(RULES.startLives - view.lives);
    kitchen.render();
    // After rendering, so the bubble follows this frame's camera.
    panel.covered = menu.isOpen || pantry.isOpen;
    stage.classList.toggle('in-menu', menu.isOpen);
    panel.update();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  if (import.meta.env.DEV) Object.assign(window, { kitchenDebug: { get game() { return game; }, loop, kitchen, sel, sound, effects, menu, saved: () => loadGame(storage) } });
}

function open(): Kitchen | null {
  try {
    return createKitchen(canvas);
  } catch (error) {
    console.error(error);
    return null;
  }
}

const kitchen = open();
if (kitchen) {
  start(kitchen);
} else {
  const message = document.createElement('p');
  message.className = 'message';
  message.textContent = 'This game needs 3D graphics (WebGL), which this browser has turned off.';
  stage.replaceChildren(message);
}
