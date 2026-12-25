import { Game, STEP } from './sim/game';
import { isBuildable } from './sim/path';
import type { Point } from './sim/types';
import { Loop } from './ui/loop';
import { Panel } from './ui/panel';
import { isClick, tileAt } from './view/picking';
import { createKitchen, type Kitchen } from './view/scene';
import { type Selection, World } from './view/world';

const stage = document.querySelector<HTMLElement>('#stage')!;
const canvas = document.querySelector<HTMLCanvasElement>('#view')!;

function start(kitchen: Kitchen): void {
  let game = new Game();
  const world = new World(kitchen.scene);
  const sel: Selection = { tile: null, preview: null };
  let time = 0;
  const loop = new Loop(() => {
    game.step();
    time += STEP;
  });

  const panel = new Panel(stage, () => game, loop, sel, {
    restart() {
      game = new Game();
      loop.paused = false;
      panel.select(null);
    },
    resetCamera: kitchen.resetCamera,
  });

  let down: Point | null = null;
  canvas.addEventListener('pointerdown', event => {
    down = event.isPrimary && event.button === 0 ? { x: event.clientX, y: event.clientY } : null;
  });
  canvas.addEventListener('pointerup', event => {
    if (!down || !event.isPrimary || !isClick(down, { x: event.clientX, y: event.clientY })) return;
    down = null;
    const rect = canvas.getBoundingClientRect();
    const tile = tileAt(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      1 - ((event.clientY - rect.top) / rect.height) * 2,
      kitchen.camera,
    );
    panel.select(tile && isBuildable(tile.x, tile.y) ? tile : null);
  });

  new ResizeObserver(() => kitchen.resize(stage.clientWidth, stage.clientHeight)).observe(stage);
  kitchen.resize(stage.clientWidth, stage.clientHeight);
  kitchen.resetCamera();

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !game.over) loop.paused = true;
  });

  const frame = (now: number) => {
    loop.frame(now);
    game.drainEvents();
    world.sync(game, sel, time);
    kitchen.setLives(game.lives);
    panel.update();
    kitchen.render();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  if (import.meta.env.DEV) Object.assign(window, { kitchenDebug: { get game() { return game; }, loop, kitchen, sel } });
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
