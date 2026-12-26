import { Vector3 } from 'three';
import { ClickTracker } from '../../shared/clicks';
import { Loop } from '../../shared/loop';
import { RULES } from './data/rules';
import { Game, STEP } from './sim/game';
import { isBuildable } from './sim/path';
import type { Point } from './sim/types';
import { Panel } from './ui/panel';
import { Sound } from './ui/sound';
import { Effects } from './view/effects';
import { pickTile, spotAt } from './view/picking';
import { createKitchen, type Kitchen } from './view/scene';
import { type Selection, World } from './view/world';

const stage = document.querySelector<HTMLElement>('#stage')!;
const canvas = document.querySelector<HTMLCanvasElement>('#view')!;

function start(kitchen: Kitchen): void {
  const world = new World(kitchen.scene);
  const effects = new Effects(kitchen.scene, kitchen.camera, {
    calm: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  });
  const sound = new Sound();
  const flash = document.querySelector<HTMLElement>('#flash')!;
  const sel: Selection = { tile: null, preview: null, power: null, aim: null };
  let time = 0;
  const loop = new Loop(() => {
    game.step();
    time += STEP;
  });
  const newGame = () => new Game(Math.floor(Math.random() * 2 ** 32), () => loop.paused);
  let game = newGame();

  const panel = new Panel(stage, () => game, loop, sel, sound, {
    restart() {
      game = newGame();
      loop.paused = false;
      effects.clear();
      panel.select(null);
    },
    resetCamera: kitchen.resetCamera,
    toScreen(tile, height) {
      const p = new Vector3(tile.x, height, tile.y).project(kitchen.camera);
      return { x: ((p.x + 1) / 2) * stage.clientWidth, y: ((1 - p.y) / 2) * stage.clientHeight };
    },
  });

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
    const tile = pickTile(...onCanvas(event), kitchen.camera, game.towers);
    panel.select(tile && isBuildable(tile.x, tile.y) ? tile : null);
  });

  new ResizeObserver(() => kitchen.resize(stage.clientWidth, stage.clientHeight)).observe(stage);
  kitchen.resize(stage.clientWidth, stage.clientHeight);
  kitchen.resetCamera();

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !game.over) loop.paused = true;
  });

  let last = performance.now();
  const frame = (now: number) => {
    const elapsed = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    loop.frame(now);
    const events = game.drainEvents();
    effects.add(events);
    effects.update(loop.paused ? 0 : elapsed * loop.speed);
    sound.play(events);
    if (events.some(e => e.type === 'leaked')) {
      flash.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 450, easing: 'ease-out' });
    }
    world.sync(game, sel, time);
    kitchen.setBites(RULES.startLives - game.lives);
    kitchen.render();
    // After rendering, so the bubble follows this frame's camera.
    panel.update();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  if (import.meta.env.DEV) Object.assign(window, { kitchenDebug: { get game() { return game; }, loop, kitchen, sel, sound, effects } });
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
