import { Game, STEP } from './sim/game';
import { Loop } from './ui/loop';
import { createKitchen, type Kitchen } from './view/scene';
import { type Selection, World } from './view/world';

const stage = document.querySelector<HTMLElement>('#stage')!;
const canvas = document.querySelector<HTMLCanvasElement>('#view')!;

function start(kitchen: Kitchen): void {
  const game = new Game();
  const world = new World(kitchen.scene);
  const sel: Selection = { tile: null, preview: null };
  let time = 0;
  const loop = new Loop(() => {
    game.step();
    time += STEP;
  });

  new ResizeObserver(() => kitchen.resize(stage.clientWidth, stage.clientHeight)).observe(stage);
  kitchen.resize(stage.clientWidth, stage.clientHeight);
  kitchen.resetCamera();

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) loop.paused = true;
  });

  const frame = (now: number) => {
    loop.frame(now);
    game.drainEvents();
    world.sync(game, sel, time);
    kitchen.setLives(game.lives);
    kitchen.render();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);

  if (import.meta.env.DEV) Object.assign(window, { kitchenDebug: { game, loop, kitchen, sel } });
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
